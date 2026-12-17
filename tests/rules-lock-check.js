const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const storage = fs.readFileSync(path.join(root, "storage.rules"), "utf8");
const password = fs.readFileSync(path.join(root, "shared", "js", "services", "firebase-password-service.js"), "utf8");
const auth = fs.readFileSync(path.join(root, "shared", "js", "services", "firebase-auth-service.js"), "utf8");

const failures = [];

function must(label, ok) {
  if (!ok) failures.push(label);
}

must("firestore rules do not allow public profile reads", !/isSignedIn\(\)\s*\|\|\s*true/.test(rules));
must("new profiles cannot store a password marker", rules.includes("!request.resource.data.keys().hasAny(['password_hash', 'password_marker'])"));
must("admins cannot be self-created", /match \/admins\/\{adminId\}[\s\S]*allow create: if isAdmin\(\)/.test(rules));
must("password reset codes are closed", /match \/password_reset_codes\/\{requestId\}[\s\S]*allow read, write: if false/.test(rules));
must("job flows exist", rules.includes("match /job_flows/{flowId}"));
must("storage limits uploads to the owner", storage.includes("request.auth.uid == userId"));
must("password service does not encode a marker", !password.includes("encodePasswordMarker"));
must("password service uses Auth email reset", password.includes("sendPasswordResetEmail"));
must("registration does not encode a password marker", !auth.includes("encodePasswordMarker"));

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("rules-lock-check: ok");
