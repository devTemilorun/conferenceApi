
const mongoose = require('mongoose');

const config = require('../config');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');
const Settings = require('../models/Settings');
const Hostel = require('../models/Hostel');
const HostelSection = require('../models/HostelSection');
const { ensureHostels } = require('../services/rooms');
const { hashPassword } = require('../utils/password');

(async () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = process.env.ADMIN_NAME || 'Admin';

  if (!email || password.length < 8) {
    console.error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 8 characters in .env first.');
    process.exit(1);
  }

  try {
    await connectDB();
    await Promise.all([Admin.init(), Settings.init(), Hostel.init(), HostelSection.init()]);
    await Settings.ensure(config.maxRegistrations);
    await ensureHostels();

    const passwordHash = await hashPassword(password);
    await Admin.findOneAndUpdate({ email }, { $set: { email, name, passwordHash } }, { upsert: true, returnDocument: 'after' });

    console.log(`Admin ready: ${email}`);
    console.log('Settings and the 6 hostels are in place.');
    console.log('Remove ADMIN_PASSWORD from .env now that the account exists.');
  } catch (err) {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();