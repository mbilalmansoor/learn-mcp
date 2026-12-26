// Sign-in and consent screens. Better Auth redirects here during the OAuth
// flow (loginPage and consentPage in src/auth.ts). The pages are static: they
// read the query string in the browser and call Better Auth's own endpoints,
// so no user input is ever written into the HTML on the server.

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 360px; margin: 4rem auto; padding: 0 1rem; color: #111; }
input, button { display: block; width: 100%; box-sizing: border-box; margin: 0.5rem 0; padding: 0.6rem; font-size: 1rem; }
button { cursor: pointer; }
#msg { color: #b00020; min-height: 1.5em; white-space: pre-wrap; word-break: break-word; }
</style>
</head>
<body>
${body}
</body>
</html>`;

const loginBody = `
<h1>Sign in</h1>
<form id="form">
  <input id="name" name="name" placeholder="Name (only for a new account)" autocomplete="name">
  <input id="email" name="email" type="email" placeholder="Email" required autocomplete="email">
  <input id="password" name="password" type="password" placeholder="Password (8+ characters)" required minlength="8" autocomplete="current-password">
  <button type="submit">Sign in</button>
  <button type="button" id="signup">Create account</button>
</form>
<p id="msg" role="alert"></p>
<script>
var query = location.search;
var msg = document.getElementById("msg");

// After signing in, continue the OAuth flow with the same query string.
// Without one (a plain visit), just go to the home page.
function finish() {
  location.href = query ? "/api/auth/oauth2/authorize" + query : "/";
}

async function call(path, body) {
  var res = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  var data = await res.json().catch(function () { return {}; });
  if (!res.ok) throw new Error(data.message || "Request failed with status " + res.status);
  return data;
}

function values() {
  return {
    name: document.getElementById("name").value.trim(),
    email: document.getElementById("email").value.trim(),
    password: document.getElementById("password").value
  };
}

document.getElementById("form").addEventListener("submit", async function (event) {
  event.preventDefault();
  msg.textContent = "";
  var v = values();
  try {
    await call("/api/auth/sign-in/email", { email: v.email, password: v.password });
    finish();
  } catch (err) {
    msg.textContent = err.message;
  }
});

document.getElementById("signup").addEventListener("click", async function () {
  msg.textContent = "";
  var v = values();
  try {
    await call("/api/auth/sign-up/email", {
      name: v.name || v.email,
      email: v.email,
      password: v.password
    });
    finish();
  } catch (err) {
    msg.textContent = err.message;
  }
});
</script>`;

const consentBody = `
<h1>Allow access?</h1>
<p>An app wants to use your notes on your behalf.</p>
<p>App: <strong id="client"></strong></p>
<p>Permissions: <span id="scope"></span></p>
<button id="allow">Allow</button>
<button id="deny">Deny</button>
<p id="msg" role="alert"></p>
<script>
var q = new URLSearchParams(location.search);
document.getElementById("client").textContent = q.get("client_id") || "Unknown app";
document.getElementById("scope").textContent = q.get("scope") || "default";

async function answer(accept) {
  var msg = document.getElementById("msg");
  msg.textContent = "";
  // The server needs the signed authorization query (sig, exp, ...) to trust this answer.
  var body = { accept: accept, oauth_query: location.search.slice(1) };
  var code = q.get("consent_code");
  if (code) body.consent_code = code;
  var res;
  try {
    res = await fetch("/api/auth/oauth2/consent", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (err) {
    msg.textContent = "Network error: " + err.message;
    return;
  }
  // Read the body as text first, so the full server reason can be shown.
  var text = await res.text();
  var data = {};
  try { data = JSON.parse(text); } catch (e) {}
  if (!res.ok) {
    msg.textContent = "Status " + res.status + ": " +
      (data.error_description || data.message || data.error || text || "no details from server") +
      " | query: " + location.search;
    return;
  }
  var next = data.url || data.redirectURI || data.redirect_uri;
  if (next) {
    location.href = next;
  } else {
    msg.textContent = accept ? "Access granted. You can close this tab." : "Access denied. You can close this tab.";
  }
}

document.getElementById("allow").addEventListener("click", function () { answer(true); });
document.getElementById("deny").addEventListener("click", function () { answer(false); });
</script>`;

export const loginPage = () => page("Sign in", loginBody);
export const consentPage = () => page("Allow access", consentBody);
