const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../database/db');
const { sign } = require('../middleware/auth');
const { generateAccountNumber, generateReferralCode, getCurrencySymbol, sendTelegramAlert } = require('../utils/helpers');

/* POST /api/auth/signup */
router.post('/signup', async (req, res) => {
  const { first_name, middle_name, last_name, username, email, phone, country,
    currency, account_type, password, confirm_password, transaction_pin,
    date_of_birth, referral_code } = req.body;

  if (!first_name || !last_name || !username || !email || !password)
    return res.status(400).json({ error: 'Required fields missing.' });
  if (password !== confirm_password)
    return res.status(400).json({ error: 'Passwords do not match.' });
  if (password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  const cur = currency || 'USD';
  const symbol = getCurrencySymbol(cur);

  try {
    const exists = await pool.query('SELECT id FROM users WHERE email=$1 OR username=$2', [email.toLowerCase(), username.toLowerCase()]);
    if (exists.rows.length) return res.status(400).json({ error: 'Email or username already taken.' });

    const passwordHash = await bcrypt.hash(password, 12);
    let pinHash = null;
    if (transaction_pin && transaction_pin.length === 4) {
      pinHash = await bcrypt.hash(transaction_pin, 12);
    }

    const accNum = generateAccountNumber();
    const refCode = generateReferralCode();

    // Handle referral bonus
    let referredBy = null;
    if (referral_code) {
      const referrer = await pool.query('SELECT id FROM users WHERE referral_code=$1', [referral_code.toUpperCase()]);
      if (referrer.rows.length) {
        referredBy = referral_code.toUpperCase();
        await pool.query('UPDATE users SET balance = balance + 10 WHERE referral_code=$1', [referral_code.toUpperCase()]);
      }
    }

    const result = await pool.query(
      `INSERT INTO users (first_name, middle_name, last_name, username, email, phone, country,
        currency, currency_symbol, account_type, password_hash, transaction_pin,
        account_number, referral_code, referred_by, date_of_birth)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [first_name, middle_name || null, last_name, username.toLowerCase(), email.toLowerCase(),
       phone || null, country || null, cur, symbol, account_type || 'Checking Account',
       passwordHash, pinHash, accNum, refCode, referredBy, date_of_birth || null]
    );

    const user = result.rows[0];

    // Referral bonus for new user
    if (referredBy) {
      await pool.query('UPDATE users SET balance = balance + 5 WHERE id=$1', [user.id]);
      user.balance = parseFloat(user.balance) + 5;
    }

    // Welcome notification
    await pool.query(
      `INSERT INTO notifications (user_id, title, message, type) VALUES ($1, $2, $3, $4)`,
      [user.id, 'Welcome to NovaTrust Finance!', `Hello ${first_name}, your account has been created successfully. Your account number is ${accNum}. Complete KYC verification to unlock all features.`, 'success']
    );

    // Telegram alert — new registration
    sendTelegramAlert(
      `🆕 *New User Registration*\n\n👤 Name: ${first_name} ${last_name}\n📧 Email: ${email}\n📱 Phone: ${phone || 'N/A'}\n🌍 Country: ${country || 'N/A'}\n🔢 Account: ${accNum}\n💱 Currency: ${cur}`
    );

    const token = sign({ id: user.id, username: user.username, email: user.email });
    res.status(201).json({ token, user: { id: user.id, first_name, last_name, username: user.username, email: user.email, account_number: accNum, currency: cur, currency_symbol: symbol, balance: user.balance, kyc_status: 'unverified', kyc_level: 0 } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Registration failed. Try again.' });
  }
});

/* POST /api/auth/login */
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required.' });

  try {
    const r = await pool.query('SELECT * FROM users WHERE username=$1 OR email=$1', [username.toLowerCase()]);
    if (!r.rows.length) return res.status(400).json({ error: 'Invalid credentials.' });
    const user = r.rows[0];
    if (!user.is_active) return res.status(403).json({ error: 'Account is suspended. Contact support.' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(400).json({ error: 'Invalid credentials.' });

    const token = sign({ id: user.id, username: user.username, email: user.email });
    res.json({ token, user: { id: user.id, first_name: user.first_name, last_name: user.last_name, username: user.username, email: user.email, account_number: user.account_number, currency: user.currency, currency_symbol: user.currency_symbol, balance: user.balance, kyc_status: user.kyc_status, kyc_level: user.kyc_level, has_pin: !!user.transaction_pin, profile_photo: user.profile_photo } });
  } catch (e) {
    res.status(500).json({ error: 'Login failed.' });
  }
});

/* POST /api/auth/verify-pin */
router.post('/verify-pin', async (req, res) => {
  const { user_id, pin } = req.body;
  if (!user_id || !pin) return res.status(400).json({ error: 'User ID and PIN required.' });

  try {
    const r = await pool.query('SELECT transaction_pin FROM users WHERE id=$1', [user_id]);
    if (!r.rows.length) return res.status(404).json({ error: 'User not found.' });
    const user = r.rows[0];
    if (!user.transaction_pin) return res.json({ success: true, message: 'No PIN set.' });
    const valid = await bcrypt.compare(pin, user.transaction_pin);
    if (!valid) return res.status(400).json({ error: 'Incorrect PIN.' });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'PIN verification failed.' });
  }
});

module.exports = router;
