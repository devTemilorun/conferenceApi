const mongoose = require('mongoose');
const { GENDERS, AGE_RANGES } = require('../config/constants');

const hostelSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, uppercase: true, trim: true },
    gender: { type: String, enum: GENDERS, required: true },
    ageRange: { type: String, enum: AGE_RANGES, required: true },
  },
  { timestamps: true }
);

hostelSchema.index({ gender: 1, ageRange: 1 }, { unique: true });

module.exports = mongoose.models.Hostel || mongoose.model('Hostel', hostelSchema);
