const { customAlphabet } = require('nanoid');

// Unambiguous alphabet (no 0/O, 1/I) for a booking ref people may read aloud on the phone.
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const nano = customAlphabet(alphabet, 6);

function generateBookingRef() {
  return `BJP-${nano()}`;
}

module.exports = { generateBookingRef };
