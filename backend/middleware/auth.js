/* ==========================================================
   auth.js - identifies the logged-in user for API calls.

   The project's authentication module (auth.js in the project
   root) is frontend-only: accounts live in localStorage and the
   session in sessionStorage - there is no server-side session
   or token to verify. So the browser sends the logged-in user's
   identity in two headers and the server uses it to scope every
   file to its owner.

   >>> THIS IS DEMO-GRADE. Anyone who can reach the API can send any
   >>> e-mail. When the team adds real backend authentication
   >>> (e.g. JWT), replace ONLY the body of requireUser() below -
   >>> every route already reads req.user.
   ========================================================== */
const { HttpError } = require("../utils/errors");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireUser(req, res, next) {
  const email = String(req.get("x-user-email") || "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return next(new HttpError(401, "UNAUTHENTICATED", "Please log in first."));
  }
  const name = String(req.get("x-user-name") || "").replace(/[^\x20-\x7e]/g, "").slice(0, 100);
  req.user = { email, name };
  next();
}

module.exports = { requireUser };
