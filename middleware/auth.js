const jwt = require('jsonwebtoken');
const config = require('../config');

const guard = (role) => (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) return res.status(401).json({ message: 'Authentication required' });

  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (payload.role !== role) return res.status(403).json({ message: 'You are not allowed to do this' });
    req.auth = payload; 
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Session expired. Please log in again.' });
  }
};

module.exports = {
  requireAdmin: guard('admin'),
  requireUser: guard('user'),
};
