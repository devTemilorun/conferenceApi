const express = require('express');
const Settings = require('../models/Settings');
const Hostel = require('../models/Hostel');
const HostelSection = require('../models/HostelSection');
const config = require('../config');

const router = express.Router();

let cache = { at: 0, value: null };
const TTL_MS = 3000;

router.get('/status', async (req, res, next) => {
  try {
    if (!cache.value || Date.now() - cache.at > TTL_MS) {
      const [settings, hostels, sections] = await Promise.all([
        Settings.findOne({ key: 'main' }).lean(),
        Hostel.find().sort({ name: 1 }).lean(),
        HostelSection.find().lean(),
      ]);

      const s = settings || { maxRegistrations: config.maxRegistrations, count: 0, isOpen: true };
      const remaining = Math.max(0, s.maxRegistrations - s.count);

      const accommodation = hostels.map((h) => {
        const free = sections
          .filter((x) => String(x.hostel) === String(h._id))
          .reduce((sum, x) => sum + Math.max(0, x.capacity - x.occupied), 0);
        return { gender: h.gender, ageRange: h.ageRange, hostel: h.name, full: free === 0 };
      });

      cache = {
        at: Date.now(),
        value: {
          isOpen: s.isOpen,
          full: remaining === 0,
          remaining,
          conference: config.conference,
          accommodation,
        },
      };
    }
    res.set('Cache-Control', 'public, max-age=3');
    res.json(cache.value);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
