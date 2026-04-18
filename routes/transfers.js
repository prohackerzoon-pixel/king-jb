const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { generateReferenceId } = require('../utils/helpers');

/* POST /api/transfers/local */
router.post('/local', auth, async (req, res) => {
  const { account_number, amount, bank_name, transfer_type, description, pin } = req.body;
  if (!account_number || !amount || amount < 1) return res.status(400).json({ error: 'Invalid details.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sender = (await client.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    if (!sender) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Sender not found.' }); }

    if (sender.transaction_pin && pin) {
      const valid = await bcrypt.compare(pin, sender.transaction_pin);
      if (!valid) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Incorrect PIN.' }); }
    }

    if (parseFloat(sender.balance) < parseFloat(amount))
      { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Insufficient balance.' }); }

    const receiver = (await client.query('SELECT * FROM users WHERE account_number=$1', [account_number])).rows[0];
    if (!receiver) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Recipient account not found.' }); }
    if (receiver.id === sender.id) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Cannot transfer to yourself.' }); }

    const refId = generateReferenceId();
    await client.query('UPDATE users SET balance = balance - $1 WHERE id=$2', [amount, sender.id]);
    await client.query('UPDATE users SET balance = balance + $1 WHERE id=$2', [amount, receiver.id]);

    await client.query(
      'INSERT INTO transfers (sender_id, receiver_id, amount, currency, description, reference_id, status) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [sender.id, receiver.id, amount, sender.currency, description || 'Transfer', refId, 'completed']
    );

    await client.query(
      'INSERT INTO transactions (user_id, type, amount, currency, status, description, reference_id, scope) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [sender.id, 'transfer_out', amount, sender.currency, 'completed', `Transfer to ${receiver.first_name} ${receiver.last_name}`, refId, 'debit']
    );
    await client.query(
      'INSERT INTO transactions (user_id, type, amount, currency, status, description, reference_id, scope) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [receiver.id, 'transfer_in', amount, receiver.currency, 'completed', `Transfer from ${sender.first_name} ${sender.last_name}`, refId, 'credit']
    );

    // Notifications
    await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [receiver.id, 'Transfer Received', `You received ${sender.currency_symbol}${amount} from ${sender.first_name} ${sender.last_name}.`, 'success']);

    await client.query('COMMIT');
    res.json({ success: true, reference_id: refId, message: 'Transfer successful.' });
  } catch(e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: 'Transfer failed.' });
  } finally {
    client.release();
  }
});

/* POST /api/transfers/international */
router.post('/international', auth, async (req, res) => {
  const { method, amount, recipient_name, recipient_account, bank_name, country, description } = req.body;
  if (!method || !amount) return res.status(400).json({ error: 'Method and amount required.' });
  try {
    const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    await pool.query(
      'INSERT INTO international_transfers (user_id, amount, currency, method, recipient_name, recipient_account, bank_name, country, description, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [req.user.id, amount, u.currency, method, recipient_name, recipient_account, bank_name, country, description, 'pending']
    );
    res.json({ success: true, message: 'International transfer submitted. Admin will process it.' });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

/* GET /api/transfers */
router.get('/', auth, async (req, res) => {
  const r = await pool.query(
    'SELECT * FROM transactions WHERE user_id=$1 AND type IN ($2,$3) ORDER BY created_at DESC LIMIT 50',
    [req.user.id, 'transfer_out', 'transfer_in']
  );
  res.json({ transfers: r.rows });
});

module.exports = router;
