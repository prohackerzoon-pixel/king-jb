const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');

router.get('/plans', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM savings_plans WHERE is_active=TRUE ORDER BY interest_rate ASC');
  res.json({ plans: r.rows });
});

router.get('/my', auth, async (req, res) => {
  const r = await pool.query(
    'SELECT si.*, sp.name, sp.interest_rate, sp.duration_days FROM savings_investments si JOIN savings_plans sp ON si.plan_id=sp.id WHERE si.user_id=$1 ORDER BY si.created_at DESC',
    [req.user.id]
  );
  res.json({ investments: r.rows });
});

router.post('/invest', auth, async (req, res) => {
  const { plan_id, amount } = req.body;
  if (!plan_id || !amount || amount < 100) return res.status(400).json({ error: 'Plan and minimum $100 required.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const u = (await client.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    const plan = (await client.query('SELECT * FROM savings_plans WHERE id=$1 AND is_active=TRUE', [plan_id])).rows[0];
    if (!plan) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Plan not found.' }); }
    if (parseFloat(u.balance) < parseFloat(amount)) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Insufficient balance.' }); }
    const interest = (amount * plan.interest_rate / 100).toFixed(2);
    const maturesAt = new Date(Date.now() + plan.duration_days * 24 * 60 * 60 * 1000);
    await client.query('UPDATE users SET balance = balance - $1 WHERE id=$2', [amount, req.user.id]);
    await client.query(
      'INSERT INTO savings_investments (user_id, plan_id, amount, interest_earned, status, matures_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [req.user.id, plan_id, amount, interest, 'active', maturesAt]
    );
    await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [req.user.id, 'Savings Investment Created', `You invested $${amount} in ${plan.name}. Expected return: $${(parseFloat(amount) + parseFloat(interest)).toFixed(2)} on ${maturesAt.toDateString()}.`, 'success']);
    await client.query('COMMIT');
    res.json({ success: true });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Investment failed.' }); }
  finally { client.release(); }
});

module.exports = router;
