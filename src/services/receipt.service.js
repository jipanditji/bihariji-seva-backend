const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const env = require('../config/env');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/**
 * Generates a booking/payment receipt PDF and writes it to disk.
 * Returns the relative file path (store this in the receipts table).
 */
async function generateReceipt({ booking, sankalp, payment, sevaPackage }) {
  ensureDir(env.receiptStoragePath);
  const fileName = `${booking.booking_ref}.pdf`;
  const filePath = path.join(env.receiptStoragePath, fileName);

  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  doc
    .fontSize(20)
    .text('Bihariji Peraashrit', { align: 'center' })
    .fontSize(11)
    .fillColor('#6B1E23')
    .text('Seva Booking Receipt', { align: 'center' })
    .fillColor('black')
    .moveDown(1.5);

  doc.fontSize(11);
  const row = (label, value) => {
    doc.font('Helvetica-Bold').text(`${label}: `, { continued: true }).font('Helvetica').text(value || '-');
  };

  row('Booking Reference', booking.booking_ref);
  row('Date', new Date(booking.created_at).toLocaleString('en-IN'));
  row('Seva Package', sevaPackage.name);
  row('Devotee Name', sankalp?.devotee_name);
  row('Gotra', sankalp?.gotra);
  row('Sankalp / Wish', sankalp?.wish);
  doc.moveDown(0.5);
  row('Amount Paid', `Rs. ${(payment.amount_paise / 100).toFixed(2)}`);
  row('Payment ID', payment.gateway_payment_id);
  row('Payment Status', payment.status);
  doc.moveDown(0.5);
  row('Delivery Name', booking.delivery_name);
  row('Delivery Address', [
    booking.delivery_address,
    booking.delivery_city,
    booking.delivery_state,
    booking.delivery_pincode,
  ].filter(Boolean).join(', '));

  doc.moveDown(2);
  doc
    .fontSize(9)
    .fillColor('gray')
    .text(
      'This is a computer-generated receipt for the seva booking made on biharijiperaashrit.com. ' +
        'For queries, reach us on WhatsApp via the contact link on the website.',
      { align: 'center' },
    );

  doc.end();

  await new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return filePath;
}

module.exports = { generateReceipt };
