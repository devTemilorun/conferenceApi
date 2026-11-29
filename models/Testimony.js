const mongoose = require('mongoose');
const { TESTIMONY_STATUS } = require('../config/constants');

const testimonySchema = new mongoose.Schema(
  {
    registration: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: { type: String, enum: TESTIMONY_STATUS, default: 'pending' },
  },
  { timestamps: true }
);

testimonySchema.index({ registration: 1, createdAt: -1 });
testimonySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Testimony || mongoose.model('Testimony', testimonySchema);
