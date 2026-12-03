class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = m => new HttpError(400, m);
const unauthorized = m => new HttpError(401, m);
const forbidden = m => new HttpError(403, m);
const notFound = m => new HttpError(404, m);

const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function parseId(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest("Noto'g'ri ID");
  return n;
}

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, asyncHandler, parseId };
