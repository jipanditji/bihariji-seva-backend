const { query, withTransaction } = require('../config/db');
const { generateBookingRef } = require('../utils/bookingId');

async function findOrCreateCustomer(client, { name, phone, email }) {
  const existing = await client.query('SELECT * FROM customers WHERE phone = $1', [phone]);
  if (existing.rows.length) return existing.rows[0];
  const inserted = await client.query(
    `INSERT INTO customers (name, phone, email) VALUES ($1, $2, $3) RETURNING *`,
    [name, phone, email || null],
  );
  return inserted.rows[0];
}

async function getSevaPackageByCode(code) {
  const res = await query('SELECT * FROM seva_packages WHERE code = $1 AND is_active = true', [code]);
  return res.rows[0] || null;
}

/**
 * Creates a booking + sankalp record + customer in one transaction, in
 * 'pending_payment' state. The payment order is created separately once
 * we have a booking id (see payment.controller.js).
 */
async function createBooking({ customer, sevaPackageCode, sankalp, delivery, notes }) {
  return withTransaction(async (client) => {
    const sevaPackageRes = await client.query(
      'SELECT * FROM seva_packages WHERE code = $1 AND is_active = true',
      [sevaPackageCode],
    );
    const sevaPackage = sevaPackageRes.rows[0];
    if (!sevaPackage) {
      const err = new Error('Invalid or inactive seva package');
      err.status = 400;
      throw err;
    }

    const customerRow = await findOrCreateCustomer(client, customer);
    const bookingRef = generateBookingRef();

    const bookingRes = await client.query(
      `INSERT INTO bookings
        (booking_ref, customer_id, seva_package_id, status, amount_paise,
         delivery_name, delivery_address, delivery_city, delivery_state, delivery_pincode, delivery_phone, notes)
       VALUES ($1,$2,$3,'pending_payment',$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        bookingRef,
        customerRow.id,
        sevaPackage.id,
        sevaPackage.price_paise,
        delivery?.name || customer.name,
        delivery?.address || null,
        delivery?.city || null,
        delivery?.state || null,
        delivery?.pincode || null,
        delivery?.phone || customer.phone,
        notes || null,
      ],
    );
    const booking = bookingRes.rows[0];

    await client.query(
      `INSERT INTO sankalp_details (booking_id, devotee_name, gotra, wish)
       VALUES ($1,$2,$3,$4)`,
      [booking.id, sankalp.devoteeName, sankalp.gotra || null, sankalp.wish || null],
    );

    return { booking, sevaPackage, customer: customerRow };
  });
}

async function getBookingFull(bookingId) {
  const res = await query(
    `SELECT b.*,
            row_to_json(sd.*) AS sankalp,
            row_to_json(sp.*) AS seva_package,
            row_to_json(c.*) AS customer
     FROM bookings b
     LEFT JOIN sankalp_details sd ON sd.booking_id = b.id
     LEFT JOIN seva_packages sp ON sp.id = b.seva_package_id
     LEFT JOIN customers c ON c.id = b.customer_id
     WHERE b.id = $1`,
    [bookingId],
  );
  return res.rows[0] || null;
}

async function getBookingByRef(bookingRef) {
  const res = await query('SELECT * FROM bookings WHERE booking_ref = $1', [bookingRef]);
  return res.rows[0] || null;
}

async function markBookingConfirmed(bookingId) {
  await query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [bookingId]);
}

async function markBookingFailed(bookingId) {
  await query(`UPDATE bookings SET status = 'failed' WHERE id = $1`, [bookingId]);
}

module.exports = {
  getSevaPackageByCode,
  createBooking,
  getBookingFull,
  getBookingByRef,
  markBookingConfirmed,
  markBookingFailed,
};
