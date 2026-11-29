const crypto = require('crypto');

function generateSerial() {
  return String(crypto.randomInt(100000, 1000000));
}


function buildRegNo({ gender, roomLabel, section, serial }) {
  return [String(gender).toUpperCase(), roomLabel || 'NONE', section || '-', serial].join('/');
}

module.exports = { generateSerial, buildRegNo };
