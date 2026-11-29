const mongoose = require('mongoose');
const { SECTIONS } = require('../config/hostels');

const hostelSectionSchema = new mongoose.Schema(
  {
    hostel: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', required: true },
    hostelName: { type: String, required: true },
    section: { type: String, enum: SECTIONS, required: true },
    capacity: { type: Number, required: true, min: 0 },
    occupied: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

hostelSectionSchema.index({ hostel: 1, section: 1 }, { unique: true });

module.exports = mongoose.models.HostelSection || mongoose.model('HostelSection', hostelSectionSchema);
