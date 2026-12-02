const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');

const Admin = require('../models/Admin');
const Registration = require('../models/Registration');
const Settings = require('../models/Settings');
const HostelSection = require('../models/HostelSection');
const Complaint = require('../models/Complaint');
const Testimony = require('../models/Testimony');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { GENDERS, AGE_RANGES, MEMBER_TYPES, ACCOMMODATION_STATUS } = require('../config/constants');
const { SECTIONS } = require('../config/hostels');
const { registrationEditSchema } = require('../validators/registration');
const { verifyPassword, getDummyHash, hashPassword, generateTempPassword } = require('../utils/password');
const { signAdminToken } = require('../utils/token');
const { assignRoomToRegistration, changeRoom, releaseRoom } = require('../services/rooms');
const { sendConfirmationEmail, emailEnabled, getLastEmailError } = require('../services/email');
const config = require('../config');

const router = express.Router();


const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true, 
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Try again in 15 minutes.' },
});

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const boolParam = (v) => (v === 'true' ? true : v === 'false' ? false : undefined);

function buildFilter(q) {
  const filter = {};

  const search = str(q.search).slice(0, 100);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { fullName: rx },
      { email: rx },
      { phone: rx },
      { regNo: rx },
      { auxanoCenter: rx },
      { pastorName: rx },
    ];
  }

  if (GENDERS.includes(str(q.gender))) filter.gender = str(q.gender);
  if (AGE_RANGES.includes(str(q.ageRange))) filter.ageRange = str(q.ageRange);
  if (MEMBER_TYPES.includes(str(q.memberType))) filter.memberType = str(q.memberType);
  if (ACCOMMODATION_STATUS.includes(str(q.accommodationStatus))) {
    filter.accommodationStatus = str(q.accommodationStatus);
  }

  const hostel = str(q.hostel).toUpperCase();
  if (hostel) filter.hostelName = hostel;
  const section = str(q.section).toUpperCase();
  if (SECTIONS.includes(section)) filter.section = section;

  const center = str(q.auxanoCenter).slice(0, 100);
  if (center) filter.auxanoCenter = new RegExp(`^${escapeRegex(center)}$`, 'i');

  const needsAccommodation = boolParam(q.needsAccommodation);
  if (needsAccommodation !== undefined) filter.needsAccommodation = needsAccommodation;
  const emailSent = boolParam(q.emailSent);
  if (emailSent !== undefined) filter.emailSent = emailSent;

  return filter;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const releaseSlot = () =>
  Settings.updateOne({ key: 'main', count: { $gt: 0 } }, { $inc: { count: -1 } });

const badId = (res) => res.status(400).json({ message: 'Invalid registration ID' });

const LIST_FIELDS = '-__v';


router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 100) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const admin = await Admin.findOne({ email: email.trim().toLowerCase() });
    const ok = await verifyPassword(password, admin ? admin.passwordHash : await getDummyHash());

    if (!admin || !ok) return res.status(401).json({ message: 'Invalid email or password' });

    return res.json({ token: signAdminToken(admin), admin: { email: admin.email, name: admin.name } });
  } catch (err) {
    return next(err);
  }
});

router.use(requireAdmin);

router.get('/me', async (req, res, next) => {
  try {
    const admin = await Admin.findById(req.auth.sub).select('email name').lean();
    if (!admin) return res.status(401).json({ message: 'Account no longer exists' });
    return res.json({ admin });
  } catch (err) {
    return next(err);
  }
});


