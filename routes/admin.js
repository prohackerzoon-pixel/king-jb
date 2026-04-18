const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../database/db');
const { adminAuth } = require('../middleware/adminAuth');
const { generateCode } = require('../utils/helpers');

/* DASHBOARD */
router.get('/dashboard', adminAuth, async (req, res) => {
  try {
    const [users, deposits, withdrawals, pendingKyc, loans, irs, tickets, totalFees, pendingDep, pendingWd] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM users'),
      pool.query("SELECT COUNT(*),COALESCE(SUM(amount),0) as total FROM deposits WHERE status='approved'"),
      pool.query("SELECT COUNT(*),COALESCE(SUM(amount),0) as total FROM withdrawals WHERE status='approved'"),
      pool.query("SELECT COUNT(*) FROM kyc_submissions WHERE status='pending'"),
      pool.query("SELECT COUNT(*) FROM loans WHERE status='pending'"),
      pool.query("SELECT COUNT(*) FROM irs_requests WHERE status='pending'"),
      pool.query("SELECT COUNT(*) FROM support_tickets WHERE status='open'"),
      pool.query("SELECT COUNT(*) FROM deposits WHERE status='pending'"),
      pool.query("SELECT COUNT(*) FROM withdrawals WHERE status='pending'"),
      pool.query("SELECT COALESCE(SUM(fee),0) as total FROM transactions WHERE fee > 0"),
    ]);
    const recentUsers = await pool.query('SELECT id,first_name,last_name,email,account_number,currency,balance,kyc_status,created_at FROM users ORDER BY created_at DESC LIMIT 10');
    const recentTxns = await pool.query('SELECT t.*,u.first_name,u.last_name FROM transactions t JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC LIMIT 10');
    res.json({
      stats: {
        total_users: parseInt(users.rows[0].count),
        total_deposits: parseFloat(deposits.rows[0].total),
        total_withdrawals: parseFloat(withdrawals.rows[0].total),
        pending_kyc: parseInt(pendingKyc.rows[0].count),
        pending_loans: parseInt(loans.rows[0].count),
        pending_irs: parseInt(irs.rows[0].count),
        open_tickets: parseInt(tickets.rows[0].count),
        total_fees: parseFloat(totalFees.rows[0].total),
        pending_deposits: parseInt(pendingDep.rows[0].count),
        pending_withdrawals: parseInt(pendingWd.rows[0].count),
      },
      recent_users: recentUsers.rows,
      recent_transactions: recentTxns.rows
    });
  } catch(e) { console.error(e); res.status(500).json({ error: 'Failed.' }); }
});

/* USERS */
router.get('/users', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
  res.json({ users: r.rows });
});

router.get('/users/:id', adminAuth, async (req, res) => {
  const u = await pool.query('SELECT * FROM users WHERE id=$1', [req.params.id]);
  if (!u.rows.length) return res.status(404).json({ error: 'Not found.' });
  const txns = await pool.query('SELECT * FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [req.params.id]);
  res.json({ user: u.rows[0], transactions: txns.rows });
});

router.put('/users/:id/balance', adminAuth, async (req, res) => {
  const { action, amount, note } = req.body;
  if (!action || !amount) return res.status(400).json({ error: 'Action and amount required.' });
  const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.params.id])).rows[0];
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (action === 'add') {
      await client.query('UPDATE users SET balance = balance + $1 WHERE id=$2', [amount, req.params.id]);
      await client.query('INSERT INTO transactions (user_id, type, amount, currency, status, description, scope) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [req.params.id, 'deposit', amount, u.currency, 'completed', note || 'Admin credit', 'credit']);
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [req.params.id, 'Account Credited', `${u.currency_symbol}${amount} has been added to your account.${note ? ' Note: ' + note : ''}`, 'success']);
    } else if (action === 'remove') {
      await client.query('UPDATE users SET balance = balance - $1 WHERE id=$2', [amount, req.params.id]);
      await client.query('INSERT INTO transactions (user_id, type, amount, currency, status, description, scope) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [req.params.id, 'debit', amount, u.currency, 'completed', note || 'Admin debit', 'debit']);
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [req.params.id, 'Account Debited', `${u.currency_symbol}${amount} has been deducted from your account.${note ? ' Note: ' + note : ''}`, 'warning']);
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Failed.' }); }
  finally { client.release(); }
});

