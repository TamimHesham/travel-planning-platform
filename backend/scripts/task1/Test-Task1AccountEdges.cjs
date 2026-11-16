const path = require("node:path");
const { createRequire } = require("node:module");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const dns = require("node:dns");

const localRequire = createRequire(path.join(process.cwd(), "package.json"));
const mongoose = localRequire("mongoose");
const tag = randomUUID().replaceAll("-", "");
const email = `task1-edges-${tag}@example.test`;
const password = `Valid9!${tag}`;
const base = "http://localhost:3000/api";
let connection, id, cookies = "";

async function api(method, route, body, expected = 200) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookies ? { Cookie: cookies } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });

  assert.equal(
    response.status, expected,
    `${method} ${route}: expected ${expected}, received ${response.status}`
  );

  if (route === "/auth/login" && response.ok) {
    cookies = response.headers.getSetCookie()
      .map(value => value.split(";")[0]).join("; ");
  }

  console.log(`PASS ${method} ${route} (HTTP ${response.status})`);
  return response.json();
}

async function login() {
  return api("POST", "/auth/login", { email, password });
}

async function main() {
  process.loadEnvFile(path.join(process.cwd(), ".env"));
  dns.setServers(["8.8.8.8"]);

  connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 15000
  }).asPromise();

  const registered = await api("POST", "/auth/register", {
    firstName: "Task1",
    lastName: "Edge test",
    email,
    password,
    acceptTerms: true
  }, 201);

  id = new mongoose.Types.ObjectId(registered.user.id);
  const users = connection.collection("users");
  const filter = { _id: id, email };

  assert.ok(
    await users.findOne(filter),
    "The .env database does not match the running server."
  );
  console.log(`Disposable account: ${id}`);

  // A successful login must reset earlier failures.
  for (let attempt = 0; attempt < 2; attempt++) {
    await api("POST", "/auth/login", {
      email, password: "IncorrectPassword9!"
    }, 401);
  }
  await login();
  assert.equal((await users.findOne(filter)).failedLoginAttempts, 0);
  console.log("PASS successful login resets failed-attempt counter");

  // Five failures must create a 15-minute lockout.
  for (let attempt = 0; attempt < 5; attempt++) {
    await api("POST", "/auth/login", {
      email, password: "IncorrectPassword9!"
    }, 401);
  }

  const locked = await users.findOne(filter);
  const remaining = new Date(locked.lockedUntil).getTime() - Date.now();
  assert.ok(remaining > 14 * 60000 && remaining <= 15 * 60000);
  await api("POST", "/auth/login", { email, password }, 401);
  console.log("PASS five failures create a 15-minute lockout, including rejection of the correct password");

  // Simulate expiry only on this disposable account.
  await users.updateOne(filter, {
    $set: { lockedUntil: new Date(Date.now() - 1000) }
  });
  await login();
  const unlocked = await users.findOne(filter);
  assert.equal(unlocked.failedLoginAttempts, 0);
  assert.ok(!unlocked.lockedUntil);
  console.log("PASS login succeeds after lockout expiry and resets the counter");

  // Check both sides of the inactivity cutoff.
  await users.updateOne(filter, {
    $set: { lastActivityAt: new Date(Date.now() - 29 * 60000) }
  });
  await api("GET", "/auth/me");
  console.log("PASS session remains valid after 29 minutes of inactivity");

  await users.updateOne(filter, {
    $set: { lastActivityAt: new Date(Date.now() - 31 * 60000) }
  });
  await api("GET", "/auth/me", undefined, 401);
  console.log("PASS session expires after 31 minutes of inactivity");
  await login();

  // Check valid profile edits and persistence.
  const country = await connection.collection("countries").findOne({
    currency: { $type: "string" }
  });
  assert.ok(country, "Supported currency reference data is missing.");

  await api("PATCH", "/users/me", {
    firstName: "Updated",
    lastName: "Traveler",
    phoneNumber: "+201000000000",
    preferredCurrency: country.currency
  });

  const updated = await users.findOne(filter);
  assert.equal(updated.firstName, "Updated");
  assert.equal(updated.lastName, "Traveler");
  assert.equal(updated.phoneNumber, "+201000000000");
  assert.equal(updated.preferredCurrency, country.currency);
  console.log("PASS profile changes persist correctly");

  await api("PATCH", "/users/me", { phoneNumber: "invalid" }, 400);
  await api("PATCH", "/users/me", { preferredCurrency: "ZZZ" }, 400);
  await api("PATCH", "/users/me", { role: "admin" }, 400);

  const unchanged = await users.findOne(filter);
  assert.equal(unchanged.role, "traveler");
  assert.equal(unchanged.phoneNumber, "+201000000000");
  assert.equal(unchanged.preferredCurrency, country.currency);
  console.log("PASS invalid profile changes and role escalation are rejected");

  await api("DELETE", "/users/me", { confirmed: true });
  console.log("ALL TASK 1 ACCOUNT-EDGE CHECKS PASSED");
}

(async () => {
  try {
    await main();
  } catch (error) {
    console.error("FAILED:", String(error.message).replace(
      /mongodb(?:\+srv)?:\/\/[^\s]+/g, "[redacted connection URI]"
    ));
    process.exitCode = 1;
  } finally {
    if (connection) {
      try {
        if (id) {
          await connection.collection("users").updateOne(
            { _id: id, email },
            {
              $set: { status: "deleted" },
              $inc: { tokenVersion: 1 },
              $unset: {
                refreshTokenHash: "",
                refreshTokenExpiresAt: "",
                lastActivityAt: ""
              }
            }
          );
          console.log("Cleanup finished: disposable account deactivated.");
        }
      } catch {
        console.error(`Cleanup failed. Disposable account ID: ${id}`);
        process.exitCode = 1;
      } finally {
        await connection.close();
      }
    }
  }
})();
