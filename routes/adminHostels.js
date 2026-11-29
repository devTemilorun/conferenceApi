const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');

const Hostel = require('../models/Hostel');
const HostelSection = require('../models/HostelSection');
const Registration = require('../models/Registration');
const validate = require('../middleware/validate');
const { SECTIONS } = require('../config/hostels');
const { assignRoomToRegistration } = require('../services/rooms');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [hostels, sections] = await Promise.all([
      Hostel.find().sort({ name: 1 }).lean(),
      HostelSection.find().sort({ section: 1 }).lean(),
    ]);

    const items = hostels.map((h) => {
      const own = sections.filter((s) => String(s.hostel) === String(h._id));
      const capacity = own.reduce((n, s) => n + s.capacity, 0);
      const occupied = own.reduce((n, s) => n + s.occupied, 0);
      return {
        _id: h._id,
        name: h.name,
        gender: h.gender,
        ageRange: h.ageRange,
        capacity,
        occupied,
        remaining: Math.max(0, capacity - occupied),
        sections: own.map((s) => ({
          section: s.section,
          capacity: s.capacity,
          occupied: s.occupied,
          remaining: Math.max(0, s.capacity - s.occupied),
        })),
      };
    });

    const totals = items.reduce(
      (t, h) => ({ capacity: t.capacity + h.capacity, occupied: t.occupied + h.occupied }),
      { capacity: 0, occupied: 0 }
    );

    res.json({ hostels: items, totals: { ...totals, remaining: Math.max(0, totals.capacity - totals.occupied) } });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/sections/:section',
  validate(z.object({ capacity: z.number({ required_error: 'Capacity is required' }).int().min(0).max(100000) })),
  async (req, res, next) => {
    try {
      const section = String(req.params.section).toUpperCase();
      if (!mongoose.isValidObjectId(req.params.id) || !SECTIONS.includes(section)) {
        return res.status(400).json({ message: 'Invalid hostel or section' });
      }

      const { capacity } = req.body;
      const updated = await HostelSection.findOneAndUpdate(
        { hostel: req.params.id, section, occupied: { $lte: capacity } },
        { $set: { capacity } },
        { returnDocument: 'after' }
      ).lean();

      if (!updated) {
        return res.status(400).json({
          message: 'Capacity cannot be lower than the number of people already in this section (or the section was not found).',
        });
      }
      return res.json({ section: updated });
    } catch (err) {
      return next(err);
    }
  }
);

router.post('/assign-waitlisted', async (req, res, next) => {
  try {
    const waiting = await Registration.find({ accommodationStatus: 'waitlist' })
      .sort({ createdAt: 1 })
      .limit(200)
      .select('gender ageRange serial')
      .lean();

    let assigned = 0;
    let stillWaiting = 0;
    for (const reg of waiting) {
      const room = await assignRoomToRegistration(reg, ['waitlist']);
      if (room) assigned += 1;
      else stillWaiting += 1;
    }

    const remaining = await Registration.countDocuments({ accommodationStatus: 'waitlist' });
    return res.json({ attempted: waiting.length, assigned, stillWaiting, remaining });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;