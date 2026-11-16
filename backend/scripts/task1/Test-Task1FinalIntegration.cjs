const path = require("node:path");
const { createRequire } = require("node:module");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const dns = require("node:dns");

const localRequire = createRequire(path.join(process.cwd(), "package.json"));
localRequire("reflect-metadata");
const mongoose = localRequire("mongoose");
const { FlightBookingSchema } = localRequire("./dist/flight-bookings/schemas/flight-booking.schema.js");
const { HotelBookingSchema } = localRequire("./dist/hotel-bookings/schemas/hotel-booking.schema.js");
const { AvailabilitySchema } = localRequire("./dist/hotels/schemas/availability.schema.js");
const OID = mongoose.Types.ObjectId;

const base = "http://localhost:3000/api";
const tag = randomUUID().replaceAll("-", "");
const password = `Temporary9!${tag}`;
const changedPassword = `Changed9!${tag}`;
const accounts = [];
const providers = [];
const fixtures = [];
let connection, spec, traveler, adminCookie, flightId, hotelId, roomId;
let departure, arrival, stayStart, stayEnd;

async function api(method, route, body, cookie = "", expected = 200) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  assert.equal(response.status, expected,
    `${method} ${route}: expected ${expected}, got ${response.status}. ${JSON.stringify(data.message || "")}`);
  console.log(`PASS ${method} ${route} (HTTP ${response.status})`);
  return {
    data,
    cookie: response.headers.getSetCookie()
      .map(value => value.split(";")[0]).join("; ")
  };
}

function idOf(value) {
  const id = value._id || value.id || value.flight?._id || value.hotel?._id || value.room?._id;
  assert.ok(id && OID.isValid(String(id)), "Creation response has no valid ID.");
  return String(id);
}

async function login(email, pw) {
  return api("POST", "/auth/login", { email, password: pw });
}

async function registerTraveler() {
  const email = `task1-final-traveler-${tag}@example.test`;
  const result = await api("POST", "/auth/register", {
    firstName: "Task1", lastName: "Final test",
    email, password, acceptTerms: true
  }, "", 201);
  const user = { id: new OID(result.data.user.id), email, role: "traveler" };
  accounts.push(user);
  assert.ok(await connection.collection("users").findOne({
    _id: user.id, email
  }), "The .env database does not match the server.");
  user.cookie = (await login(email, password)).cookie;
  return user;
}

async function moderator(type, providerId) {
  const email = `task1-final-${type}-${tag}@example.test`;
  const result = await api("POST", "/admin/moderators", {
    firstName: "Task1", lastName: "Final moderator", email,
    role: `${type}_moderator`,
    assignedProviderId: providerId,
    temporaryPassword: password
  }, adminCookie, 201);
  const user = {
    id: new OID(result.data.moderator.id), email,
    role: `${type}_moderator`
  };
  accounts.push(user);
  let session = await login(email, password);
  await api("PATCH", "/users/change-password", {
    currentPassword: password, newPassword: changedPassword
  }, session.cookie);
  user.cookie = (await login(email, changedPassword)).cookie;
  return user;
}

