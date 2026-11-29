const express = require('express');
const mongoose = require('mongoose');

const Complaint = require('../models/Complaint');
const Testimony = require('../models/Testimony');
const validate = require('../middleware/validate');
const { COMPLAINT_STATUS, TESTIMONY_STATUS } = require('../config/constants');
const { complaintReviewSchema, testimonyReviewSchema } = require('../validators/user');

const router = express.Router();

const WHO = 'fullName phone regNo email auxanoCenter';

function paging(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
  return { page, limit };
}



router.get('/complaints', async (req, res, next) => {
  try {
    const { page, limit } = paging(req.query);
    const filter = COMPLAINT_STATUS.includes(req.query.status) ? { status: req.query.status } : {};

    const [items, total] = await Promise.all([
      Complaint.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('registration', WHO)
        .select('-__v')
        .lean(),
      Complaint.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

router.patch('/complaints/:id', validate(complaintReviewSchema), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid ID' });

    const set = {};
    if (req.body.status !== undefined) set.status = req.body.status;
    if (req.body.reply !== undefined) {
      set.adminReply = req.body.reply;
      set.repliedAt = new Date();
    }

    const complaint = await Complaint.findByIdAndUpdate(req.params.id, { $set: set }, { returnDocument: 'after' })
      .populate('registration', WHO)
      .select('-__v')
      .lean();
    if (!complaint) return res.status(404).json({ message: 'Complaint not found' });
    return res.json({ complaint });
  } catch (err) {
    return next(err);
  }
});



router.get('/testimonies', async (req, res, next) => {
  try {
    const { page, limit } = paging(req.query);
    const filter = TESTIMONY_STATUS.includes(req.query.status) ? { status: req.query.status } : {};

    const [items, total] = await Promise.all([
      Testimony.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('registration', WHO)
        .select('-__v')
        .lean(),
      Testimony.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

router.patch('/testimonies/:id', validate(testimonyReviewSchema), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid ID' });

    const testimony = await Testimony.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status } },
      { returnDocument: 'after' }
    )
      .populate('registration', WHO)
      .select('-__v')
      .lean();
    if (!testimony) return res.status(404).json({ message: 'Testimony not found' });
    return res.json({ testimony });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;