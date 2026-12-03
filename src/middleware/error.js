const { HttpError } = require('../lib/errors');

const notFoundHandler = (req, res) => res.status(404).json({ error: 'Topilmadi' });

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: "Noto'g'ri JSON" });
  console.error(err);
  res.status(500).json({ error: 'Server xatosi' });
}

module.exports = { notFoundHandler, errorHandler };
