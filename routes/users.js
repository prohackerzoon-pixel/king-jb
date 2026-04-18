const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');

/* GET /api/users/me */
router.get('/me', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM users WHERE id=$1', [req.user.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'User not found.' });
    const u = r.rows[0];
    res.json({ user: { id: u.id, first_name: u.first_name, middle_name: u.middle_name, last_name: u.last_name, username: u.username, email: u.email, phone: u.phone, country: u.country, currency: u.currency, currency_symbol: u.currency_symbol, account_type: u.account_type, account_number: u.account_number, balance: u.balance, kyc_status: u.kyc_status, kyc_level: u.kyc_level, has_pin: !!u.transaction_pin, profile_photo: u.profile_photo, referral_code: u.referral_code, date_of_birth: u.date_of_birth, address: u.address, created_at: u.created_at } });
  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch user.' });
  }
});

/* GET /api/users/dashboard */
router.get('/dashboard', auth, async (req, res) => {
  try {
    const u = (await pool.query('SELECT * FROM users WHERE id=$1', [req.user.id])).rows[0];
    if (!u) return res.status(404).json({ error: 'User not found.' });

    const txns = await pool.query('SELECT * FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10', [req.user.id]);
    const loans = await pool.query("SELECT * FROM loans WHERE user_id=$1 AND status='active' LIMIT 3", [req.user.id]);
    const unread = await pool.query("SELECT COUNT(*) FROM notifications WHERE user_id=$1 AND is_read=FALSE", [req.user.id]);
    const adminUnread = await pool.query("SELECT COUNT(*) FROM admin_messages WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE", [req.user.id]);
    const supportUnread = await pool.query("SELECT COUNT(*) FROM support_messages WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE", [req.user.id]);

    res.json({
      user: { id: u.id, first_name: u.first_name, last_name: u.last_name, username: u.username, email: u.email, account_number: u.account_number, currency: u.currency, currency_symbol: u.currency_symbol, balance: u.balance, kyc_status: u.kyc_status, kyc_level: u.kyc_level, has_pin: !!u.transaction_pin, profile_photo: u.profile_photo, referral_code: u.referral_code, account_type: u.account_type, is_active: u.is_active },
      recent_transactions: txns.rows,
      active_loans: loans.rows,
      unread_notifications: parseInt(unread.rows[0].count),
      unread_admin_chat: parseInt(adminUnread.rows[0].count),
      unread_support_chat: parseInt(supportUnread.rows[0].count)
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Dashboard failed.' });
  }
});

/* PUT /api/users/profile-photo */
router.put('/profile-photo', auth, async (req, res) => {
  const { photo } = req.body;
  if (!photo) return res.status(400).json({ error: 'Photo required.' });
  await pool.query('UPDATE users SET profile_photo=$1 WHERE id=$2', [photo, req.user.id]);
  res.json({ success: true });
});

/* PUT /api/users/change-password */
router.put('/change-password', auth, async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password) return res.status(400).json({ error: 'Both passwords required.' });
  if (new_password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  try {
    const u = (await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id])).rows[0];
    const valid = await bcrypt.compare(current_password, u.password_hash);
    if (!valid) return res.status(400).json({ error: 'Current password is incorrect.' });
    const hash = await bcrypt.hash(new_password, 12);
    await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [hash, req.user.id]);
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: 'Failed.' }); }
});

/* POST /api/users/set-pin */
router.post('/set-pin', auth, async (req, res) => {
  const { pin } = req.body;
  if (!pin || pin.length !== 4) return res.status(400).json({ error: '4-digit PIN required.' });
  const hash = await bcrypt.hash(pin, 12);
  await pool.query('UPDATE users SET transaction_pin=$1 WHERE id=$2', [hash, req.user.id]);
  res.json({ success: true });
});

/* GET /api/users/pin-status */
router.get('/pin-status', auth, async (req, res) => {
  const r = await pool.query('SELECT transaction_pin FROM users WHERE id=$1', [req.user.id]);
  res.json({ has_pin: !!r.rows[0]?.transaction_pin });
});

/* GET /api/users/lookup/:accountNumber */
router.get('/lookup/:accountNumber', auth, async (req, res) => {
  const r = await pool.query('SELECT first_name, last_name, account_number, currency FROM users WHERE account_number=$1', [req.params.accountNumber]);
  if (!r.rows.length) return res.status(404).json({ error: 'Account not found.' });
  const u = r.rows[0];
  res.json({ name: `${u.first_name} ${u.last_name}`, account_number: u.account_number, currency: u.currency });
});

module.exports = router;
