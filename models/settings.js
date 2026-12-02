const mongoose = require('mongoose');


const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    maxRegistrations: { type: Number, default: 3000, min: 0 },
    count: { type: Number, default: 0, min: 0 },
    isOpen: { type: Boolean, default: true },
  },
  { timestamps: true }
);

settingsSchema.statics.ensure = async function ensure(maxRegistrations) {
  try {
    return await this.findOneAndUpdate(
      { key: 'main' },
      { $setOnInsert: { key: 'main', maxRegistrations, count: 0, isOpen: true } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err.code === 11000) return this.findOne({ key: 'main' });
    throw err;
  }
};

module.exports = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);
