// Disposable Task 2 acceptance smoke. Run from backend/ after `npm run build`
// while the API is running. The script deletes every record and logo it creates.
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config({ quiet: true });

const bcrypt = require('bcrypt');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { Airline, AirlineSchema } = require('../dist/airlines/schemas/airline.schema');
const { AirlineCancellationPolicy, AirlineCancellationPolicySchema } = require('../dist/airlines/schemas/airline-cancellation-policy.schema');
const { User, UserSchema, UserRole, UserStatus } = require('../dist/users/schemas/user.schema');
const { Flight, FlightSchema } = require('../dist/flights/schemas/flight.schema');
const { FlightBooking, FlightBookingSchema, FlightSeatClaim, FlightSeatClaimSchema } = require('../dist/flight-bookings/schemas/flight-booking.schema');
const { Notification, NotificationSchema } = require('../dist/notifications/schemas/notification.schema');

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
const AirlineModel = model(Airline.name, AirlineSchema);
const PolicyModel = model(AirlineCancellationPolicy.name, AirlineCancellationPolicySchema);
const UserModel = model(User.name, UserSchema);
const FlightModel = model(Flight.name, FlightSchema);
const BookingModel = model(FlightBooking.name, FlightBookingSchema);
const ClaimModel = model(FlightSeatClaim.name, FlightSeatClaimSchema);
const NotificationModel = model(Notification.name, NotificationSchema);

const created = { airlineIds: [], userIds: [], flightIds: [], bookingIds: [], files: [] };
const api = 'http://localhost:3000/api';
let passed = 0;

function check(condition, label) {
  if (!condition) throw new Error(`Failed: ${label}`);
  passed += 1;
  console.log(`PASS ${label}`);
}

