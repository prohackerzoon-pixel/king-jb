const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { generateCardNumber, generateCVV, generateExpiry } = require('../utils/helpers');

router.get('/', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM virtual_cards WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ cards: r.rows });
});

router.post('/apply', auth, async (req, res) => {
  try {
    const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    const r = await pool.query(
      'INSERT INTO virtual_cards (user_id, card_number, card_holder, expiry, cvv, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [req.user.id, generateCardNumber(), `${u.first_name} ${u.last_name}`.toUpperCase(), generateExpiry(), generateCVV(), 'pending']
    );
    res.json({ success: true, card: r.rows[0] });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

module.exports = router;
