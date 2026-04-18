const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { generateReferenceId, sendTelegramAlert } = require('../utils/helpers');

/* POST /api/withdrawals/session - Save bank details */
router.post('/session', auth, async (req, res) => {
  const { amount, account_number, account_name, transfer_type } = req.body;
  if (!amount || !account_number || !account_name) return res.status(400).json({ error: 'All details required.' });
  try {
    await pool.query(
      `INSERT INTO withdrawal_sessions (user_id, step, amount, account_number, account_name, transfer_type, token_verified, winner_verified, pin_verified, updated_at)
       VALUES ($1,2,$2,$3,$4,$5,FALSE,FALSE,FALSE,NOW())
       ON CONFLICT (user_id) DO UPDATE SET step=2, amount=$2, account_number=$3, account_name=$4, transfer_type=$5, token_verified=FALSE, winner_verified=FALSE, pin_verified=FALSE, updated_at=NOW()`,
      [req.user.id, amount, account_number, account_name, transfer_type || 'Bank Transfer']
    );
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: 'Failed to save session.' }); }
});

/* GET /api/withdrawals/session */
router.get('/session', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM withdrawal_sessions WHERE user_id=$1', [req.user.id]);
  res.json({ session: r.rows[0] || null });
});

/* PUT /api/withdrawals/session/step */
router.put('/session/step', auth, async (req, res) => {
  const { step, code_type } = req.body;
  let extra = '';
  if (code_type === 'withdrawal_token') extra = ', token_verified=TRUE';
  if (code_type === 'winner_code') extra = ', winner_verified=TRUE';
  if (code_type === 'state_pin') extra = ', pin_verified=TRUE';
  await pool.query(`UPDATE withdrawal_sessions SET step=$1 ${extra}, updated_at=NOW() WHERE user_id=$2`, [step, req.user.id]);
  res.json({ success: true });
});

/* DELETE /api/withdrawals/session */
router.delete('/session', auth, async (req, res) => {
  await pool.query('DELETE FROM withdrawal_sessions WHERE user_id=$1', [req.user.id]);
  res.json({ success: true });
});

/* POST /api/withdrawals/verify-code */
router.post('/verify-code', auth, async (req, res) => {
  const { code_type, code_value } = req.body;
  if (!code_type || !code_value) return res.status(400).json({ error: 'Code type and value required.' });
  const r = await pool.query(
    'SELECT id FROM withdrawal_codes WHERE user_id=$1 AND code_type=$2 AND code_value=$3 AND is_used=FALSE ORDER BY created_at DESC LIMIT 1',
    [req.user.id, code_type, code_value.toUpperCase()]
  );
  if (!r.rows.length) return res.status(400).json({ error: 'Invalid or already used code. Contact Admin Chat for a new code.' });
  await pool.query('UPDATE withdrawal_codes SET is_used=TRUE WHERE id=$1', [r.rows[0].id]);
  res.json({ success: true });
});

/* POST /api/withdrawals - Submit final withdrawal */
router.post('/', auth, async (req, res) => {
  const { amount, account_number, account_name, transfer_type } = req.body;
  if (!amount || !account_number || !account_name) return res.status(400).json({ error: 'All bank details required.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const u = (await client.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    if (parseFloat(u.balance) < parseFloat(amount)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Insufficient balance.' });
    }

    await client.query('UPDATE users SET balance = balance - $1 WHERE id=$2', [amount, req.user.id]);

    const refId = generateReferenceId();
    await client.query(
      'INSERT INTO withdrawals (user_id, amount, currency, account_number, account_name, transfer_type, status) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [req.user.id, amount, u.currency, account_number, account_name, transfer_type, 'pending']
    );
    await client.query(
      'INSERT INTO transactions (user_id, type, amount, currency, status, description, reference_id, scope) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [req.user.id, 'withdrawal', amount, u.currency, 'pending', `Withdrawal to ${account_name}`, refId, 'debit']
    );
    await client.query(
      'INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [req.user.id, 'Withdrawal Submitted', `Your withdrawal of ${u.currency_symbol}${amount} is pending admin approval.`, 'info']
    );

    await client.query('COMMIT');

    // Telegram alert — withdrawal submitted
    sendTelegramAlert(`🏧 *Withdrawal Request*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n💰 Amount: ${u.currency_symbol}${parseFloat(amount).toFixed(2)}\n🏦 Bank Account: ${account_name} — ${account_number}\n📋 Type: ${transfer_type}`);

    res.json({ success: true, message: 'Withdrawal submitted. Pending admin approval.' });
  } catch(e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Withdrawal failed.' });
  } finally {
    client.release();
  }
});

/* GET /api/withdrawals */
router.get('/', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ withdrawals: r.rows });
});

module.exports = router;
