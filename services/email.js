const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;

let lastError = null;
const getLastEmailError = () => lastError;

function emailEnabled() {
  return Boolean(config.brevoApiKey || config.smtp.host);
}

function parseFrom(from) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
  return match ? { name: match[1].trim() || 'Conference Team', email: match[2].trim() } : { name: 'Conference Team', email: from.trim() };
}

async function sendWithBrevo(reg, { subject, text, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': config.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseFrom(config.smtp.from),
      to: [{ email: reg.email, name: reg.fullName }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });
  if (!res.ok) throw new Error(`Brevo said ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

function getTransporter() {
  if (!config.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
    });
  }
  return transporter;
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function accommodationLine(reg) {
  if (reg.accommodationStatus === 'assigned') {
    return `Accommodation: ${reg.hostelName} hostel, section ${reg.section}`;
  }
  if (reg.accommodationStatus === 'waitlist') {
    return 'You asked for accommodation, but the hostel for your group is full for now. You are on the waiting list and we will contact you if a place opens.';
  }
  return '';
}

function buildMessage(reg) {
  const { name, dates, venue } = config.conference;
  const subject = `Registration confirmed - ${name}`;
  const room = accommodationLine(reg);

  const text = [
    `Hello ${reg.fullName},`,
    '',
    `You are registered for ${name}.`,
    '',
    `Your registration number: ${reg.regNo}`,
    dates ? `Date: ${dates}` : '',
    venue ? `Venue: ${venue}` : '',
    room,
    '',
    'Keep this number safe and show it when you arrive.',
    'To log in to your dashboard, use your phone number and the password you created.',
    '',
    'God bless you.',
  ]
    .filter((line, i, arr) => line !== '' || arr[i - 1] !== '')
    .join('\n');

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937">
    <h2 style="margin-bottom:4px">${escapeHtml(name)}</h2>
    <p>Hello ${escapeHtml(reg.fullName)}, your registration is confirmed.</p>
    <div style="background:#f3f4f6;border-radius:10px;padding:18px;text-align:center;margin:18px 0">
      <div style="font-size:12px;letter-spacing:1px;color:#6b7280">YOUR REGISTRATION NUMBER</div>
      <div style="font-size:26px;font-weight:700;letter-spacing:1px;margin-top:6px">${escapeHtml(reg.regNo)}</div>
    </div>
    ${dates ? `<p><strong>Date:</strong> ${escapeHtml(dates)}</p>` : ''}
    ${venue ? `<p><strong>Venue:</strong> ${escapeHtml(venue)}</p>` : ''}
    ${room ? `<p>${escapeHtml(room)}</p>` : ''}
    <p>Keep this number safe and show it when you arrive.</p>
    <p>To log in to your dashboard, use your phone number and the password you created.</p>
    <p>God bless you.</p>
  </div>`;

  return { subject, text, html };
}

async function sendConfirmationEmail(reg) {
  if (!emailEnabled()) {
    lastError = 'Email is not set up on the server';
    return false;
  }

  try {
    const message = buildMessage(reg);
    if (config.brevoApiKey) {
      await sendWithBrevo(reg, message);
    } else {
      await getTransporter().sendMail({ from: config.smtp.from, to: reg.email, ...message });
    }
    lastError = null;
    return true;
  } catch (err) {
    lastError = err.message;
    console.error(`Email to ${reg.email} failed:`, err.message);
    return false;
  }
}

module.exports = { sendConfirmationEmail, emailEnabled, getLastEmailError };