async function request(route, method = 'GET', cookie, body) {
  const response = await fetch(`${api}${route}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch {}
  return { response, status: response.status, data };
}

async function createUser(role) {
  const unique = `${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
  const email = `task2.verify.${unique}@example.invalid`;
  const password = `Task2Check${unique}9!`;
  const user = await UserModel.create({
    firstName: 'Task2',
    lastName: 'Verification',
    email,
    passwordHash: await bcrypt.hash(password, 8),
    role,
    status: UserStatus.ACTIVE,
    termsAccepted: true,
    mustChangePassword: false,
  });
  created.userIds.push(user._id);
  return { user, email, password };
}

async function login(email, password) {
  const result = await request('/auth/login', 'POST', undefined, { email, password });
  if (result.status !== 200) throw new Error(`Test-account login failed with HTTP ${result.status}`);
  const cookies = result.response.headers.getSetCookie?.() ?? [result.response.headers.get('set-cookie') ?? ''];
  const accessCookie = cookies.find((cookie) => cookie.startsWith('access_token='));
  if (!accessCookie) throw new Error('Login did not issue the access cookie');
  return accessCookie.split(';')[0];
}

async function createFlightFixture(moderatorCookie, flightNumber, departureAirportCode, arrivalAirportCode, departure, arrival, price) {
  const createdFlight = await request('/flights', 'POST', moderatorCookie, {
    flightNumber,
    departureAirportCode,
    arrivalAirportCode,
    departureLocalDateTime: departure,
    arrivalLocalDateTime: arrival,
  });
  if (createdFlight.status !== 201) {
    throw new Error(`Could not create flight fixture (${createdFlight.status}): ${JSON.stringify(createdFlight.data)}`);
  }
  const id = createdFlight.data._id;
  created.flightIds.push(new mongoose.Types.ObjectId(id));
  const cabin = await request(`/flights/${id}/cabins`, 'POST', moderatorCookie, {
    category: 'economy', totalSeats: 8, price, currency: 'EGP',
    freeBaggageAllowanceKg: 23, freeBaggageAllowanceBags: 1,
    extraBaggagePrice: 15, maxExtraBagsPerPassenger: 1,
  });
  if (cabin.status !== 201) {
    throw new Error(`Could not create cabin fixture (${cabin.status}): ${JSON.stringify(cabin.data)}`);
  }
  return id;
}

function adultPassenger(unique, suffix = 'A') {
  return {
    firstName: 'Check', lastName: 'Adult', nationality: 'EG',
    passportNumber: `${suffix}${unique.slice(-8)}`,
    dateOfBirth: '1990-01-01', passengerType: 'adult',
    extraBags: 0, extraBaggageWeightsKg: [],
  };
}

function infantPassenger(unique, suffix = 'I') {
  return {
    firstName: 'Check', lastName: 'Infant', nationality: 'EG',
    passportNumber: `${suffix}${unique.slice(-8)}`,
    dateOfBirth: '2026-06-01', passengerType: 'infant',
    extraBags: 0, extraBaggageWeightsKg: [],
  };
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('Backend MONGODB_URI is not configured');
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });

  const admin = await createUser(UserRole.ADMIN);
  const adminCookie = await login(admin.email, admin.password);
  const unique = `${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
  const firstAirline = await request('/airlines', 'POST', adminCookie, {
    name: `Task2 Verify ${unique}`,
    code: `V${unique.slice(-7)}`,
  });
  check(firstAirline.status === 201, 'admin creates an airline');
  const airlineId = firstAirline.data._id;
  created.airlineIds.push(new mongoose.Types.ObjectId(airlineId));

  const secondAirline = await request('/airlines', 'POST', adminCookie, {
    name: `Task2 Other ${unique}`,
    code: `W${unique.slice(-7)}`,
  });
  check(secondAirline.status === 201, 'admin creates a second provider fixture');
  const secondAirlineId = secondAirline.data._id;
  created.airlineIds.push(new mongoose.Types.ObjectId(secondAirlineId));

  const moderator = await createUser(UserRole.AIRLINE_MODERATOR);
  const otherModerator = await createUser(UserRole.AIRLINE_MODERATOR);
  const firstAssignment = await request(`/airlines/${airlineId}/assign-moderator`, 'PATCH', adminCookie, { userId: moderator.user._id.toString() });
  const secondAssignment = await request(`/airlines/${secondAirlineId}/assign-moderator`, 'PATCH', adminCookie, { userId: otherModerator.user._id.toString() });
  check(firstAssignment.status === 200 && secondAssignment.status === 200, 'admin assigns airline moderators');
  const moderatorCookie = await login(moderator.email, moderator.password);
  const otherModeratorCookie = await login(otherModerator.email, otherModerator.password);

  const profile = await request(`/airlines/${airlineId}`, 'PATCH', moderatorCookie, { name: `Task2 Updated ${unique}` });
  check(profile.status === 200, 'assigned moderator updates its airline profile');
  const forbiddenPolicy = await request(`/airlines/${airlineId}/baggage-policy`, 'PUT', otherModeratorCookie, { extraBaggagePrice: 25, maxExtraBagsPerPassenger: 2 });
  check(forbiddenPolicy.status === 403, 'moderator cannot edit another airline policy');
  const baggagePolicy = await request(`/airlines/${airlineId}/baggage-policy`, 'PUT', moderatorCookie, { extraBaggagePrice: 25, maxExtraBagsPerPassenger: 2 });
  check(baggagePolicy.status === 200, 'assigned moderator sets airline extra-baggage policy');
  const cancellationPolicy = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 30, refundPercentage: 70 }, { daysBeforeDeparture: 60, refundPercentage: 90 }],
  });
  check(cancellationPolicy.status === 200, 'assigned moderator sets airline cancellation tiers');

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WQAAAABJRU5ErkJggg==', 'base64');
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'task2-logo.png');
  const upload = await fetch(`${api}/airlines/${airlineId}/logo`, { method: 'POST', headers: { cookie: moderatorCookie }, body: form });
  const airlineAfterUpload = await upload.json();
  check(upload.status === 201 && typeof airlineAfterUpload.logo === 'string', 'assigned moderator uploads airline logo');
  const logoFile = path.resolve(process.cwd(), 'uploads', 'airlines', path.basename(airlineAfterUpload.logo));
  created.files.push(logoFile);
  const logo = await fetch(`http://localhost:3000${airlineAfterUpload.logo}`);
  check(logo.status === 200 && (logo.headers.get('content-type') || '').includes('image/png'), 'airline logo is served publicly');

  const travelDate = '2027-01-20';
  const flightNumber = `T2${unique.slice(-6)}`;
  const newFlight = await request('/flights', 'POST', moderatorCookie, {
    flightNumber,
    departureAirportCode: 'CAI',
    arrivalAirportCode: 'LHR',
    departureLocalDateTime: `${travelDate}T10:00`,
    arrivalLocalDateTime: `${travelDate}T12:00`,
  });
  check(newFlight.status === 201, 'assigned moderator creates a future flight');
  const flightId = newFlight.data._id;
  created.flightIds.push(new mongoose.Types.ObjectId(flightId));
  const duplicate = await request('/flights', 'POST', moderatorCookie, {
    flightNumber,
    departureAirportCode: 'CAI',
    arrivalAirportCode: 'LHR',
    departureLocalDateTime: `${travelDate}T10:00`,
    arrivalLocalDateTime: `${travelDate}T12:00`,
  });
  check(duplicate.status === 409, 'duplicate flight number for airline/local date is rejected');

  const cabinInput = {
    category: 'economy', totalSeats: 3, price: 100, currency: 'EGP',
    freeBaggageAllowanceKg: 23, freeBaggageAllowanceBags: 1,
    extraBaggagePrice: 15, maxExtraBagsPerPassenger: 1,
  };
  const cabin = await request(`/flights/${flightId}/cabins`, 'POST', moderatorCookie, cabinInput);
  check(cabin.status === 201, 'moderator creates cabin inventory');
  const duplicateCabin = await request(`/flights/${flightId}/cabins`, 'POST', moderatorCookie, cabinInput);
  check(duplicateCabin.status === 409, 'duplicate cabin category is rejected');
  const expensiveFlightId = await createFlightFixture(
    moderatorCookie, `T2${unique.slice(-5)}B`, 'CAI', 'LHR',
    `${travelDate}T09:00`, `${travelDate}T13:00`, 250,
  );
  const shortFlightId = await createFlightFixture(
    moderatorCookie, `T2${unique.slice(-5)}C`, 'CAI', 'LHR',
    `${travelDate}T11:00`, `${travelDate}T12:00`, 150,
  );
  const returnDate = '2027-01-21';
  const returnFlightId = await createFlightFixture(
    moderatorCookie, `T2${unique.slice(-5)}D`, 'LHR', 'CAI',
    `${returnDate}T10:00`, `${returnDate}T16:00`, 120,
  );
  const search = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&adults=1`);
  check(search.status === 200 && search.data.some((flight) => String(flight.id) === flightId), 'public search finds the scheduled flight');
  check(search.data.find((flight) => String(flight.id) === flightId).cabins[0].extraBaggagePrice === 25, 'search exposes airline baggage policy');
  const details = await request(`/flights/${flightId}`);
  check(details.status === 200 && details.data.cabins[0].availableSeats === 3, 'details show cabin rules and current seats');

  const fixtureIds = new Set([flightId, expensiveFlightId, shortFlightId]);
  const searchFlightIds = (query) => query.filter((flight) => fixtureIds.has(String(flight.id))).map((flight) => String(flight.id));
  const byPriceAscending = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&sortBy=price&sortOrder=asc`);
  check(byPriceAscending.status === 200 && JSON.stringify(searchFlightIds(byPriceAscending.data)) === JSON.stringify([flightId, shortFlightId, expensiveFlightId]), 'search price sorting asc orders fixture flights by fare');
  const byPriceDescending = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&sortBy=price&sortOrder=desc`);
  check(byPriceDescending.status === 200 && JSON.stringify(searchFlightIds(byPriceDescending.data)) === JSON.stringify([expensiveFlightId, shortFlightId, flightId]), 'search price sorting desc orders fixture flights by fare');
  const byDuration = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&sortBy=duration&sortOrder=asc`);
  check(byDuration.status === 200 && JSON.stringify(searchFlightIds(byDuration.data)) === JSON.stringify([shortFlightId, flightId, expensiveFlightId]), 'search duration sorting asc orders fixture flights by duration');
  const byDeparture = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&sortBy=departure&sortOrder=desc`);
  check(byDeparture.status === 200 && JSON.stringify(searchFlightIds(byDeparture.data)) === JSON.stringify([shortFlightId, flightId, expensiveFlightId]), 'search departure sorting desc orders fixture flights by time');
  const exactPriceBoundary = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&minPrice=100&maxPrice=100`);
  check(exactPriceBoundary.status === 200 && searchFlightIds(exactPriceBoundary.data).join(',') === flightId, 'price filter includes exact min and max boundary');
  const betweenPriceBoundary = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&minPrice=101&maxPrice=149`);
  check(betweenPriceBoundary.status === 200 && searchFlightIds(betweenPriceBoundary.data).length === 0, 'price filter excludes fares outside inclusive boundaries');
  const reversedPriceBoundary = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&minPrice=150&maxPrice=149`);
  check(reversedPriceBoundary.status === 400, 'search rejects minPrice greater than maxPrice');

  const roundTrip = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&tripType=round_trip&returnDate=${returnDate}`);
  check(roundTrip.status === 200 && roundTrip.data.tripType === 'round_trip' && roundTrip.data.outbound.some((flight) => String(flight.id) === flightId) && roundTrip.data.inbound.some((flight) => String(flight.id) === returnFlightId), 'round-trip search returns outbound and return options');
  const missingReturnDate = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&tripType=round_trip`);
  check(missingReturnDate.status === 400, 'round-trip search requires a return date');
  const invalidReturnDate = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&tripType=round_trip&returnDate=${travelDate}`);
  check(invalidReturnDate.status === 400, 'round-trip search rejects a return date not after departure');
  const oneWayWithReturn = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&tripType=one_way&returnDate=${returnDate}`);
  check(oneWayWithReturn.status === 400, 'one-way search rejects a return date');
  const infantsWithoutAdults = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&adults=1&infants=2`);
  check(infantsWithoutAdults.status === 400, 'search rejects more infants than adults');

  const traveler = await createUser(UserRole.TRAVELER);
  const travelerCookie = await login(traveler.email, traveler.password);
  const hold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId, cabinCategory: 'economy' }],
    passengers: [
      { firstName: 'Test Adult', lastName: 'Passenger', nationality: 'EG', passportNumber: `AD${unique.slice(-8)}`, dateOfBirth: '1990-01-01', passengerType: 'adult', extraBags: 1, extraBaggageWeightsKg: [23] },
      { firstName: 'Test Child', lastName: 'Passenger', nationality: 'EG', passportNumber: `CH${unique.slice(-8)}`, dateOfBirth: '2018-10-10', passengerType: 'child', extraBags: 0, extraBaggageWeightsKg: [] },
    ],
  });
  check(hold.status === 201, 'traveler creates a pending seat hold');
  const bookingId = hold.data._id;
  created.bookingIds.push(new mongoose.Types.ObjectId(bookingId));
  check(hold.data.totalPrice === 225, 'booking total includes airline extra-baggage charge');

  const roundTripHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [
      { flightId, cabinCategory: 'economy' },
      { flightId: returnFlightId, cabinCategory: 'economy' },
    ],
    passengers: [adultPassenger(unique, 'R'), infantPassenger(unique, 'S')],
  });
  check(roundTripHold.status === 201 && roundTripHold.data.segments.length === 2, 'traveler creates a round-trip booking hold');
  created.bookingIds.push(new mongoose.Types.ObjectId(roundTripHold.data._id));
  check(roundTripHold.data.totalPrice === 242, 'round-trip total includes infant fare on both segments');
  const invalidSegmentOrder = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [
      { flightId: returnFlightId, cabinCategory: 'economy' },
      { flightId, cabinCategory: 'economy' },
    ],
    passengers: [adultPassenger(unique, 'N')],
  });
  check(invalidSegmentOrder.status === 400, 'round-trip booking rejects a return segment before outbound arrival');

  const invalidPassengerCases = [
    { passengers: [infantPassenger(unique, 'T')], label: 'booking requires at least one adult passenger' },
    { passengers: [adultPassenger(unique, 'U'), infantPassenger(unique, 'V'), infantPassenger(unique, 'W')], label: 'booking rejects more infants than adults' },
    { passengers: [{ ...adultPassenger(unique, 'X'), dateOfBirth: '2018-10-10' }], label: 'booking rejects passenger type that does not match age' },
  ];
  for (const invalidCase of invalidPassengerCases) {
    const invalidPassengerBooking = await request('/flight-bookings/hold', 'POST', travelerCookie, {
      segments: [{ flightId: expensiveFlightId, cabinCategory: 'economy' }],
      passengers: invalidCase.passengers,
    });
    check(invalidPassengerBooking.status === 400, invalidCase.label);
  }

  const twoBagHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId: expensiveFlightId, cabinCategory: 'economy' }],
    passengers: [{ ...adultPassenger(unique, 'Y'), extraBags: 2, extraBaggageWeightsKg: [23, 23] }],
  });
  check(twoBagHold.status === 201 && twoBagHold.data.totalPrice === 300, 'baggage accepts the per-passenger bag limit and maximum allowed weight');
  created.bookingIds.push(new mongoose.Types.ObjectId(twoBagHold.data._id));
  const overweightBagHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId: expensiveFlightId, cabinCategory: 'economy' }],
    passengers: [{ ...adultPassenger(unique, 'Z'), extraBags: 1, extraBaggageWeightsKg: [23.01] }],
  });
  check(overweightBagHold.status === 400, 'baggage rejects weight above the per-bag limit');
  const tooManyBagsHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId: expensiveFlightId, cabinCategory: 'economy' }],
    passengers: [{ ...adultPassenger(unique, 'Q'), extraBags: 3, extraBaggageWeightsKg: [23, 23, 23] }],
  });
  check(tooManyBagsHold.status === 400, 'baggage rejects more than the per-passenger bag limit');
  const missingBagWeightHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId: expensiveFlightId, cabinCategory: 'economy' }],
    passengers: [{ ...adultPassenger(unique, 'P'), extraBags: 2, extraBaggageWeightsKg: [23] }],
  });
  check(missingBagWeightHold.status === 400, 'baggage requires one weight per selected bag');

  const duplicateTiers = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 30, refundPercentage: 50 }, { daysBeforeDeparture: 30, refundPercentage: 70 }],
  });
  check(duplicateTiers.status === 400, 'cancellation policy rejects duplicate day thresholds');
  const negativeRefundTier = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 30, refundPercentage: -1 }],
  });
  check(negativeRefundTier.status === 400, 'cancellation policy rejects refund percentage below zero');
  const excessiveRefundTier = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 30, refundPercentage: 100.01 }],
  });
  check(excessiveRefundTier.status === 400, 'cancellation policy rejects refund percentage above 100');
  const boundaryTiers = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 0, refundPercentage: 0 }, { daysBeforeDeparture: 365, refundPercentage: 100 }],
  });
  check(boundaryTiers.status === 200 && boundaryTiers.data.tiers[0].refundPercentage === 100 && boundaryTiers.data.tiers[1].refundPercentage === 0, 'cancellation policy accepts 0 and 100 percent and sorts thresholds');
  const highThresholdOnly = await request(`/airlines/${airlineId}/cancellation-policy`, 'PUT', moderatorCookie, {
    tiers: [{ daysBeforeDeparture: 365, refundPercentage: 100 }],
  });
  check(highThresholdOnly.status === 200, 'cancellation policy can replace all tiers with a future threshold');
  const zeroRefundHold = await request('/flight-bookings/hold', 'POST', travelerCookie, {
    segments: [{ flightId: shortFlightId, cabinCategory: 'economy' }],
    passengers: [adultPassenger(unique, 'O')],
  });
  check(zeroRefundHold.status === 201, 'booking snapshots the current cancellation tiers');
  created.bookingIds.push(new mongoose.Types.ObjectId(zeroRefundHold.data._id));

  const availability = await request(`/flight-bookings/availability/${flightId}/economy`);
  check(availability.status === 200 && availability.data.held === 3 && availability.data.available === 0, 'round-trip infant does not consume a seat claim');
  const tooFewSeats = await request(`/flights/search?departureAirportCode=CAI&arrivalAirportCode=LHR&departureDate=${travelDate}&adults=2`);
  check(tooFewSeats.status === 200 && !tooFewSeats.data.some((flight) => String(flight.id) === flightId), 'search filters flights with insufficient remaining inventory');
  const reduceCapacity = await request(`/flights/${flightId}/cabins/economy`, 'PATCH', moderatorCookie, { totalSeats: 1 });
  check(reduceCapacity.status === 409, 'capacity cannot be lowered below active holds');

  // Disposable test state only: simulate a paid booking so reports, schedule
  // updates, and provider-cancellation state can be exercised without Stripe.
  await BookingModel.updateOne({ _id: new mongoose.Types.ObjectId(bookingId) }, { $set: { status: 'confirmed', paymentId: `task2-test-${unique}`, holdExpiresAt: null } });
  await ClaimModel.updateMany({ bookingId: new mongoose.Types.ObjectId(bookingId) }, { $set: { state: 'booked', holdExpiresAt: null } });
  await BookingModel.updateOne({ _id: new mongoose.Types.ObjectId(zeroRefundHold.data._id) }, { $set: { status: 'confirmed', paymentId: `task2-zero-tier-${unique}`, holdExpiresAt: null } });
  await ClaimModel.updateMany({ bookingId: new mongoose.Types.ObjectId(zeroRefundHold.data._id) }, { $set: { state: 'booked', holdExpiresAt: null } });
  const zeroRefundQuote = await request(`/flight-bookings/${zeroRefundHold.data._id}/cancellation-quote`, 'GET', travelerCookie);
  check(zeroRefundQuote.status === 200 && zeroRefundQuote.data.refundPercentage === 0 && zeroRefundQuote.data.refundAmount === 0, 'cancellation quote returns zero when no tier threshold applies');
  const zeroRefundCancel = await request(`/flight-bookings/${zeroRefundHold.data._id}/cancel`, 'POST', travelerCookie);
  check(zeroRefundCancel.status === 201 && zeroRefundCancel.data.booking.status === 'cancelled' && zeroRefundCancel.data.refundAmount === 0, 'zero-refund cancellation releases the booking without requesting a refund');
  const report = await request(`/flights/${flightId}/bookings`, 'GET', moderatorCookie);
  if (report.status !== 200 || !Array.isArray(report.data?.bookings)) {
    throw new Error(`Flight booking report returned HTTP ${report.status}: ${JSON.stringify(report.data)}`);
  }
  check(report.data.bookings.length === 1 && report.data.bookings[0].seats === 2, 'moderator report includes passenger names and seat count');
  const csvResponse = await fetch(`${api}/flights/${flightId}/passengers/export`, { headers: { cookie: moderatorCookie } });
  const csv = await csvResponse.text();
  check(csvResponse.status === 200 && csv.includes('Test Adult') && csv.includes('confirmed'), 'moderator passenger CSV has booking rows');
  const airportChange = await request(`/flights/${flightId}`, 'PATCH', moderatorCookie, {
    departureAirportCode: 'DXB', arrivalAirportCode: 'LHR',
    departureLocalDateTime: `${travelDate}T15:00`, arrivalLocalDateTime: `${travelDate}T18:00`,
  });
  check(airportChange.status === 409, 'airports cannot change after a booking exists');
  const schedule = await request(`/flights/${flightId}`, 'PATCH', moderatorCookie, {
    departureAirportCode: 'CAI', arrivalAirportCode: 'LHR',
    departureLocalDateTime: `${travelDate}T11:00`, arrivalLocalDateTime: `${travelDate}T13:00`,
  });
  check(schedule.status === 200, 'moderator changes future schedule');
  const bookingAfterSchedule = await request(`/flight-bookings/${bookingId}`, 'GET', travelerCookie);
  check(new Date(bookingAfterSchedule.data.segments[0].departureAtUtc).getTime() === new Date(schedule.data.departureAtUtc).getTime(), 'schedule update propagates to booking snapshot');
  const fareUpdate = await request(`/flights/${flightId}/cabins/economy`, 'PATCH', moderatorCookie, { price: 300 });
  check(fareUpdate.status === 200, 'moderator updates cabin fare');
  const quote = await request(`/flight-bookings/${bookingId}/cancellation-quote`, 'GET', travelerCookie);
  check(quote.status === 200 && quote.data.refundPercentage === 90, 'booking cancellation quote selects highest applicable tier');
  const bookingBeforeCancel = await request(`/flight-bookings/${bookingId}`, 'GET', travelerCookie);
  check(bookingBeforeCancel.data.segments[0].pricePerSeat === 100, 'fare update preserves existing booking price snapshot');
  const cancel = await request(`/flights/${flightId}/cancel`, 'POST', moderatorCookie);
  if (cancel.status !== 201 || cancel.data?.flight?.status !== 'cancelled') {
    throw new Error(`Provider cancellation returned HTTP ${cancel.status}: ${JSON.stringify(cancel.data)}`);
  }
  check(cancel.status === 201 && cancel.data.flight.status === 'cancelled', 'provider cancellation marks flight cancelled');
  const bookingAfterCancel = await request(`/flight-bookings/${bookingId}`, 'GET', travelerCookie);
  check(bookingAfterCancel.data.status === 'cancelled' && bookingAfterCancel.data.refundAmount === 225, 'provider cancellation records 100 percent refund and releases inventory');
  const cancelledReport = await request(`/flights/${flightId}/bookings`, 'GET', moderatorCookie);
  check(cancelledReport.status === 200 && cancelledReport.data.bookings[0].status === 'cancelled', 'moderator report includes cancelled booking');
  const notificationCount = await NotificationModel.countDocuments({ userId: traveler.user._id, type: 'FLIGHT_SCHEDULE_CHANGE' });
  check(notificationCount > 0, 'schedule change creates an in-app notification');
  const travelerForbidden = await request(`/airlines/${airlineId}/baggage-policy`, 'PUT', travelerCookie, { extraBaggagePrice: 25, maxExtraBagsPerPassenger: 2 });
  check(travelerForbidden.status === 403, 'traveler cannot edit airline policy');

  console.log(`LIVE TASK 2 CHECKS PASSED: ${passed}`);
}

main().catch((error) => {
  console.error('LIVE TASK 2 CHECK FAILED:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  try {
    if (created.bookingIds.length) {
      await ClaimModel.deleteMany({ bookingId: { $in: created.bookingIds } });
      await BookingModel.deleteMany({ _id: { $in: created.bookingIds } });
    }
    if (created.flightIds.length) await FlightModel.deleteMany({ _id: { $in: created.flightIds } });
    if (created.airlineIds.length) {
      await PolicyModel.deleteMany({ airlineId: { $in: created.airlineIds } });
      await AirlineModel.deleteMany({ _id: { $in: created.airlineIds } });
    }
    if (created.userIds.length) {
      await NotificationModel.deleteMany({ userId: { $in: created.userIds } });
      await UserModel.deleteMany({ _id: { $in: created.userIds } });
    }
    for (const file of created.files) if (fs.existsSync(file)) fs.unlinkSync(file);
    if (mongoose.connection.readyState) await mongoose.disconnect();
    console.log('Disposable Task 2 fixture cleanup completed.');
  } catch (error) {
    console.error('Fixture cleanup failed:', error.message);
    process.exitCode = 1;
    try { await mongoose.disconnect(); } catch {}
  }
});
