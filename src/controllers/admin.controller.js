const { query } = require('../config/db');
const { issueAdminToken, verifyAdminCredentials } = require('../middleware/auth');

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const ok = await verifyAdminCredentials(email, password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    res.json({ token: issueAdminToken(email) });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared filtered-bookings query, used by both the JSON listing and the CSV export.
 */
async function queryBookings({ status, from, to, search, limit = 100, offset = 0 }) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`b.status = $${params.length}`);
  }
  if (from) {
    params.push(from);
    conditions.push(`b.created_at >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conditions.push(`b.created_at <= $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(c.phone ILIKE $${params.length} OR b.booking_ref ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(Number(limit));
  params.push(Number(offset));

  const sql = `
    SELECT b.id, b.booking_ref, b.status, b.amount_paise, b.created_at,
           c.name AS customer_name, c.phone AS customer_phone,
           sp.name AS seva_package_name,
           p.gateway_payment_id, p.status AS payment_status
    FROM bookings b
    JOIN customers c ON c.id = b.customer_id
    JOIN seva_packages sp ON sp.id = b.seva_package_id
    LEFT JOIN LATERAL (
      SELECT * FROM payments WHERE payments.booking_id = b.id ORDER BY updated_at DESC LIMIT 1
    ) p ON true
    ${where}
    ORDER BY b.created_at DESC
    LIMIT $${params.length - 1} OFFSET $${params.length}
  `;

  const result = await query(sql, params);
  return result.rows;
}

/**
 * Queryable listing with basic filters — status, date range, search by phone/ref.
 * Powers the admin dashboard table.
 */
async function listBookings(req, res, next) {
  try {
    const rows = await queryBookings(req.query);
    res.json({ bookings: rows });
  } catch (err) {
    next(err);
  }
}

/**
 * CSV export of the same filtered set, for offline reconciliation.
 */
async function exportBookingsCsv(req, res, next) {
  try {
    const rows = await queryBookings({ ...req.query, limit: req.query.limit || 10000 });

    const header = 'booking_ref,status,amount_inr,customer_name,customer_phone,seva_package,payment_id,payment_status,created_at\n';
    const csvRows = rows
      .map((r) =>
        [
          r.booking_ref,
          r.status,
          (r.amount_paise / 100).toFixed(2),
          `"${(r.customer_name || '').replace(/"/g, '""')}"`,
          r.customer_phone,
          `"${r.seva_package_name}"`,
          r.gateway_payment_id || '',
          r.payment_status || '',
          new Date(r.created_at).toISOString(),
        ].join(','),
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="bookings-export.csv"');
    res.send(header + csvRows);
  } catch (err) {
    next(err);
  }
}

async function getBookingDetail(req, res, next) {
  try {
    const result = await query(
      `SELECT b.*, row_to_json(sd.*) AS sankalp, row_to_json(sp.*) AS seva_package,
              row_to_json(c.*) AS customer,
              (SELECT json_agg(p.*) FROM payments p WHERE p.booking_id = b.id) AS payments,
              (SELECT file_path FROM receipts r WHERE r.booking_id = b.id) AS receipt_path
       FROM bookings b
       LEFT JOIN sankalp_details sd ON sd.booking_id = b.id
       LEFT JOIN seva_packages sp ON sp.id = b.seva_package_id
       LEFT JOIN customers c ON c.id = b.customer_id
       WHERE b.id = $1`,
      [req.params.id],
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { login, listBookings, exportBookingsCsv, getBookingDetail };
