const express = require('express');
const rateLimit = require('express-rate-limit');
const Registration = require('../models/Registration');
const validate = require('../middleware/validate');
const { loginSchema } = require('../validators/user');
const { verifyPassword, getDummyHash } = require('../utils/password');
const { signUserToken } = require('../utils/token');
const { publicUser } = require('../utils/serialize');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  skipSuccessfulRequests: true, 
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please wait a few minutes and try again.' },
});

router.post('/login', loginLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { phone, password } = req.body;

    const user = await Registration.findOne({ phone }).select('+passwordHash');
    const ok = await verifyPassword(password, user ? user.passwordHash : await getDummyHash());

    if (!user || !ok) return res.status(401).json({ message: 'Incorrect phone number or password' });

    return res.json({ token: signUserToken(user._id), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;