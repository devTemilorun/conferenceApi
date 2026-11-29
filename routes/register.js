const express = require('express');
const rateLimit = require('express-rate-limit');
const Registration = require('../models/Registration');
const Settings = require('../models/Settings');
const validate = require('../middleware/validate');
const { registrationSchema } = require('../validators/registration');
const { hashPassword } = require('../utils/password');
const { generateSerial, buildRegNo } = require('../utils/regNumber');
const { signUserToken } = require('../utils/token');
const { allocateRoom, releaseRoom, roomOutcome } = require('../services/rooms');
const { sendConfirmationEmail } = require('../services/email');

const router = express.Router();

const registerLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts from this network. Please wait a few minutes and try again.' },
});


const releaseSlot = () =>
  Settings.updateOne({ key: 'main', count: { $gt: 0 } }, { $inc: { count: -1 } }).catch((err) =>
    console.error('Failed to release slot:', err.message)
  );


  async function rollback(room) {
  try {
    if (room) await releaseRoom(room.hostel, room.section);
  } catch (err) {
    console.error('Failed to release room:', err.message);
  }
  await releaseSlot();
}

router.post('/', registerLimiter, validate(registrationSchema), async (req, res, next) => {
  try {
    const { website, password, ...data } = req.body;



    if (website) {
      return res.status(201).json({
        success: true,
        registration: {
          regNo: buildRegNo({ gender: data.gender, roomLabel: 'NONE', section: null, serial: generateSerial() }),
          fullName: data.fullName,
        },
      });
    }

    const passwordHash = await hashPassword(password);



    const slot = await Settings.findOneAndUpdate(
      { key: 'main', isOpen: true, $expr: { $lt: ['$count', '$maxRegistrations'] } },
      { $inc: { count: 1 } },
      { new: true }
    );

    if (!slot) {
      const current = await Settings.findOne({ key: 'main' }).lean();
      if (current && !current.isOpen) {
        return res.status(403).json({ message: 'Registration is currently closed.' });
      }
      return res.status(409).json({ message: 'Registration is full. All places have been taken.' });
    }

    let room = null;
    if (data.needsAccommodation) {
      try {
        room = await allocateRoom(data.gender, data.ageRange);
      } catch (err) {
        await rollback(null);
        throw err;
      }
    }
    const { status, label } = roomOutcome(data.needsAccommodation, room);



    let serial = generateSerial();
    let registration = null;

    for (let attempt = 0; attempt < 4 && !registration; attempt += 1) {
      try {
        registration = await Registration.create({
          ...data,
          passwordHash,
          serial,
          regNo: buildRegNo({ gender: data.gender, roomLabel: label, section: room ? room.section : null, serial }),
          accommodationStatus: status,
          hostel: room ? room.hostel : null,
          hostelName: room ? room.hostelName : null,
          section: room ? room.section : null,
        });
      } catch (err) {
        if (err.code === 11000) {
          const field = Object.keys(err.keyPattern || err.keyValue || {}).at(0);
          if (field === 'regNo') {
            serial = generateSerial();
            continue;
          }
          await rollback(room);
          const message =
            field === 'phone' ? 'This phone number is already registered. Please log in instead.' : 'This registration already exists.';
          return res.status(409).json({ message, errors: { [field === 'phone' ? 'phone' : 'general']: message } });
        }
        await rollback(room);
        throw err;
      }
    }

    if (!registration) {
      await rollback(room);
      return res.status(500).json({ message: 'Could not complete registration. Please try again.' });
    }


    res.status(201).json({
      success: true,
      token: signUserToken(registration._id),
      registration: {
        regNo: registration.regNo,
        fullName: registration.fullName,
        email: registration.email,
        phone: registration.phone,
        gender: registration.gender,
        ageRange: registration.ageRange,
        needsAccommodation: registration.needsAccommodation,
        accommodation: {
          status: registration.accommodationStatus,
          hostel: registration.hostelName,
          section: registration.section,
        },
      },
    });

    

    sendConfirmationEmail(registration)
      .then((ok) =>
        Registration.updateOne({ _id: registration._id }, { $set: { emailSent: ok }, $inc: { emailAttempts: 1 } })
      )
      .catch((err) => console.error('Post-registration email step failed:', err.message));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