router.put('/users/:id/status', adminAuth, async (req, res) => {
  const { is_active } = req.body;
  await pool.query('UPDATE users SET is_active=$1 WHERE id=$2', [is_active, req.params.id]);
  res.json({ success: true });
});

/* DEPOSITS */
router.get('/deposits', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT d.*,u.first_name,u.last_name,u.email,u.account_number,u.currency_symbol FROM deposits d JOIN users u ON d.user_id=u.id ORDER BY d.created_at DESC');
  res.json({ deposits: r.rows });
});

router.put('/deposits/:id', adminAuth, async (req, res) => {
  const { action, note } = req.body;
  const d = (await pool.query('SELECT * FROM deposits WHERE id=$1', [req.params.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("UPDATE deposits SET status=$1, admin_note=$2 WHERE id=$3", [action, note || null, req.params.id]);
    if (action === 'approved') {
      await client.query('UPDATE users SET balance = balance + $1 WHERE id=$2', [d.amount, d.user_id]);
      const u = (await client.query('SELECT * FROM users WHERE id=$1', [d.user_id])).rows[0];
      await client.query('INSERT INTO transactions (user_id, type, amount, currency, status, description, scope) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [d.user_id, 'deposit', d.amount, d.currency, 'completed', 'Deposit approved by admin', 'credit']);
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [d.user_id, 'Deposit Approved', `Your deposit of ${u.currency_symbol}${d.amount} has been approved and credited to your account.`, 'success']);
    } else if (action === 'rejected') {
      const u = (await client.query('SELECT currency_symbol FROM users WHERE id=$1', [d.user_id])).rows[0];
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [d.user_id, 'Deposit Rejected', `Your deposit of ${u.currency_symbol}${d.amount} was rejected.${note ? ' Reason: ' + note : ''}`, 'error']);
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Failed.' }); }
  finally { client.release(); }
});

/* WITHDRAWALS */
router.get('/withdrawals', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT w.*,u.first_name,u.last_name,u.email,u.account_number,u.currency_symbol FROM withdrawals w JOIN users u ON w.user_id=u.id ORDER BY w.created_at DESC');
  res.json({ withdrawals: r.rows });
});

router.put('/withdrawals/:id', adminAuth, async (req, res) => {
  const { action, note } = req.body;
  const w = (await pool.query('SELECT * FROM withdrawals WHERE id=$1', [req.params.id])).rows[0];
  if (!w) return res.status(404).json({ error: 'Not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("UPDATE withdrawals SET status=$1, admin_note=$2 WHERE id=$3", [action, note || null, req.params.id]);
    const u = (await client.query('SELECT * FROM users WHERE id=$1', [w.user_id])).rows[0];
    if (action === 'approved') {
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [w.user_id, 'Withdrawal Approved', `Your withdrawal of ${u.currency_symbol}${w.amount} has been approved and is being processed.`, 'success']);
    } else if (action === 'rejected') {
      await client.query('UPDATE users SET balance = balance + $1 WHERE id=$2', [w.amount, w.user_id]);
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [w.user_id, 'Withdrawal Rejected', `Your withdrawal of ${u.currency_symbol}${w.amount} was rejected. Funds refunded.${note ? ' Reason: ' + note : ''}`, 'error']);
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Failed.' }); }
  finally { client.release(); }
});

/* GENERATE WITHDRAWAL CODES */
router.post('/withdrawal-codes/:userId', adminAuth, async (req, res) => {
  const { code_type } = req.body;
  if (!code_type) return res.status(400).json({ error: 'Code type required.' });
  const code = generateCode(6);
  await pool.query('INSERT INTO withdrawal_codes (user_id, code_type, code_value) VALUES ($1,$2,$3)',
    [req.params.userId, code_type, code]);
  res.json({ success: true, code });
});

/* KYC */
router.get('/kyc', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT k.*,u.first_name,u.last_name,u.email,u.account_number FROM kyc_submissions k JOIN users u ON k.user_id=u.id ORDER BY k.submitted_at DESC');
  res.json({ submissions: r.rows });
});

router.put('/kyc/:id', adminAuth, async (req, res) => {
  const { action, note } = req.body;
  const k = (await pool.query('SELECT * FROM kyc_submissions WHERE id=$1', [req.params.id])).rows[0];
  if (!k) return res.status(404).json({ error: 'Not found.' });
  await pool.query("UPDATE kyc_submissions SET status=$1, admin_note=$2 WHERE id=$3", [action, note || null, req.params.id]);
  if (action === 'approved') {
    await pool.query("UPDATE users SET kyc_status='verified', kyc_level=1 WHERE id=$1", [k.user_id]);
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [k.user_id, 'KYC Verified!', 'Congratulations! Your identity has been verified. You now have access to all NovaTrust features.', 'success']);
  } else if (action === 'rejected') {
    await pool.query("UPDATE users SET kyc_status='rejected' WHERE id=$1", [k.user_id]);
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [k.user_id, 'KYC Rejected', `Your KYC verification was rejected.${note ? ' Reason: ' + note : ' Please resubmit with correct documents.'}`, 'error']);
  }
  res.json({ success: true });
});

