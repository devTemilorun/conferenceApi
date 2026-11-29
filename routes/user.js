const express = require('express');
const rateLimit = require('express-rate-limit');

const Registration = require('../models/Registration');
const Complaint = require('../models/Complaint');
const Testimony = require('../models/Testimony');
const { requireUser } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  complaintSchema,
  testimonySchema,
  profileSchema,
  passwordChangeSchema,
} = require('../validators/user');
const { hashPassword, verifyPassword } = require('../utils/password');
const config = require('../config');

const router = express.Router();

router.use(requireUser);

const MAX_COMPLAINTS = 20;
const MAX_TESTIMONIES = 20;

const feedbackLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => String(req.auth.sub),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'You are sending too fast. Please try again later.' },
});

const USER_FIELDS = '-__v -emailAttempts'; 


router.get('/dashboard', async (req, res, next) => {
  try {
    const user = await Registration.findById(req.auth.sub).select(USER_FIELDS).lean();
    if (!user) return res.status(401).json({ message: 'Account no longer exists' });

    const [complaints, testimonies] = await Promise.all([
      Complaint.countDocuments({ registration: user._id }),
      Testimony.countDocuments({ registration: user._id }),
    ]);

    return res.json({
      user,
      accommodation: {
        needed: user.needsAccommodation,
        status: user.accommodationStatus,
        hostel: user.hostelName,
        section: user.section,
      },
      conference: config.conference,
      counts: { complaints, testimonies },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/profile', validate(profileSchema), async (req, res, next) => {
  try {
    if (Object.keys(req.body).length === 0) return res.status(400).json({ message: 'Nothing to update' });

    const user = await Registration.findByIdAndUpdate(
      req.auth.sub,
      { $set: req.body },
      { returnDocument: 'after', runValidators: true }
    )
      .select(USER_FIELDS)
      .lean();

    if (!user) return res.status(401).json({ message: 'Account no longer exists' });
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
});

router.post('/password', validate(passwordChangeSchema), async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await Registration.findById(req.auth.sub).select('+passwordHash');
    if (!user) return res.status(401).json({ message: 'Account no longer exists' });

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) {
      return res
        .status(400)
        .json({ message: 'Current password is incorrect', errors: { currentPassword: 'Current password is incorrect' } });
    }

    const passwordHash = await hashPassword(newPassword);
    await Registration.updateOne({ _id: user._id }, { $set: { passwordHash } });
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});


router.get('/complaints', async (req, res, next) => {
  try {
    const items = await Complaint.find({ registration: req.auth.sub })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('-__v -registration')
      .lean();
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/complaints', feedbackLimiter, validate(complaintSchema), async (req, res, next) => {
  try {
    const count = await Complaint.countDocuments({ registration: req.auth.sub });
    if (count >= MAX_COMPLAINTS) {
      return res.status(429).json({ message: 'You have reached the maximum number of complaints.' });
    }

    const complaint = await Complaint.create({ ...req.body, registration: req.auth.sub });
    return res.status(201).json({ complaint });
  } catch (err) {
    return next(err);
  }
});


router.get('/testimonies', async (req, res, next) => {
  try {
    const items = await Testimony.find({ registration: req.auth.sub })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('-__v -registration')
      .lean();
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/testimonies', feedbackLimiter, validate(testimonySchema), async (req, res, next) => {
  try {
    const count = await Testimony.countDocuments({ registration: req.auth.sub });
    if (count >= MAX_TESTIMONIES) {
      return res.status(429).json({ message: 'You have reached the maximum number of testimonies.' });
    }

    const testimony = await Testimony.create({ ...req.body, registration: req.auth.sub });
    return res.status(201).json({ testimony });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;