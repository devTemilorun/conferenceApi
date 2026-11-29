const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;

function emailEnabled() {
  return Boolean(config.smtp.host);
}

function getTransporter() {
  if (!emailEnabled()) return null;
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
    'Keep this number safe and show it when you arrive to check in.',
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
    <p>Keep this number safe and show it when you arrive to check in.</p>
    <p>To log in to your dashboard, use your phone number and the password you created.</p>
    <p>God bless you.</p>
  </div>`;

  return { subject, text, html };
}

async function sendConfirmationEmail(reg) {
  const t = getTransporter();
  if (!t) return false;

  try {
    const { subject, text, html } = buildMessage(reg);
    await t.sendMail({ from: config.smtp.from, to: reg.email, subject, text, html });
    return true;
  } catch (err) {
    console.error(`Email to ${reg.email} failed:`, err.message);
    return false;
  }
}

module.exports = { sendConfirmationEmail, emailEnabled };
