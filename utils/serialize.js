function publicUser(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.passwordHash;
  delete obj.emailAttempts;
  delete obj.__v;
  return obj;
}

module.exports = { publicUser };
