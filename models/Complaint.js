const mongoose = require('mongoose');
const { COMPLAINT_STATUS } = require('../config/constants');

const complaintSchema = new mongoose.Schema(
  {
    registration: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', required: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: COMPLAINT_STATUS, default: 'open' },
    adminReply: { type: String, default: null, maxlength: 2000 },
    repliedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

complaintSchema.index({ registration: 1, createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);