router.get('/stats', async (req, res, next) => {
  try {
    const [settings, [agg], hostels, openComplaints, pendingTestimonies] = await Promise.all([
      Settings.findOne({ key: 'main' }).lean(),
      Registration.aggregate([
        {
          $facet: {
            total: [{ $count: 'n' }],
            gender: [{ $group: { _id: '$gender', n: { $sum: 1 } } }],
            ageRange: [{ $group: { _id: '$ageRange', n: { $sum: 1 } } }],
            memberType: [{ $group: { _id: '$memberType', n: { $sum: 1 } } }],
            accommodation: [{ $group: { _id: '$accommodationStatus', n: { $sum: 1 } } }],
            centers: [
              { $match: { auxanoCenter: { $ne: '' } } },
              { $group: { _id: { $toLower: '$auxanoCenter' }, name: { $first: '$auxanoCenter' }, n: { $sum: 1 } } },
              { $sort: { n: -1 } },
              { $limit: 10 },
            ],
            emailPending: [{ $match: { emailSent: false } }, { $count: 'n' }],
            needsAccommodation: [{ $match: { needsAccommodation: true } }, { $count: 'n' }],
          },
        },
      ]),
      HostelSection.aggregate([
        {
          $group: {
            _id: '$hostelName',
            capacity: { $sum: '$capacity' },
            occupied: { $sum: '$occupied' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Complaint.countDocuments({ status: 'open' }),
      Testimony.countDocuments({ status: 'pending' }),
    ]);

    const one = (arr) => (arr && arr[0] ? arr[0].n : 0);
    const toMap = (arr) => Object.fromEntries((arr || []).map((x) => [x._id, x.n]));

    res.json({
      total: one(agg.total),
      remaining: settings ? Math.max(0, settings.maxRegistrations - settings.count) : 0,
      maxRegistrations: settings ? settings.maxRegistrations : config.maxRegistrations,
      slotCounter: settings ? settings.count : 0, 
      isOpen: settings ? settings.isOpen : true,
      emailPending: one(agg.emailPending),
      needsAccommodation: one(agg.needsAccommodation),
      emailEnabled: emailEnabled(),
      byGender: toMap(agg.gender),
      byAgeRange: toMap(agg.ageRange),
      byMemberType: toMap(agg.memberType),
      byAccommodation: toMap(agg.accommodation),
      topCenters: (agg.centers || []).map((c) => ({ name: c.name, count: c.n })),
      hostels: hostels.map((h) => ({
        hostel: h._id,
        capacity: h.capacity,
        occupied: h.occupied,
        remaining: Math.max(0, h.capacity - h.occupied),
      })),
      openComplaints,
      pendingTestimonies,
    });
  } catch (err) {
    next(err);
  }
});


router.get('/registrations', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const filter = buildFilter(req.query);

    const [items, total] = await Promise.all([
      Registration.find(filter)
        .select(LIST_FIELDS)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Registration.countDocuments(filter),
    ]);

    res.json({ items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

router.get('/registrations/export', async (req, res, next) => {
  try {
    const filter = buildFilter(req.query);
    const stamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="registrations-${stamp}.csv"`);
    res.write('﻿'); 
    res.write(
      [
        'Reg No', 'Full Name', 'Gender', 'Age Range', 'Member Type', 'Phone', 'Email',
        'Auxano Center', 'Pastor', 'Accommodation', 'Hostel', 'Section',
        'Registered At',
      ]
        .map(csvCell)
        .join(',') + '\n'
    );

    const cursor = Registration.find(filter).sort({ createdAt: 1 }).lean().cursor();
    for await (const r of cursor) {
      res.write(
        [
          r.regNo, r.fullName, r.gender, r.ageRange, r.memberType, r.phone, r.email,
          r.auxanoCenter, r.pastorName, r.accommodationStatus, r.hostelName, r.section,
          r.createdAt,
        ]
          .map(csvCell)
          .join(',') + '\n'
      );
    }
    res.end();
  } catch (err) {
    if (res.headersSent) return res.end();
    return next(err);
  }
});

router.get('/registrations/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);
    const reg = await Registration.findById(req.params.id).select(LIST_FIELDS).lean();
    if (!reg) return res.status(404).json({ message: 'Registration not found' });

    const [complaints, testimonies] = await Promise.all([
      Complaint.find({ registration: reg._id }).sort({ createdAt: -1 }).select('-__v').lean(),
      Testimony.find({ registration: reg._id }).sort({ createdAt: -1 }).select('-__v').lean(),
    ]);
    return res.json({ registration: reg, complaints, testimonies });
  } catch (err) {
    return next(err);
  }
});

router.patch('/registrations/:id', validate(registrationEditSchema), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);
    const patch = req.body;
    if (Object.keys(patch).length === 0) return res.status(400).json({ message: 'Nothing to update' });

    const existing = await Registration.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Registration not found' });

    const roomAffecting = ['gender', 'ageRange', 'needsAccommodation'].some(
      (key) => patch[key] !== undefined && patch[key] !== existing[key]
    );

    const registration = roomAffecting
      ? await changeRoom(existing, patch)
      : await Registration.findByIdAndUpdate(req.params.id, { $set: patch }, { returnDocument: 'after', runValidators: true })
          .select('-passwordHash -__v')
          .lean();

    if (!registration) return res.status(404).json({ message: 'Registration not found' });
    return res.json({ registration });
  } catch (err) {
    if (err.code === 11000) {
      const message = 'Another registration already uses this phone number.';
      return res.status(409).json({ message, errors: { phone: message } });
    }
    return next(err);
  }
});

router.delete('/registrations/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);
    const reg = await Registration.findByIdAndDelete(req.params.id).select('hostel section accommodationStatus');
    if (!reg) return res.status(404).json({ message: 'Registration not found' });

    await Promise.all([
      reg.accommodationStatus === 'assigned' ? releaseRoom(reg.hostel, reg.section) : null,
      releaseSlot(),
      Complaint.deleteMany({ registration: reg._id }),
      Testimony.deleteMany({ registration: reg._id }),
    ]);
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/registrations/:id/assign-room', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);

    const reg = await Registration.findById(req.params.id).select('gender ageRange serial accommodationStatus').lean();
    if (!reg) return res.status(404).json({ message: 'Registration not found' });
    if (reg.accommodationStatus === 'assigned') {
      return res.status(400).json({ message: 'This person already has a room.' });
    }

    const room = await assignRoomToRegistration(reg, ['waitlist', 'none']);
    if (!room) {
      return res.status(409).json({ message: 'No space left in the hostel for this gender and age range.' });
    }

    const registration = await Registration.findById(req.params.id).select(LIST_FIELDS).lean();
    return res.json({ registration });
  } catch (err) {
    return next(err);
  }
});

router.post('/registrations/:id/reset-password', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);

    const given = req.body && typeof req.body.password === 'string' ? req.body.password : '';
    if (given && (given.length < 6 || given.length > 100)) {
      return res.status(400).json({ message: 'Password must be between 6 and 100 characters' });
    }
    const password = given || generateTempPassword();

    const result = await Registration.updateOne(
      { _id: req.params.id },
      { $set: { passwordHash: await hashPassword(password) } }
    );
    if (result.matchedCount === 0) return res.status(404).json({ message: 'Registration not found' });

    return res.json({ password });
  } catch (err) {
    return next(err);
  }
});


const newAdminSchema = z.object({
  name: z.string({ required_error: 'Name is required' }).trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  email: z.string({ required_error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email').max(120),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(100, 'Password is too long'),
});

router.get('/admins', async (req, res, next) => {
  try {
    const admins = await Admin.find().select('email name createdAt').sort({ createdAt: 1 }).lean();
    return res.json({ admins, currentId: String(req.auth.sub) });
  } catch (err) {
    return next(err);
  }
});

router.post('/admins', validate(newAdminSchema), async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    if (await Admin.exists({ email })) {
      return res.status(409).json({ message: 'An admin with this email already exists', errors: { email: 'Already in use' } });
    }
    const admin = await Admin.create({ name, email, passwordHash: await hashPassword(password) });
    return res.status(201).json({ admin: { _id: admin._id, email: admin.email, name: admin.name, createdAt: admin.createdAt } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'An admin with this email already exists' });
    return next(err);
  }
});

router.delete('/admins/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);
    if (String(req.params.id) === String(req.auth.sub)) {
      return res.status(400).json({ message: 'You cannot remove your own account' });
    }
    const removed = await Admin.findByIdAndDelete(req.params.id);
    if (!removed) return res.status(404).json({ message: 'Admin not found' });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});


const settingsSchema = z.object({
  maxRegistrations: z.number().int().min(0).max(100000).optional(),
  isOpen: z.boolean().optional(),
});

router.patch('/settings', validate(settingsSchema), async (req, res, next) => {
  try {
    const { maxRegistrations, isOpen } = req.body;
    if (maxRegistrations === undefined && isOpen === undefined) {
      return res.status(400).json({ message: 'Nothing to update' });
    }

    const filter = { key: 'main' };
    const update = {};
    if (isOpen !== undefined) update.isOpen = isOpen;
    if (maxRegistrations !== undefined) {
      update.maxRegistrations = maxRegistrations;
      filter.count = { $lte: maxRegistrations }; 
    }

    const settings = await Settings.findOneAndUpdate(filter, { $set: update }, { returnDocument: 'after' }).lean();
    if (!settings) {
      return res
        .status(400)
        .json({ message: 'Capacity cannot be lower than the number of people already registered.' });
    }
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
});

router.post('/settings/reconcile', async (req, res, next) => {
  try {
    const actual = await Registration.countDocuments();
    await Settings.updateOne({ key: 'main' }, { $set: { count: actual } });

    const [counts, sections] = await Promise.all([
      Registration.aggregate([
        { $match: { accommodationStatus: 'assigned' } },
        { $group: { _id: { hostel: '$hostel', section: '$section' }, n: { $sum: 1 } } },
      ]),
      HostelSection.find().lean(),
    ]);
    const byKey = new Map(counts.map((c) => [`${c._id.hostel}:${c._id.section}`, c.n]));

    if (sections.length) {
      await HostelSection.bulkWrite(
        sections.map((s) => ({
          updateOne: {
            filter: { _id: s._id },
            update: { $set: { occupied: byKey.get(`${s.hostel}:${s.section}`) || 0 } },
          },
        }))
      );
    }

    return res.json({ count: actual, sectionsUpdated: sections.length });
  } catch (err) {
    return next(err);
  }
});



router.post('/registrations/:id/resend-email', async (req, res, next) => {
  try {
    if (!emailEnabled()) return res.status(400).json({ message: 'Email is not configured on the server.' });
    if (!mongoose.isValidObjectId(req.params.id)) return badId(res);

    const reg = await Registration.findById(req.params.id);
    if (!reg) return res.status(404).json({ message: 'Registration not found' });

    const ok = await sendConfirmationEmail(reg);
    await Registration.updateOne({ _id: reg._id }, { $set: { emailSent: ok }, $inc: { emailAttempts: 1 } });
    return res.json({ sent: ok, error: ok ? null : getLastEmailError() });
  } catch (err) {
    return next(err);
  }
});

router.post('/emails/resend-pending', async (req, res, next) => {
  try {
    if (!emailEnabled()) return res.status(400).json({ message: 'Email is not configured on the server.' });

    const pending = await Registration.find({ emailSent: false }).sort({ createdAt: 1 }).limit(50);
    let sent = 0;
    let failed = 0;

    for (const reg of pending) {
      const ok = await sendConfirmationEmail(reg);
      await Registration.updateOne({ _id: reg._id }, { $set: { emailSent: ok }, $inc: { emailAttempts: 1 } });
      if (ok) sent += 1;
      else failed += 1;
    }

    const remaining = await Registration.countDocuments({ emailSent: false });
    return res.json({ attempted: pending.length, sent, failed, remaining, error: failed ? getLastEmailError() : null });
  } catch (err) {
    return next(err);
  }
});



router.use('/hostels', require('./adminHostels'));
router.use(require('./adminFeedback'));

module.exports = router;