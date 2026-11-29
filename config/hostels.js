const SECTIONS = ['A', 'B', 'C'];

const HOSTELS = [
  { name: 'JOSEPH', gender: 'male', ageRange: '0-14', capacity: 400 },
  { name: 'JOSHUA', gender: 'male', ageRange: '15-30', capacity: 2434 },
  { name: 'DAVID', gender: 'male', ageRange: '31-above', capacity: 600 },

  { name: 'MARY', gender: 'female', ageRange: '0-14', capacity: 400 },
  { name: 'ESTHER', gender: 'female', ageRange: '15-30', capacity: 2434 },
  { name: 'RUTH', gender: 'female', ageRange: '31-above', capacity: 600 },
];

function splitCapacity(total, parts) {
  const base = Math.floor(total / parts);
  const extra = total % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

module.exports = { SECTIONS, HOSTELS, splitCapacity };