/* CARDS */
router.get('/cards', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT c.*,u.first_name,u.last_name,u.email FROM virtual_cards c JOIN users u ON c.user_id=u.id ORDER BY c.created_at DESC');
  res.json({ cards: r.rows });
});

router.put('/cards/:id', adminAuth, async (req, res) => {
  const { status } = req.body;
  const c = (await pool.query('SELECT * FROM virtual_cards WHERE id=$1', [req.params.id])).rows[0];
  await pool.query('UPDATE virtual_cards SET status=$1 WHERE id=$2', [status, req.params.id]);
  if (status === 'active') {
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [c.user_id, 'Virtual Card Activated', 'Your virtual card has been approved and is ready to use.', 'success']);
  }
  res.json({ success: true });
});

/* LOANS */
router.get('/loans', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT l.*,u.first_name,u.last_name,u.email,u.account_number,u.currency_symbol FROM loans l JOIN users u ON l.user_id=u.id ORDER BY l.created_at DESC');
  res.json({ loans: r.rows });
});

router.put('/loans/:id', adminAuth, async (req, res) => {
  const { action, interest_rate, note } = req.body;
  const l = (await pool.query('SELECT * FROM loans WHERE id=$1', [req.params.id])).rows[0];
  if (!l) return res.status(404).json({ error: 'Not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const total = interest_rate ? (parseFloat(l.amount) + parseFloat(l.amount) * parseFloat(interest_rate) / 100).toFixed(2) : l.amount;
    await client.query("UPDATE loans SET status=$1, interest_rate=$2, total_repayment=$3, admin_note=$4 WHERE id=$5",
      [action, interest_rate || 0, total, note || null, req.params.id]);
    const u = (await client.query('SELECT * FROM users WHERE id=$1', [l.user_id])).rows[0];
    if (action === 'active') {
      await client.query('UPDATE users SET balance = balance + $1 WHERE id=$2', [l.amount, l.user_id]);
      await client.query('INSERT INTO transactions (user_id, type, amount, currency, status, description, scope) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [l.user_id, 'loan', l.amount, u.currency, 'completed', `${l.loan_type} loan disbursed`, 'credit']);
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [l.user_id, 'Loan Approved!', `Your ${l.loan_type} of ${u.currency_symbol}${l.amount} has been approved and credited to your account. Total repayment: ${u.currency_symbol}${total}.`, 'success']);
    } else if (action === 'rejected') {
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [l.user_id, 'Loan Rejected', `Your ${l.loan_type} application was rejected.${note ? ' Reason: ' + note : ''}`, 'error']);
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Failed.' }); }
  finally { client.release(); }
});

/* IRS */
router.get('/irs', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT i.*,u.first_name,u.last_name,u.email FROM irs_requests i JOIN users u ON i.user_id=u.id ORDER BY i.submitted_at DESC');
  res.json({ requests: r.rows });
});

router.put('/irs/:id', adminAuth, async (req, res) => {
  const { status, note } = req.body;
  const i = (await pool.query('SELECT * FROM irs_requests WHERE id=$1', [req.params.id])).rows[0];
  await pool.query('UPDATE irs_requests SET status=$1, admin_note=$2 WHERE id=$3', [status, note, req.params.id]);
  await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
    [i.user_id, 'IRS Refund Update', `Your IRS tax refund request status: ${status}.${note ? ' Note: ' + note : ''}`, status === 'approved' ? 'success' : 'info']);
  res.json({ success: true });
});

