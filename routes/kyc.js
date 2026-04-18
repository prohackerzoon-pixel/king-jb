const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { sendTelegramAlert } = require('../utils/helpers');

router.post('/submit', auth, async (req, res) => {
  const { full_name, email, phone, title, gender, zipcode, date_of_birth,
    ssn, account_type, employment_type, income_range, address_line, city,
    state, nationality, next_of_kin_name, next_of_kin_address, relationship,
    kin_age, document_type, doc_front, doc_back, doc_photo } = req.body;

  if (!full_name || !document_type)
    return res.status(400).json({ error: 'Required fields missing.' });

  try {
    await pool.query("UPDATE kyc_submissions SET status='superseded' WHERE user_id=$1 AND status='pending'", [req.user.id]);

    await pool.query(
      `INSERT INTO kyc_submissions (user_id, full_name, email, phone, title, gender, zipcode, date_of_birth,
        ssn, account_type, employment_type, income_range, address_line, city, state, nationality,
        next_of_kin_name, next_of_kin_address, relationship, kin_age, document_type, doc_front, doc_back, doc_photo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [req.user.id, full_name, email, phone, title, gender, zipcode, date_of_birth,
       ssn, account_type, employment_type, income_range, address_line, city, state, nationality,
       next_of_kin_name, next_of_kin_address, relationship, kin_age, document_type, doc_front, doc_back, doc_photo]
    );

    await pool.query("UPDATE users SET kyc_status='pending' WHERE id=$1", [req.user.id]);
    await pool.query("INSERT INTO notifications (user_id, title, message, type) VALUES ($1,$2,$3,$4)",
      [req.user.id, 'KYC Submitted', 'Your KYC verification documents have been submitted and are under review. You will be notified once the verification is complete.', 'info']);

    // Telegram alert — KYC submitted
    const u = (await pool.query('SELECT first_name, last_name, account_number, country FROM users WHERE id=$1', [req.user.id])).rows[0];
    sendTelegramAlert(`🪪 *KYC Submission*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n🌍 Country: ${u.country || 'N/A'}\n📋 Document: ${document_type}\n📧 Email: ${email || 'N/A'}`);

    res.json({ success: true, message: 'KYC submitted successfully.' });
  } catch(e) { console.error(e); res.status(500).json({ error: 'KYC submission failed.' }); }
});

router.get('/status', auth, async (req, res) => {
  const r = await pool.query('SELECT kyc_status, kyc_level FROM users WHERE id=$1', [req.user.id]);
  const sub = await pool.query('SELECT * FROM kyc_submissions WHERE user_id=$1 ORDER BY submitted_at DESC LIMIT 1', [req.user.id]);
  res.json({ kyc_status: r.rows[0]?.kyc_status, kyc_level: r.rows[0]?.kyc_level, submission: sub.rows[0] || null });
});

module.exports = router;
