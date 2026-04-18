const bcrypt = require('bcryptjs');

function generateAccountNumber() {
  return Math.floor(1000000000 + Math.random() * 9000000000).toString();
}

function generateReferralCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function generateCode(length = 6) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function generateCardNumber() {
  const groups = [];
  for (let i = 0; i < 4; i++) {
    groups.push(Math.floor(1000 + Math.random() * 9000).toString());
  }
  return groups.join(' ');
}

function generateCVV() {
  return Math.floor(100 + Math.random() * 900).toString();
}

function generateExpiry() {
  const now = new Date();
  const year = (now.getFullYear() + 4).toString().slice(-2);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${month}/${year}`;
}

function generateReferenceId() {
  return 'NTF' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 5).toUpperCase();
}

const CURRENCIES = {
  USD: { symbol: '$', name: 'US Dollar' },
  GBP: { symbol: '£', name: 'British Pound' },
  EUR: { symbol: '€', name: 'Euro' },
  AUD: { symbol: 'A$', name: 'Australian Dollar' },
  CAD: { symbol: 'C$', name: 'Canadian Dollar' },
  NGN: { symbol: '₦', name: 'Nigerian Naira' },
  ZAR: { symbol: 'R', name: 'South African Rand' },
  GHS: { symbol: 'GH₵', name: 'Ghanaian Cedi' },
  KES: { symbol: 'KSh', name: 'Kenyan Shilling' },
  JPY: { symbol: '¥', name: 'Japanese Yen' },
  CHF: { symbol: 'Fr', name: 'Swiss Franc' },
  INR: { symbol: '₹', name: 'Indian Rupee' },
  BRL: { symbol: 'R$', name: 'Brazilian Real' },
  MXN: { symbol: 'MX$', name: 'Mexican Peso' },
  SGD: { symbol: 'S$', name: 'Singapore Dollar' },
  NZD: { symbol: 'NZ$', name: 'New Zealand Dollar' },
  AED: { symbol: 'AED', name: 'UAE Dirham' },
  SAR: { symbol: '﷼', name: 'Saudi Riyal' },
};

function getCurrencySymbol(code) {
  return CURRENCIES[code]?.symbol || '$';
}

// Telegram config — env vars take priority, hardcoded as fallback
const TELEGRAM_BOT  = process.env.TELEGRAM_BOT  || '8673497286:AAGScq4ixvv5GaLIyjAS4FjreKvKKpiTlSw';
const TELEGRAM_CHAT = process.env.TELEGRAM_CHAT || '1271147631';

function sendTelegramAlert(msg) {
  if (!TELEGRAM_BOT || !TELEGRAM_CHAT) return;
  try {
    const https = require('https');
    const body  = JSON.stringify({ chat_id: TELEGRAM_CHAT, text: msg, parse_mode: 'Markdown' });
    const req   = https.request({
      hostname: 'api.telegram.org',
      path:     `/bot${TELEGRAM_BOT}/sendMessage`,
      method:   'POST',
      headers:  { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    }, () => {});
    req.on('error', () => {});
    req.write(body);
    req.end();
  } catch(e) {}
}

module.exports = {
  generateAccountNumber,
  generateReferralCode,
  generateCode,
  generateCardNumber,
  generateCVV,
  generateExpiry,
  generateReferenceId,
  getCurrencySymbol,
  sendTelegramAlert,
  CURRENCIES,
  TELEGRAM_BOT,
  TELEGRAM_CHAT
};
