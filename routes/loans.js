const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { sendTelegramAlert } = require('../utils/helpers');

router.post('/apply', auth, async (req, res) => {
  const { loan_type, amount, duration_months, purpose } = req.body;
  if (!loan_type || !amount || !duration_months)
    return res.status(400).json({ error: 'Loan type, amount, and duration required.' });
  try {
    const r = await pool.query(
      'INSERT INTO loans (user_id, loan_type, amount, duration_months, purpose, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [req.user.id, loan_type, amount, duration_months, purpose, 'pending']
    );
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [req.user.id, 'Loan Application Submitted', `Your ${loan_type} application for $${amount} has been submitted and is under review.`, 'info']);

    // Telegram alert — loan application
    const u = (await pool.query('SELECT first_name, last_name, account_number, currency_symbol FROM users WHERE id=$1', [req.user.id])).rows[0];
    sendTelegramAlert(`💵 *Loan Application*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n📋 Type: ${loan_type}\n💰 Amount: ${u.currency_symbol}${parseFloat(amount).toFixed(2)}\n📅 Duration: ${duration_months} months\n📝 Purpose: ${(purpose || 'N/A').substring(0, 80)}`);

    res.json({ success: true, loan: r.rows[0] });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

router.get('/', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM loans WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ loans: r.rows });
});

router.get('/:id', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM loans WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  if (!r.rows.length) return res.status(404).json({ error: 'Not found.' });
  res.json({ loan: r.rows[0] });
});

module.exports = router;
