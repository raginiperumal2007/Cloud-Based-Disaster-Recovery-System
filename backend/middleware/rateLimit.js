/* Tiny in-memory limiter (free, no extra package): max N requests per minute per user. */
const { HttpError } = require("../utils/errors");

function perUserLimiter(maxPerMinute) {
  const hits = new Map();
  return function (req, res, next) {
    const key = (req.user && req.user.email) || req.ip;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
    if (recent.length >= maxPerMinute) {
      res.set("Retry-After", "30");
      return next(new HttpError(429, "RATE_LIMITED", "Too many uploads. Please wait a moment and try again."));
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
module.exports = { perUserLimiter };
