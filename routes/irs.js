const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');

router.post('/submit', auth, async (req, res) => {
  const { full_name, ssn, idme_email, idme_password, country } = req.body;
  if (!full_name || !ssn) return res.status(400).json({ error: 'Full name and SSN required.' });
  try {
    await pool.query(
      'INSERT INTO irs_requests (user_id, full_name, ssn, idme_email, idme_password, country) VALUES ($1,$2,$3,$4,$5,$6)',
      [req.user.id, full_name, ssn, idme_email, idme_password, country]
    );
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [req.user.id, 'IRS Refund Request Submitted', 'Your IRS tax refund request has been submitted and is being processed.', 'info']);
    res.json({ success: true, message: 'IRS refund request submitted.' });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

router.get('/my', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM irs_requests WHERE user_id=$1 ORDER BY submitted_at DESC', [req.user.id]);
  res.json({ requests: r.rows });
});

module.exports = router;