/* SUPPORT TICKETS */
router.get('/tickets', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT t.*,u.first_name,u.last_name,u.email FROM support_tickets t JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC');
  res.json({ tickets: r.rows });
});

router.put('/tickets/:id', adminAuth, async (req, res) => {
  const { status, admin_reply } = req.body;
  const t = (await pool.query('SELECT * FROM support_tickets WHERE id=$1', [req.params.id])).rows[0];
  await pool.query('UPDATE support_tickets SET status=$1, admin_reply=$2 WHERE id=$3', [status, admin_reply, req.params.id]);
  if (admin_reply) {
    await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
      [t.user_id, 'Support Ticket Update', `Your ticket "${t.title}" has been updated. Admin reply: ${admin_reply}`, 'info']);
  }
  res.json({ success: true });
});

/* SUPPORT CHAT (complaints) */
router.get('/support-chat', adminAuth, async (req, res) => {
  const convos = await pool.query(`
    SELECT DISTINCT ON (sm.user_id) sm.*, u.first_name, u.last_name, u.email, u.account_number,
    (SELECT COUNT(*) FROM support_messages WHERE user_id=sm.user_id AND sender_type='user' AND is_read=FALSE) as unread
    FROM support_messages sm JOIN users u ON sm.user_id=u.id
    ORDER BY sm.user_id, sm.created_at DESC
  `);
  res.json({ conversations: convos.rows });
});

router.get('/support-chat/unread/total', adminAuth, async (req, res) => {
  const r = await pool.query("SELECT COUNT(*) FROM support_messages WHERE sender_type='user' AND is_read=FALSE");
  res.json({ unread: parseInt(r.rows[0].count) });
});

router.get('/support-chat/:userId', adminAuth, async (req, res) => {
  const since = parseInt(req.query.since) || 0;
  let r;
  if (since) {
    r = await pool.query('SELECT * FROM support_messages WHERE user_id=$1 AND id>$2 ORDER BY created_at ASC', [req.params.userId, since]);
  } else {
    r = await pool.query('SELECT * FROM support_messages WHERE user_id=$1 ORDER BY created_at ASC', [req.params.userId]);
  }
  await pool.query("UPDATE support_messages SET is_read=TRUE WHERE user_id=$1 AND sender_type='user'", [req.params.userId]);
  res.json({ messages: r.rows });
});

router.post('/support-chat/:userId', adminAuth, async (req, res) => {
  const { message, message_type, file_data } = req.body;
  if (!message && !file_data) return res.status(400).json({ error: 'Message required.' });
  if (file_data && file_data.length > 7000000) return res.status(400).json({ error: 'Image too large. Max 5MB.' });
  const r = await pool.query(
    "INSERT INTO support_messages (user_id, sender_type, message, message_type, file_data) VALUES ($1,'admin',$2,$3,$4) RETURNING *",
    [req.params.userId, message || null, message_type || 'text', file_data || null]
  );
  const notifMsg = message_type === 'image' ? 'Admin sent you a photo' : (message || '').substring(0, 100);
  await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
    [req.params.userId, 'New Support Reply', notifMsg, 'info']);
  res.json({ message: r.rows[0] });
});

