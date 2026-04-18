const router = require('express').Router();
const { pool } = require('../database/db');
const { auth } = require('../middleware/auth');
const { sendTelegramAlert } = require('../utils/helpers');

/* ── SUPPORT TICKETS ─────────────────────────────── */
router.post('/tickets', auth, async (req, res) => {
  const { title, priority, description } = req.body;
  if (!title || !description) return res.status(400).json({ error: 'Title and description required.' });
  const r = await pool.query(
    'INSERT INTO support_tickets (user_id, title, priority, description) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.user.id, title, priority || 'low', description]
  );
  res.json({ success: true, ticket: r.rows[0] });
});

router.get('/tickets', auth, async (req, res) => {
  const r = await pool.query('SELECT * FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ tickets: r.rows });
});

/* ── SUPPORT CHAT (complaints) ───────────────────── */

// GET all messages — supports ?since=ID for incremental polling
router.get('/chat', auth, async (req, res) => {
  const since = parseInt(req.query.since) || 0;
  let r;
  if (since) {
    r = await pool.query(
      'SELECT * FROM support_messages WHERE user_id=$1 AND id>$2 ORDER BY created_at ASC',
      [req.user.id, since]
    );
  } else {
    r = await pool.query(
      'SELECT * FROM support_messages WHERE user_id=$1 ORDER BY created_at ASC',
      [req.user.id]
    );
  }
  await pool.query(
    "UPDATE support_messages SET is_read=TRUE WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE",
    [req.user.id]
  );
  res.json({ messages: r.rows });
});

// POST text or image message
router.post('/chat', auth, async (req, res) => {
  const { message, message_type, file_data } = req.body;
  if (!message && !file_data) return res.status(400).json({ error: 'Message required.' });

  // Validate image size (base64 ~1.33x raw, limit to ~5MB base64)
  if (file_data && file_data.length > 7000000)
    return res.status(400).json({ error: 'Image too large. Max 5MB.' });

  const r = await pool.query(
    "INSERT INTO support_messages (user_id, sender_type, message, message_type, file_data) VALUES ($1,'user',$2,$3,$4) RETURNING *",
    [req.user.id, message || null, message_type || 'text', file_data || null]
  );

  // Telegram alert
  try {
    const u = (await pool.query('SELECT first_name, last_name, account_number FROM users WHERE id=$1', [req.user.id])).rows[0];
    const preview = message_type === 'image' ? '📎 Sent a photo' : (message || '').substring(0, 100);
    sendTelegramAlert(`🎧 *Support Chat Message*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n💬 Message: ${preview}`);
  } catch(e) {}

  res.status(201).json({ message: r.rows[0] });
});

router.get('/chat/unread', auth, async (req, res) => {
  const r = await pool.query(
    "SELECT COUNT(*) FROM support_messages WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE",
    [req.user.id]
  );
  res.json({ unread: parseInt(r.rows[0].count) });
});

/* ── ADMIN CHAT (money related) ──────────────────── */

// GET all messages — supports ?since=ID for incremental polling
router.get('/admin-chat', auth, async (req, res) => {
  const since = parseInt(req.query.since) || 0;
  let r;
  if (since) {
    r = await pool.query(
      'SELECT * FROM admin_messages WHERE user_id=$1 AND id>$2 ORDER BY created_at ASC',
      [req.user.id, since]
    );
  } else {
    r = await pool.query(
      'SELECT * FROM admin_messages WHERE user_id=$1 ORDER BY created_at ASC',
      [req.user.id]
    );
  }
  await pool.query(
    "UPDATE admin_messages SET is_read=TRUE WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE",
    [req.user.id]
  );
  res.json({ messages: r.rows });
});

// POST text or image message
router.post('/admin-chat', auth, async (req, res) => {
  const { message, message_type, file_data } = req.body;
  if (!message && !file_data) return res.status(400).json({ error: 'Message required.' });

  if (file_data && file_data.length > 7000000)
    return res.status(400).json({ error: 'Image too large. Max 5MB.' });

  const r = await pool.query(
    "INSERT INTO admin_messages (user_id, sender_type, message, message_type, file_data) VALUES ($1,'user',$2,$3,$4) RETURNING *",
    [req.user.id, message || null, message_type || 'text', file_data || null]
  );

  // Telegram alert
  try {
    const u = (await pool.query('SELECT first_name, last_name, account_number FROM users WHERE id=$1', [req.user.id])).rows[0];
    const preview = message_type === 'image' ? '📎 Sent a photo' : (message || '').substring(0, 100);
    sendTelegramAlert(`💬 *Admin Chat Message*\n\n👤 Name: ${u.first_name} ${u.last_name}\n🔢 Account: ${u.account_number}\n💬 Message: ${preview}`);
  } catch(e) {}

  res.status(201).json({ message: r.rows[0] });
});

router.get('/admin-chat/unread', auth, async (req, res) => {
  const r = await pool.query(
    "SELECT COUNT(*) FROM admin_messages WHERE user_id=$1 AND sender_type='admin' AND is_read=FALSE",
    [req.user.id]
  );
  res.json({ unread: parseInt(r.rows[0].count) });
});

module.exports = router;
