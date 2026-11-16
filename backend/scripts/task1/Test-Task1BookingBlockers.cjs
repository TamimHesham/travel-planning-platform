'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const backend = process.cwd();
if (!fs.existsSync(path.join(backend, 'package.json')) || !fs.existsSync(path.join(backend, 'dist/users/account-lifecycle.service.js'))) {
  console.error('Run this script from the backend folder after npm run build.'); process.exit(1);
}
const localRequire = createRequire(path.join(backend, 'package.json'));
localRequire('reflect-metadata');
const mongoose = localRequire('mongoose');
const { FlightBookingSchema } = localRequire('./dist/flight-bookings/schemas/flight-booking.schema.js');
const { HotelBookingSchema } = localRequire('./dist/hotel-bookings/schemas/hotel-booking.schema.js');
const { ObjectId } = mongoose.Types;
const tag = randomUUID().replaceAll('-', '');
const email = `task1-blockers-${tag}@example.test`;
const password = `Test9!${tag}`;
const base = 'http://localhost:3000/api';
const fixtureIds = { flightbookings: [], hotelbookings: [] };
let connection, userId, postId, itineraryId;
let cookies = '';

async function api(method, route, body, expected = 200, authenticated = true) {
  const response = await fetch(base + route, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(authenticated && cookies ? { Cookie: cookies } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (route === '/auth/login' && response.ok) cookies = response.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
  assert.equal(response.status, expected, `${method} ${route}: expected HTTP ${expected}, received ${response.status}`);
  console.log(`PASS ${method} ${route} (HTTP ${response.status})`);
  return response.json();
}

function fixture(type, owner, status = 'confirmed') {
  const start = new Date(Date.now() + 3 * 86400000);
  const end = new Date(start.getTime() + 86400000);
  const id = new ObjectId();
  const common = { _id: id, userId: owner, totalPrice: 100, currency: 'EGP', bookingReference: `TASK1-${tag}-${id}`, status, holdExpiresAt: status === 'pending_payment' ? end : null };
  if (type === 'flight') {
    const flightId = new ObjectId();
    return { ...common, flightId, cabinClass: 'economy', finalArrivalAtUtc: end,
      segments: [{ flightId, airlineId: new ObjectId(), flightNumber: 'TASK1', cabinCategory: 'economy', departureAtUtc: start, arrivalAtUtc: end, pricePerSeat: 100, currency: 'EGP', baggageSnapshot: {} }],
      passengers: [{ firstName: 'Task1', lastName: 'Fixture', nationality: 'EG', passportNumber: 'TESTONLY', dateOfBirth: new Date('2000-01-01'), passengerType: 'adult' }],
    };
  }
  const roomId = new ObjectId();
  return { ...common, hotelId: new ObjectId(), hotelName: 'Task1 fixture only', roomIds: [roomId], roomAllocations: [{ roomId, adults: 1, childAges: [] }], checkIn: start, checkOut: end, guests: 1, nights: 1, priceSnapshots: [{ roomId, roomName: 'Fixture', pricePerNight: 100, nights: 1, subtotal: 100 }] };
}

async function createFixture(type, status) {
  const name = type === 'flight' ? 'FlightBooking' : 'HotelBooking';
  const model = connection.model(name);
  const row = new model(fixture(type, userId, status));
  await row.validate();
  const collection = type === 'flight' ? 'flightbookings' : 'hotelbookings';
  fixtureIds[collection].push(row._id);
  await connection.collection(collection).insertOne(row.toObject());
  return { collection, id: row._id };
}

async function main() {
  if (process.argv.includes('--validate-only')) {
    const isolated = mongoose.createConnection();
    isolated.model('FlightBooking', FlightBookingSchema);
    isolated.model('HotelBooking', HotelBookingSchema);
    for (const type of ['flight', 'hotel']) for (const status of ['confirmed', 'completed', 'cancelled', 'expired', 'pending_payment']) {
      const Model = isolated.model(type === 'flight' ? 'FlightBooking' : 'HotelBooking');
      await new Model(fixture(type, new ObjectId(), status)).validate();
    }
    console.log('PASS: all 10 booking fixtures validate against the compiled project schemas. No connection or database writes.');
    return;
  }
  console.log('This is an account-rule integration test using temporary booking fixtures.');
  console.log('Fixtures do not reserve inventory or represent Stripe-paid bookings.');
  console.log('Only this run\'s generated records are touched; booking fixtures are removed in finally.');
  process.loadEnvFile(path.join(backend, '.env'));
  assert.ok(process.env.MONGODB_URI, 'MONGODB_URI is missing from backend/.env');
  dns.setServers(['8.8.8.8']);
  connection = await mongoose.createConnection(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000 }).asPromise();
  connection.model('FlightBooking', FlightBookingSchema);
  connection.model('HotelBooking', HotelBookingSchema);
  const registered = await api('POST', '/auth/register', { firstName: 'Task1', lastName: 'Blocker test', email, password, acceptTerms: true }, 201, false);
  userId = new ObjectId(registered.user.id);
  console.log(`Disposable account: ${userId}`);
  const user = await connection.collection('users').findOne({ _id: userId, email });
  assert.ok(user, 'The local .env database does not match the running server database. Stopping before fixture writes.');
  await api('POST', '/auth/login', { email, password }, 200, false);
  const post = await api('POST', '/posts', { title: `Task1 blocker ${tag}`, content: 'Temporary account-rule fixture.', status: 'published' }, 201);
  postId = new ObjectId(post._id);
  const itinerary = await api('POST', '/itineraries', { title: `Task1 blocker ${tag}`, country: 'Egypt', startDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) }, 201);
  itineraryId = new ObjectId(itinerary._id);
  await api('PATCH', `/itineraries/${itineraryId}`, { isPublic: true });
  for (const type of ['flight', 'hotel']) {
    const row = await createFixture(type, 'confirmed');
    try {
      await api('DELETE', '/users/me', { confirmed: true }, 409);
      const account = await connection.collection('users').findOne({ _id: userId });
      assert.equal(account.status, 'active');
      const booking = await connection.collection(row.collection).findOne({ _id: row.id, userId });
      assert.equal(booking.status, 'confirmed');
      const ownPost = await connection.collection('posts').findOne({ _id: postId, author: userId });
      assert.equal(ownPost.isHidden, false);
      const ownItinerary = await connection.collection('itineraries').findOne({ _id: itineraryId, ownerId: userId });
      assert.equal(ownItinerary.isPublic, true);
      await api('GET', '/auth/me');
      console.log(`PASS: upcoming confirmed ${type} blocks deactivation; account, session, booking and content remain intact.`);
    } finally {
      await connection.collection(row.collection).deleteOne({ _id: row.id, userId });
    }
  }
  for (const type of ['flight', 'hotel']) for (const status of ['completed', 'cancelled', 'expired', 'pending_payment']) await createFixture(type, status);
  await api('DELETE', '/users/me', { confirmed: true });
  const deleted = await connection.collection('users').findOne({ _id: userId });
  assert.equal(deleted.status, 'deleted');
  await api('GET', '/auth/me', undefined, 401);
  await api('GET', `/posts/${postId}`, undefined, 404, false);
  const hiddenItinerary = await connection.collection('itineraries').findOne({ _id: itineraryId, ownerId: userId });
  assert.equal(hiddenItinerary.isPublic, false);
  console.log('PASS: non-confirmed booking fixtures do not block deactivation; public content is hidden and the session is revoked.');
  console.log('ALL TASK 1 BOOKING-BLOCKER CHECKS PASSED');
}

