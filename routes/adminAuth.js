const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../database/db');
const { signAdmin } = require('../middleware/adminAuth');

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required.' });
  try {
    const r = await pool.query('SELECT * FROM admin_users WHERE username=$1', [username]);
    if (!r.rows.length) return res.status(400).json({ error: 'Invalid credentials.' });
    const admin = r.rows[0];
    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) return res.status(400).json({ error: 'Invalid credentials.' });
    const token = signAdmin({ id: admin.id, username: admin.username });
    res.json({ token, admin: { id: admin.id, username: admin.username } });
  } catch(e) { res.status(500).json({ error: 'Login failed.' }); }
});

module.exports = router;
