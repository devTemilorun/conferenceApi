require('dotenv').config();

const missing = ['MONGODB_URI', 'JWT_SECRET'].filter((key) => !process.env[key]);
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const list = (value) =>
  (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

module.exports = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h', 
  userJwtExpiresIn: process.env.USER_JWT_EXPIRES_IN || '7d', 
  clientOrigins: list(process.env.CLIENT_ORIGIN || 'http://localhost:5173'),
  maxRegistrations: Number(process.env.MAX_REGISTRATIONS) || 7000,
  conference: {
    name: process.env.CONFERENCE_NAME || 'Annual Conference',
    dates: process.env.CONFERENCE_DATES || '',
    venue: process.env.CONFERENCE_VENUE || '',
  },
  brevoApiKey: process.env.BREVO_API_KEY || '', 
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'Conference Team <no-reply@example.com>',
  },
};