(async () => {
  try { await main(); }
  catch (error) {
    console.error('FAILED:', String(error.message).replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g, '[redacted connection URI]'));
    process.exitCode = 1;
  } finally {
    if (connection) {
      try {
        if (userId) {
          for (const [collection, ids] of Object.entries(fixtureIds)) if (ids.length) await connection.collection(collection).deleteMany({ _id: { $in: ids }, userId });
          // Only this script's freshly registered account and known content IDs.
          await connection.collection('users').updateOne({ _id: userId, email }, { $set: { status: 'deleted' }, $inc: { tokenVersion: 1 }, $unset: { refreshTokenHash: '', refreshTokenExpiresAt: '', lastActivityAt: '' } });
          if (postId) await connection.collection('posts').updateOne({ _id: postId, author: userId }, { $set: { isHidden: true } });
          if (itineraryId) await connection.collection('itineraries').updateOne({ _id: itineraryId, ownerId: userId }, { $set: { isPublic: false } });
          console.log('Cleanup finished: booking fixtures removed; disposable account deactivated and content hidden.');
        }
      } catch {
        console.error(`Cleanup could not finish. Keep this disposable account ID for review: ${userId}. No existing account was targeted.`);
        process.exitCode = 1;
      } finally { await connection.close(); }
    }
  }
})();
