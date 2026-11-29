const mongoose = require('mongoose');
const { GENDERS, AGE_RANGES, MEMBER_TYPES, ACCOMMODATION_STATUS } = require('../config/constants');


const registrationSchema = new mongoose.Schema(
  {
    regNo: { type: String, required: true, unique: true },
    serial: { type: String, required: true },

    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, unique: true, trim: true },

    auxanoCenter: { type: String, required: true, trim: true, maxlength: 100 },
    pastorName: { type: String, required: true, trim: true, maxlength: 100 },

    gender: { type: String, enum: GENDERS, required: true },
    ageRange: { type: String, enum: AGE_RANGES, required: true },
    memberType: { type: String, enum: MEMBER_TYPES, required: true },

    passwordHash: { type: String, required: true, select: false },

    needsAccommodation: { type: Boolean, required: true },
    accommodationStatus: { type: String, enum: ACCOMMODATION_STATUS, default: 'none' },
    hostel: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', default: null },
    hostelName: { type: String, default: null },
    section: { type: String, default: null }, 

    checkedIn: { type: Boolean, default: false },
    checkedInAt: { type: Date, default: null },

    emailSent: { type: Boolean, default: false },
    emailAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

registrationSchema.index({ createdAt: -1 });
registrationSchema.index({ auxanoCenter: 1 });
registrationSchema.index({ accommodationStatus: 1, createdAt: 1 });
registrationSchema.index({ hostel: 1, section: 1 });
registrationSchema.index({ email: 1 });

module.exports = mongoose.models.Registration || mongoose.model('Registration', registrationSchema);