function localTime(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function query(values) {
  return new URLSearchParams(
    Object.entries(values).map(([key, value]) => [key, String(value)])
  ).toString();
}

async function bookingFixture(type, index, airlineId) {
  const status = index < 4 ? "confirmed" : "cancelled";
  const common = {
    userId: traveler.id,
    totalPrice: 100 + index,
    currency: "EGP",
    bookingReference: `TASK1-${tag}-${type}-${index}`,
    status,
    holdExpiresAt: null
  };

  let model, value;
  if (type === "flight") {
    model = connection.model("FlightBooking");
    value = {
      ...common, flightId: new OID(flightId), cabinClass: "economy",
      finalArrivalAtUtc: arrival,
      segments: [{
        flightId: new OID(flightId), airlineId: new OID(airlineId),
        flightNumber: `T1${tag.slice(0, 8)}`,
        cabinCategory: "economy",
        departureAtUtc: departure, arrivalAtUtc: arrival,
        pricePerSeat: 100 + index, currency: "EGP",
        baggageSnapshot: {}
      }],
      passengers: [{
        firstName: "Task1", lastName: "Fixture",
        nationality: "EG", passportNumber: `TEST${index}ONLY`,
        dateOfBirth: new Date("2000-01-01"),
        passengerType: "adult"
      }]
    };
  } else {
    model = connection.model("HotelBooking");
    value = {
      ...common, hotelId: new OID(hotelId),
      hotelName: `Task1 final hotel ${tag}`,
      roomIds: [new OID(roomId)],
      roomAllocations: [{
        roomId: new OID(roomId), adults: 1, childAges: []
      }],
      checkIn: stayStart, checkOut: stayEnd,
      guests: 1, nights: 2,
      priceSnapshots: [{
        roomId: new OID(roomId), roomName: "Task1 fixture",
        pricePerNight: (100 + index) / 2,
        nights: 2, subtotal: 100 + index
      }]
    };
  }

  const document = new model(value);
  await document.validate();
  fixtures.push({
    id: String(document._id), type, status,
    reference: common.bookingReference,
    amount: common.totalPrice,
    collection: model.collection.name
  });
  await connection.collection(model.collection.name)
    .insertOne(document.toObject());
}

async function readPages(route, filters, cookie) {
  const rows = [];
  let total;
  for (let page = 1; ; page++) {
    const result = await api("GET",
      `${route}?${query({ ...filters, page })}`, undefined, cookie);
    const data = result.data;
    assert.ok(Array.isArray(data.items), "Booking response lacks items.");
    assert.equal(data.pageSize, 10);
    assert.ok(data.items.length <= 10);
    assert.ok(data.total <= 2000, "Unexpectedly large test result.");
    if (page === 1) total = data.total;
    else assert.equal(data.total, total, "Result total changed during pagination.");
    rows.push(...data.items);
    if (page >= data.totalPages || data.total === 0) break;
  }
  assert.equal(rows.length, total);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  return rows;
}

async function main() {
  process.loadEnvFile(path.join(process.cwd(), ".env"));
  dns.setServers(["8.8.8.8"]);
  connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000
  }).asPromise();

  connection.model("FlightBooking", FlightBookingSchema);
  connection.model("HotelBooking", HotelBookingSchema);
  connection.model("Availability", AvailabilitySchema);

  const admin = await login(
    process.env.TASK1_TEST_ADMIN_EMAIL,
    process.env.TASK1_TEST_ADMIN_PASSWORD
  );
  assert.equal(admin.data.user.role, "admin");
  adminCookie = admin.cookie;
  traveler = await registerTraveler();
  spec = (await api("GET", "/docs-json")).data;

  const airports = await connection.collection("airports").find({
    iataCode: /^[A-Z]{3}$/,
    timeZone: { $type: "string" }
  }).limit(2).toArray();
  assert.equal(airports.length, 2, "Two seeded airports with IANA time zones are required.");
  const [fromAirport, toAirport] = airports;

  const airlineResult = await api("POST", "/airlines", {
    name: `Task1 final airline ${tag}`,
    code: `T${tag.slice(0, 8)}`.toUpperCase()
  }, adminCookie, 201);
  const airlineId = idOf(airlineResult.data);
  providers.push({ collection: "airlines", id: new OID(airlineId) });
  const airlineModerator = await moderator("airline", airlineId);

  const future = new Date();
  future.setUTCDate(future.getUTCDate() + 250);
  future.setUTCHours(12, 0, 0, 0);
  departure = future;
  arrival = new Date(departure.getTime() + 3 * 3600000);
  const departureLocal = localTime(departure, fromAirport.timeZone);
  const arrivalLocal = localTime(arrival, toAirport.timeZone);

  const flightResult = await api("POST", "/flights", {
    flightNumber: `T1${tag.slice(0, 8)}`,
    departureAirportCode: fromAirport.iataCode,
    arrivalAirportCode: toAirport.iataCode,
    departureLocalDateTime: departureLocal,
    arrivalLocalDateTime: arrivalLocal
  }, airlineModerator.cookie, 201);
  flightId = idOf(flightResult.data);

  await api("POST", `/flights/${flightId}/cabins`, {
    category: "economy", totalSeats: 20,
    price: 100, currency: "EGP",
    freeBaggageAllowanceKg: 0,
    extraBaggagePrice: 0,
    maxExtraBagsPerPassenger: 0
  }, airlineModerator.cookie, 201);

  const hotelResult = await api("POST", "/hotels", {
    name: `Task1 final hotel ${tag}`,
    description: "Disposable Task 1 integration hotel.",
    address: "Test address", city: "Cairo",
    country: "Egypt", starRating: 3,
    policy: {
      checkInTime: "15:00", checkOutTime: "11:00",
      cancellationTiers: [], houseRules: []
    }
  }, adminCookie, 201);
  hotelId = idOf(hotelResult.data);
  providers.push({ collection: "hotels", id: new OID(hotelId) });
  const hotelModerator = await moderator("hotel", hotelId);

  const roomResult = await api("POST", `/hotels/${hotelId}/rooms`, {
    roomNumber: `T1-${tag.slice(0, 8)}`,
    roomType: "single", description: "Disposable test room",
    bedCount: 1, capacity: 1,
    pricePerNight: 50, currency: "EGP"
  }, hotelModerator.cookie, 201);
  roomId = idOf(roomResult.data);

  stayStart = new Date(departure);
  stayStart.setUTCHours(0, 0, 0, 0);
  stayEnd = new Date(stayStart.getTime() + 2 * 86400000);
  const checkIn = stayStart.toISOString().slice(0, 10);
  const checkOut = stayEnd.toISOString().slice(0, 10);

  // Locate the actual availability operation from Swagger.
  let availabilityOperation;
  for (const [route, operations] of Object.entries(spec.paths)) {
    if (!route.includes("/hotels/") || !route.includes("/rooms/")) continue;
    for (const method of ["post", "put", "patch"]) {
      if (JSON.stringify(operations[method]?.requestBody || {})
          .includes("#/components/schemas/SetBookablePeriodsDto")) {
        availabilityOperation = { route, method };
      }
    }
  }
  assert.ok(availabilityOperation, "Could not identify the room bookable-periods route.");
  const availabilityRoute = availabilityOperation.route
    .replace(/^\/api/, "")
    .replace(/\{([^}]+)\}/g, (_, name) =>
      /hotel/i.test(name) ? hotelId : roomId);
  await api(availabilityOperation.method.toUpperCase(), availabilityRoute, {
    periods: [{
      startDate: checkIn,
      endDate: new Date(stayEnd.getTime() + 86400000)
        .toISOString().slice(0, 10)
    }]
  }, hotelModerator.cookie, 201);

  for (const type of ["flight", "hotel"]) {
    for (let index = 0; index < 6; index++) {
      await bookingFixture(type, index, airlineId);
    }
  }

  const from = new Date(stayStart.getTime() - 2 * 86400000)
    .toISOString().slice(0, 10);
  const to = new Date(stayEnd.getTime() + 2 * 86400000)
    .toISOString().slice(0, 10);
  const rows = await readPages("/admin/bookings", { from, to }, adminCookie);

  for (const fixture of fixtures) {
    const row = rows.find(item => item.id === fixture.id);
    assert.ok(row, `Booking missing from admin overview: ${fixture.id}`);
    assert.equal(row.reference, fixture.reference);
    assert.equal(row.type, fixture.type);
    assert.equal(row.user.id, String(traveler.id));
    assert.equal(row.provider.id, fixture.type === "flight" ? airlineId : hotelId);
    assert.equal(row.amount.value, fixture.amount);
    assert.equal(row.amount.currency, "EGP");
    assert.equal(row.status, fixture.status === "confirmed" ? "Confirmed" : "Cancelled");
  }
  console.log("PASS populated combined booking overview, values and pagination");

  for (const type of ["flight", "hotel"]) {
    const filtered = await readPages("/admin/bookings", {
      from, to, type, status: "Confirmed"
    }, adminCookie);
    assert.ok(filtered.every(row =>
      row.type === type && row.status === "Confirmed"));
    for (const fixture of fixtures.filter(row =>
      row.type === type && row.status === "confirmed")) {
      assert.ok(filtered.some(row => row.id === fixture.id));
    }
  }
  await api("GET",
    `/admin/bookings?${query({ from: to, to: from })}`,
    undefined, adminCookie, 400);
  console.log("PASS populated type/status/date filters and reversed-date rejection");

  const flightRows = await readPages(
    `/flights/${flightId}/bookings`, {}, airlineModerator.cookie);
  const hotelRows = await readPages(
    `/hotels/${hotelId}/reservations`, {}, hotelModerator.cookie);
  assert.equal(flightRows.length, 6);
  assert.equal(hotelRows.length, 6);
  console.log("PASS populated provider-scoped booking inspection");

  const searchPath = Object.keys(spec.paths)
    .find(route => route.endsWith("/flights/search"));
  assert.ok(searchPath, "Flight search route missing.");
  const parameters = spec.paths[searchPath].get.parameters || [];
  const known = {
    departureAirportCode: fromAirport.iataCode,
    arrivalAirportCode: toAirport.iataCode,
    departureDate: departureLocal.slice(0, 10),
    adults: 1, children: 0, infants: 0,
    cabin: "economy", cabinClass: "economy"
  };
  const flightQuery = {};
  for (const parameter of parameters.filter(p => p.in === "query")) {
    const name = parameter.name;
    if (Object.hasOwn(known, name)) flightQuery[name] = known[name];
    else if (/^(tripType|type)$/.test(name) && parameter.schema?.enum) {
      flightQuery[name] = parameter.schema.enum.find(v => /one/i.test(v))
        || parameter.schema.enum[0];
    } else if (parameter.required) {
      if (parameter.schema?.default !== undefined) {
        flightQuery[name] = parameter.schema.default;
      } else {
        throw new Error(`Unsupported required flight-search parameter: ${name}`);
      }
    }
  }
  if (!parameters.length) Object.assign(flightQuery, {
    departureAirportCode: known.departureAirportCode,
    arrivalAirportCode: known.arrivalAirportCode,
    departureDate: known.departureDate,
    adults: 1
  });
  const flightSearch = searchPath.replace(/^\/api/, "") + "?" + query(flightQuery);
  const hotelSearchPath = Object.keys(spec.paths)
    .find(route => route.endsWith("/hotels/search")) || "/api/hotels";
  const hotelSearch = hotelSearchPath.replace(/^\/api/, "") + "?" + query({
    city: "Cairo", checkIn, checkOut, guests: 1, numberOfRooms: 1
  });

  assert.ok(JSON.stringify((await api("GET", flightSearch)).data).includes(flightId),
    "The active test flight is missing from search.");
  assert.ok(JSON.stringify((await api("GET", hotelSearch)).data).includes(hotelId),
    "The active test hotel is missing from search.");
  console.log("PASS active providers appear in real search results");

  for (const type of ["airline", "hotel"]) {
    const providerId = type === "airline" ? airlineId : hotelId;
    await api("PATCH",
      `/admin/providers/${type}/${providerId}/deactivate`,
      undefined, adminCookie);

    const search = type === "airline" ? flightSearch : hotelSearch;
    const hiddenId = type === "airline" ? flightId : hotelId;
    assert.ok(!JSON.stringify((await api("GET", search)).data).includes(hiddenId),
      "An inactive provider remains visible in search.");

    const bookingBody = type === "airline" ? {
      segments: [{ flightId, cabinCategory: "economy" }],
      passengers: [{
        firstName: "Task1", lastName: "Gate test",
        nationality: "EG", passportNumber: "TASK1TESTONLY",
        dateOfBirth: "2000-01-01", passengerType: "adult"
      }]
    } : {
      hotelId, checkIn, checkOut,
      roomAllocations: [{ roomId, adults: 1, childAges: [] }]
    };
    const bookingRoute = type === "airline"
      ? "/flight-bookings/hold" : "/hotel-bookings";
    const rejected = await api(
      "POST", bookingRoute, bookingBody, traveler.cookie, 409);
    assert.match(String(rejected.data.message), /not accepting/i,
      "Booking failed for an unrelated reason instead of provider inactivity.");

    const fixtureType = type === "airline" ? "flight" : "hotel";
    const existing = fixtures.find(row =>
      row.type === fixtureType && row.status === "confirmed");
    const ownRoute = fixtureType === "flight"
      ? `/flight-bookings/${existing.id}`
      : `/hotel-bookings/${existing.id}`;
    const preserved = await api("GET", ownRoute, undefined, traveler.cookie);
    assert.equal(preserved.data.status, "confirmed");
    const stored = await connection.collection(existing.collection)
      .findOne({ _id: new OID(existing.id), userId: traveler.id });
    assert.equal(stored.status, "confirmed");

    await api("PATCH",
      `/admin/providers/${type}/${providerId}/reactivate`,
      undefined, adminCookie);
    assert.ok(JSON.stringify((await api("GET", search)).data).includes(hiddenId),
      "Reactivation did not restore search visibility.");
    console.log(`PASS ${type}: search visibility, booking rejection, confirmed-booking preservation and reactivation`);
  }

  // Remove the empty account left by the earlier email-case test bug.
  const leftovers = await connection.collection("users").find({
    email: /^task1-display-commenter-[a-f0-9]{32}@example\.test$/,
    firstName: "Visible", lastName: "Commenter", status: "active"
  }).toArray();
  for (const user of leftovers) {
    let hasContent = false;
    for (const [collection, field] of [
      ["posts", "author"], ["comments", "author"],
      ["hotelreviews", "userId"], ["itineraries", "ownerId"],
      ["flightbookings", "userId"], ["hotelbookings", "userId"]
    ]) {
      if (await connection.collection(collection)
          .findOne({ [field]: user._id })) hasContent = true;
    }
    if (!hasContent) {
      await connection.collection("users").updateOne(
        { _id: user._id, email: user.email, status: "active" },
        {
          $set: { status: "deleted" }, $inc: { tokenVersion: 1 },
          $unset: { refreshTokenHash: "", refreshTokenExpiresAt: "", lastActivityAt: "" }
        });
      console.log(`PASS cleaned up leftover empty test account: ${user._id}`);
    }
  }
  console.log("ALL TASK 1 FINAL INTEGRATION CHECKS PASSED");
}

