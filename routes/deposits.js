const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { sendTelegramAlert } = require('../utils/helpers');

/* POST /api/deposits */
router.post('/', auth, async (req, res) => {
  const { amount, currency } = req.body;
  if (!amount || amount < 1) return res.status(400).json({ error: 'Invalid amount.' });
  try {
    const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    const r = await pool.query(
      'INSERT INTO deposits (user_id, amount, currency, status) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.user.id, amount, currency || u.currency, 'pending']
    );

    // Telegram alert — deposit request
    sendTelegramAlert(`💰 *Deposit Request*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n💵 Amount: ${u.currency_symbol}${parseFloat(amount).toFixed(2)}\n💱 Currency: ${currency || u.currency}`);

    res.status(201).json({ deposit: r.rows[0] });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

/* GET /api/deposits */
router.get('/', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM deposits WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ deposits: r.rows });
});

module.exports = router;
