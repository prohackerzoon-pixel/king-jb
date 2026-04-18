const jwt = require('jsonwebtoken');
const ADMIN_JWT_SECRET = 'novatrust_admin_jwt_secret_2025';

function adminAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.admin = jwt.verify(token, ADMIN_JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid admin token' });
  }
}

function signAdmin(payload) {
  return jwt.sign(payload, ADMIN_JWT_SECRET, { expiresIn: '7d' });
}

module.exports = { adminAuth, signAdmin };