(async () => {
  try {
    await main();
  } catch (error) {
    console.error("FAILED:", String(error.message).replace(
      /mongodb(?:\+srv)?:\/\/[^\s]+/g, "[redacted connection URI]"));
    process.exitCode = 1;
  } finally {
    if (connection) {
      try {
        if (traveler) {
          for (const [collection, claimCollection] of [
            ["flightbookings", "flightseatclaims"],
            ["hotelbookings", "hotelroomnightclaims"]
          ]) {
            const ownBookings = await connection.collection(collection)
              .find({ userId: traveler.id }, { projection: { _id: 1 } }).toArray();
            const ids = ownBookings.map(row => row._id);
            if (ids.length) {
              await connection.collection(claimCollection)
                .deleteMany({ bookingId: { $in: ids } });
              await connection.collection(collection)
                .deleteMany({ _id: { $in: ids }, userId: traveler.id });
            }
          }
        }
        if (roomId) {
          const availabilityCollection = connection.model("Availability").collection.name;
          await connection.collection(availabilityCollection)
            .deleteMany({ roomId: new OID(roomId) });
          await connection.collection("rooms")
            .deleteOne({ _id: new OID(roomId) });
        }
        if (flightId) {
          await connection.collection("flights")
            .deleteOne({ _id: new OID(flightId) });
        }
        for (const provider of providers) {
          await connection.collection(provider.collection).updateOne(
            { _id: provider.id }, { $set: { isActive: false } });
        }
        for (const user of accounts) {
          await connection.collection("users").updateOne(
            { _id: user.id, email: user.email },
            {
              $set: { status: user.role === "traveler" ? "deleted" : "suspended" },
              $inc: { tokenVersion: 1 },
              $unset: { refreshTokenHash: "", refreshTokenExpiresAt: "", lastActivityAt: "" }
            });
        }
        console.log("Cleanup finished: booking/inventory fixtures removed; test providers and accounts disabled.");
      } catch {
        console.error("Cleanup incomplete. Test account IDs:",
          accounts.map(user => String(user.id)).join(", "));
        process.exitCode = 1;
      } finally {
        await connection.close();
      }
    }
  }
})();
