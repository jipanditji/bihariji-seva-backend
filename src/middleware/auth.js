const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

function issueAdminToken(email) {
  return jwt.sign({ sub: email, role: 'admin' }, env.admin.jwtSecret, { expiresIn: '12h' });
}

async function verifyAdminCredentials(email, password) {
  if (email !== env.admin.email) return false;
  return bcrypt.compare(password, env.admin.passwordHash);
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing admin token' });

  try {
    const decoded = jwt.verify(token, env.admin.jwtSecret);
    if (decoded.role !== 'admin') throw new Error('Not an admin token');
    req.admin = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired admin token' });
  }
}

module.exports = { issueAdminToken, verifyAdminCredentials, requireAdmin };