/* ADMIN CHAT (money) */
router.get('/admin-chat', adminAuth, async (req, res) => {
  const convos = await pool.query(`
    SELECT DISTINCT ON (am.user_id) am.*, u.first_name, u.last_name, u.email, u.account_number, u.balance, u.currency_symbol,
    (SELECT COUNT(*) FROM admin_messages WHERE user_id=am.user_id AND sender_type='user' AND is_read=FALSE) as unread
    FROM admin_messages am JOIN users u ON am.user_id=u.id
    ORDER BY am.user_id, am.created_at DESC
  `);
  res.json({ conversations: convos.rows });
});

router.get('/admin-chat/unread/total', adminAuth, async (req, res) => {
  const r = await pool.query("SELECT COUNT(*) FROM admin_messages WHERE sender_type='user' AND is_read=FALSE");
  res.json({ unread: parseInt(r.rows[0].count) });
});

router.get('/admin-chat/:userId', adminAuth, async (req, res) => {
  const since = parseInt(req.query.since) || 0;
  let r;
  if (since) {
    r = await pool.query('SELECT * FROM admin_messages WHERE user_id=$1 AND id>$2 ORDER BY created_at ASC', [req.params.userId, since]);
  } else {
    r = await pool.query('SELECT * FROM admin_messages WHERE user_id=$1 ORDER BY created_at ASC', [req.params.userId]);
  }
  await pool.query("UPDATE admin_messages SET is_read=TRUE WHERE user_id=$1 AND sender_type='user'", [req.params.userId]);
  res.json({ messages: r.rows });
});

router.post('/admin-chat/:userId', adminAuth, async (req, res) => {
  const { message, message_type, file_data } = req.body;
  if (!message && !file_data) return res.status(400).json({ error: 'Message required.' });
  if (file_data && file_data.length > 7000000) return res.status(400).json({ error: 'Image too large. Max 5MB.' });
  const r = await pool.query(
    "INSERT INTO admin_messages (user_id, sender_type, message, message_type, file_data) VALUES ($1,'admin',$2,$3,$4) RETURNING *",
    [req.params.userId, message || null, message_type || 'text', file_data || null]
  );
  const notifMsg = message_type === 'image' ? 'Admin sent you a photo' : (message || '').substring(0, 100);
  await pool.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
    [req.params.userId, 'New Message from Admin', notifMsg, 'info']);
  res.json({ message: r.rows[0] });
});

// moved above

/* TRANSACTIONS */
router.get('/transactions', adminAuth, async (req, res) => {
  const r = await pool.query('SELECT t.*,u.first_name,u.last_name,u.account_number FROM transactions t JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC LIMIT 200');
  res.json({ transactions: r.rows });
});

/* BROADCAST */
router.post('/broadcast', adminAuth, async (req, res) => {
  const { title, message } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'Title and message required.' });
  const users = await pool.query("SELECT id FROM users WHERE is_active=TRUE");
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const u of users.rows) {
      await client.query('INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)',
        [u.id, title, message, 'info']);
    }
    await client.query('INSERT INTO broadcasts (title, message, sent_to) VALUES ($1,$2,$3)', [title, message, users.rows.length]);
    await client.query('COMMIT');
    res.json({ success: true, sent_to: users.rows.length });
  } catch(e) { await client.query('ROLLBACK'); res.status(500).json({ error: 'Failed.' }); }
  finally { client.release(); }
});

/* SAVINGS */
router.get('/savings', adminAuth, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT si.*, sp.name as plan_name, sp.interest_rate, u.first_name, u.last_name FROM savings_investments si JOIN savings_plans sp ON si.plan_id=sp.id JOIN users u ON si.user_id=u.id ORDER BY si.created_at DESC'
    );
    res.json({ investments: r.rows });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

module.exports = router;
