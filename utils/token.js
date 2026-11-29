const jwt = require('jsonwebtoken');
const config = require('../config');

const signUserToken = (id) =>
  jwt.sign({ sub: String(id), role: 'user' }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.userJwtExpiresIn,
  });

const signAdminToken = (admin) =>
  jwt.sign({ sub: String(admin._id), role: 'admin', email: admin.email }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });

module.exports = { signUserToken, signAdminToken };
