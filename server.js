
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = '8';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./config');
const connectDB = require('./config/db');
const Settings = require('./models/Settings');
const Registration = require('./models/Registration');
const Hostel = require('./models/Hostel');
const HostelSection = require('./models/HostelSection');
const Admin = require('./models/Admin');
const Complaint = require('./models/Complaint');
const Testimony = require('./models/Testimony');
const { ensureHostels } = require('./services/rooms');

const publicRoutes = require('./routes/public');
const registerRoutes = require('./routes/register');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');

const isProduction = process.env.NODE_ENV === 'production';
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const app = express();

app.set('trust proxy', 1); 
app.use(helmet());
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || config.clientOrigins.includes('*') || config.clientOrigins.includes(origin)) return cb(null, true);
      if (!isProduction && (origin === 'null' || LOCAL_ORIGIN.test(origin))) return cb(null, true);
      console.warn(`CORS blocked origin "${origin}". Add it to CLIENT_ORIGIN in .env.`);
      return cb(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '10kb' }));

app.get('/health', (req, res) => res.json({ ok: true }));



let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectDB();
      await Promise.all(
        [Registration, Hostel, HostelSection, Admin, Complaint, Testimony, Settings].map((model) => model.init())
      );
      await Settings.ensure(config.maxRegistrations);
      await ensureHostels();
    })().catch((err) => {
      readyPromise = null; 
      throw err;
    });
  }
  return readyPromise;
}

app.use('/api', async (req, res, next) => {
  try {
    await ready();
    next();
  } catch (err) {
    next(err);
  }
});

app.use('/api', publicRoutes); 
app.use('/api/register', registerRoutes); 
app.use('/api/auth', authRoutes); 
app.use('/api/user', userRoutes); 
app.use('/api/admin', adminRoutes); 

app.use((req, res) => res.status(404).json({ message: 'Not found' }));

app.use((err, req, res, next) => {
  if (err.message === 'Not allowed by CORS') return res.status(403).json({ message: 'Origin not allowed' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body' });
  console.error(err);
  return res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

if (require.main === module) {
  ready()
    .then(() => {
      app.listen(config.port, () => console.log(`Server running on port ${config.port}`));
    })
    .catch((err) => {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    });
}

module.exports = app; 