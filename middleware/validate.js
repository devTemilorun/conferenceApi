
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    const errors = {};
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (field && !errors[field]) errors[field] = issue.message;
    }
    return res.status(422).json({ message: 'Please check the form and try again.', errors });
  }

  req.body = result.data;
  next();
};

module.exports = validate;
