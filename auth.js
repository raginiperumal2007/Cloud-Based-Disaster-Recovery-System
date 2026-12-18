/* ==========================================================
   auth.js  -  Module 1: Authentication (frontend only)
   Users are saved in the browser's localStorage (demo only).
   The login session is saved in sessionStorage.
   NOTE: A real system would check passwords on a backend server.
   ========================================================== */

const USERS_KEY = "dr_users";        // list of all registered users
const SESSION_KEY = "dr_session";    // the currently logged-in user

/* ---------- Helper functions ---------- */
function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || [];
  } catch (error) {
    localStorage.removeItem(USERS_KEY);
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function showMessage(text, type) {
  const box = document.getElementById("message");
  box.textContent = text;
  box.className = "message " + type; // "error" or "success"
}

/* ---------- SIGN UP ---------- */
function handleSignup(event) {
  event.preventDefault();

  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const confirm = document.getElementById("confirmPassword").value;

  if (name === "" || email === "" || password === "") {
    showMessage("Please fill in all fields.", "error");
    return;
  }
  if (password.length < 6) {
    showMessage("Password must be at least 6 characters.", "error");
    return;
  }
  if (password !== confirm) {
    showMessage("Passwords do not match.", "error");
    return;
  }

  const users = getUsers();
  if (users.some(function (u) { return u.email === email; })) {
    showMessage("This email is already registered. Please log in.", "error");
    return;
  }

  users.push({ name: name, email: email, password: password });
  saveUsers(users);

  showMessage("Account created! Redirecting to login...", "success");
  setTimeout(function () { window.location.href = "login.html"; }, 1200);
}

/* ---------- LOGIN ---------- */
function handleLogin(event) {
  event.preventDefault();

  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;

  const user = getUsers().find(function (u) {
    return u.email === email && u.password === password;
  });

  if (!user) {
    showMessage("Invalid email or password.", "error");
    return;
  }

  // Save who is logged in (never store the password in the session)
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ name: user.name, email: user.email }));
  window.location.href = "dashboard.html";
}

/* ---------- LOGOUT ---------- */
function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  window.location.href = "login.html";
}

/* ---------- PROTECTED PAGES ---------- */
// Call this at the top of any page that needs login.
// Returns the logged-in user, or sends the visitor to login.html.
function requireLogin() {
  const session = sessionStorage.getItem(SESSION_KEY);
  if (!session) {
    window.location.replace("login.html");
    return null;
  }
  try {
    return JSON.parse(session);
  } catch (error) {
    sessionStorage.removeItem(SESSION_KEY);
    window.location.replace("login.html");
    return null;
  }
}

// Call this on login/signup pages: if already logged in, skip to dashboard.
function redirectIfLoggedIn() {
  if (sessionStorage.getItem(SESSION_KEY)) {
    window.location.replace("dashboard.html");
  }
}
