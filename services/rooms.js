const Hostel = require('../models/Hostel');
const HostelSection = require('../models/HostelSection');
const Registration = require('../models/Registration');
const { SECTIONS, HOSTELS, splitCapacity } = require('../config/hostels');
const { generateSerial, buildRegNo } = require('../utils/regNumber');



async function ensureHostels() {
  for (const h of HOSTELS) {
    let hostel;
    try {
      hostel = await Hostel.findOneAndUpdate(
        { gender: h.gender, ageRange: h.ageRange },
        { $setOnInsert: { name: h.name } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      if (err.code !== 11000) throw err; 
      hostel = await Hostel.findOne({ gender: h.gender, ageRange: h.ageRange });
    }

    const capacities = splitCapacity(h.capacity, SECTIONS.length);
    for (let i = 0; i < SECTIONS.length; i += 1) {
      try {
        await HostelSection.updateOne(
          { hostel: hostel._id, section: SECTIONS.at(i) },
          { $setOnInsert: { hostelName: hostel.name, capacity: capacities.at(i), occupied: 0 } },
          { upsert: true }
        );
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
  }
}



const hostelCache = new Map();
async function findHostel(gender, ageRange) {
  const key = `${gender}|${ageRange}`;
  if (hostelCache.has(key)) return hostelCache.get(key);
  const hostel = await Hostel.findOne({ gender, ageRange }).lean();
  if (hostel) hostelCache.set(key, hostel);
  return hostel;
}


async function allocateRoom(gender, ageRange) {
  const hostel = await findHostel(gender, ageRange);
  if (!hostel) return null;

  const section = await HostelSection.findOneAndUpdate(
    { hostel: hostel._id, $expr: { $lt: ['$occupied', '$capacity'] } },
    { $inc: { occupied: 1 } },
    { returnDocument: 'after', sort: { occupied: 1, section: 1 } }
  ).lean();

  if (!section) return null;
  return { hostel: hostel._id, hostelName: hostel.name, section: section.section };
}

async function releaseRoom(hostelId, section) {
  if (!hostelId || !section) return;
  await HostelSection.updateOne({ hostel: hostelId, section, occupied: { $gt: 0 } }, { $inc: { occupied: -1 } });
}

function roomOutcome(needsAccommodation, room) {
  if (!needsAccommodation) return { status: 'none', label: 'NONE' };
  if (!room) return { status: 'waitlist', label: 'WAITLIST' };
  return { status: 'assigned', label: room.hostelName };
}



async function assignRoomToRegistration(reg, fromStatuses = ['waitlist']) {
  const room = await allocateRoom(reg.gender, reg.ageRange);
  if (!room) return null;

  let serial = reg.serial;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const regNo = buildRegNo({ gender: reg.gender, roomLabel: room.hostelName, section: room.section, serial });
    try {
      const result = await Registration.updateOne(
        { _id: reg._id, accommodationStatus: { $in: fromStatuses } },
        {
          $set: {
            needsAccommodation: true,
            accommodationStatus: 'assigned',
            hostel: room.hostel,
            hostelName: room.hostelName,
            section: room.section,
            serial,
            regNo,
          },
        }
      );
      if (result.modifiedCount === 0) {
        await releaseRoom(room.hostel, room.section);
        return null;
      }
      return { hostelName: room.hostelName, section: room.section, regNo };
    } catch (err) {
      if (err.code === 11000 && attempt < 3) {
        serial = generateSerial(); 
        continue;
      }
      await releaseRoom(room.hostel, room.section);
      throw err;
    }
  }
  return null;
}


async function changeRoom(existing, patch) {
  const gender = patch.gender || existing.gender;
  const ageRange = patch.ageRange || existing.ageRange;
  const needs = patch.needsAccommodation !== undefined ? patch.needsAccommodation : existing.needsAccommodation;

  const room = needs ? await allocateRoom(gender, ageRange) : null;
  const { status, label } = roomOutcome(needs, room);
  let serial = existing.serial;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const regNo = buildRegNo({ gender, roomLabel: label, section: room ? room.section : null, serial });
    try {
      const updated = await Registration.findByIdAndUpdate(
        existing._id,
        {
          $set: {
            ...patch,
            needsAccommodation: needs,
            accommodationStatus: status,
            hostel: room ? room.hostel : null,
            hostelName: room ? room.hostelName : null,
            section: room ? room.section : null,
            serial,
            regNo,
          },
        },
        { returnDocument: 'after', runValidators: true }
      )
        .select('-passwordHash -__v')
        .lean();

      if (!updated) {
        if (room) await releaseRoom(room.hostel, room.section);
        return null;
      }
      if (existing.accommodationStatus === 'assigned') {
        await releaseRoom(existing.hostel, existing.section);
      }
      return updated;
    } catch (err) {
      const isRegNoClash = err.code === 11000 && err.keyPattern && err.keyPattern.regNo;
      if (isRegNoClash && attempt < 3) {
        serial = generateSerial();
        continue;
      }
      if (room) await releaseRoom(room.hostel, room.section);
      throw err;
    }
  }
  return null;
}

module.exports = {
  ensureHostels,
  allocateRoom,
  releaseRoom,
  roomOutcome,
  assignRoomToRegistration,
  changeRoom,
};