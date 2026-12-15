require('dotenv/config');
require('reflect-metadata');
require('ts-node/register/transpile-only');
const fs = require('fs'),
  crypto = require('crypto'),
  assert = require('assert/strict'),
  m = require('mongoose'),
  bcrypt = require('bcrypt');
const [mode = 'check', D = '2026-12-15'] = process.argv.slice(2);
const here = __dirname + '/',
  env = process.env,
  range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const day = (n, h = 0) =>
  new Date(Date.parse(D + 'T00:00:00Z') + (24 * n + h) * 3600000);
const iso = (d) => d.toISOString().slice(0, 10);
assert(/^\d{4}-\d\d-\d\d$/.test(D) && iso(day(0)) === D, 'Use YYYY-MM-DD');
assert(
  [
    'check',
    'seed',
    'reset',
    'lock',
    'inactive',
    'hold',
    'fx',
    'verify',
    'fx-stale',
  ].includes(mode),
);
const models = {},
  rows = {},
  ids = {},
  payments = [],
  files = [];
for (const path of fs.globSync('src/**/*.schema.ts')) {
  for (const [key, v] of Object.entries(require(process.cwd() + '/' + path))) {
    if (v instanceof m.Schema && key.endsWith('Schema')) {
      const name = key.slice(0, -6);
      models[name] = m.model(name, v);
    }
  }
}
const id = (k) =>
  (ids[k] ??= new m.Types.ObjectId(
    crypto
      .createHash('sha256')
      .update('sp1:' + D + ':' + k)
      .digest('hex')
      .slice(0, 24),
  ));
function add(type, k, data) {
  assert(!rows[k], k);
  return (rows[k] = new models[type]({ _id: id(k), ...data }));
}
const {
  validateReferenceData,
} = require('../../src/reference-data/validate-reference-data');
const {
  mapOfficialAirportRow,
} = require('../../src/reference-data/airport-dataset.mapper');
const { airports, ...ref } = fs.existsSync(here + 'official.json')
  ? require('./official.json')
  : {
      ...require('../../src/reference-data/data/reference-seed-data.json'),
      airports: require('./airports.cjs'),
    };
validateReferenceData(ref);
for (const [list, type, key] of [
  ['countries', 'Country', 'code'],
  ['cities', 'City', 'city_id'],
  ['attractions', 'Attraction', 'attraction_id'],
])
  for (const r of ref[list]) add(type, type + r[key], r);
for (const a of airports) {
  const r = mapOfficialAirportRow(a);
  assert(
    ref.cities.some(
      (c) => c.city_id === r.city && c.country_code === r.country,
    ),
  );
  new Intl.DateTimeFormat('en', { timeZone: r.timeZone });
  add('Airport', r.iataCode, r);
}
for (const code of ['CAI', 'LHR', 'DXB'])
  assert(rows[code], 'Missing airport ' + code);
assert.equal(rows.CAI.country, 'EG');
const lux = rows.LXR?.city,
  cairo = rows.CAI.city;
if (
  !lux ||
  !ref.cities.some(
    (c) =>
      c.city_id === lux &&
      c.name.toLowerCase() === 'luxor' &&
      c.country_code === 'EG',
  )
) {
  console.warn(
    'Missing official Luxor/LXR. Dependent rows use unresolved references in memory only.',
  );
  assert.equal(mode, 'check', 'Provide complete official.json before writing');
}
const currency = 'EGP',
  mods = { M1: 'AL1', M2: 'AL2', M3: 'H1', M4: 'H2', M5: 'AL4' };
const accounts = [
  'A1',
  ...range(7).map((n) => 'U' + n),
  ...Object.keys(mods),
  ...range(11).map((n) => 'T' + n),
];
// Generate a valid oversized upload locally with JPEG comment segments.
const big = here + 'media/big.jpg';
if (mode === 'check' && !fs.existsSync(big)) {
  const jpg = fs.readFileSync(here + 'media/valid.jpg');
  const comment = Buffer.alloc(65537, 32);
  comment.set([0xff, 0xfe, 0xff, 0xff]);
  fs.writeFileSync(big, Buffer.concat([jpg.subarray(0, 2), ...Array(81).fill(comment), jpg.subarray(2)]), {flag: 'wx'});
}
const csv = here + 'accounts.csv';
if (!fs.existsSync(csv))
  fs.writeFileSync(
    csv,
    [
      'ID,Email,Password,Role or use',
      ...[...accounts, 'NEW-MOD', 'REGISTER'].map((k) =>
        [
          k,
          k.toLowerCase() + '@example.com',
          'Eg!7' + crypto.randomBytes(9).toString('hex'),
          mods[k] ||
            {
              A1: 'Admin',
              U3: 'Suspended',
              U4: 'Lock before slot',
              'NEW-MOD': 'Live only',
              REGISTER: 'Live only',
            }[k] ||
            'Traveler',
        ].join(','),
      ),
    ].join('\n') + '\n',
    { mode: 0o600, flag: 'wx' },
  );
const creds = Object.fromEntries(
  fs
    .readFileSync(csv, 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((s) => {
      const [k, email, password] = s.split(',');
      return [k, { email, password }];
    }),
);
for (const k of accounts) {
  const p = mods[k],
    air = p?.startsWith('AL');
  add('User', k, {
    firstName: 'Guest',
    lastName: k,
    email: creds[k].email,
    passwordHash: bcrypt.hashSync(creds[k].password, mode === 'check' ? 4 : 10),
    role: p
      ? air
        ? 'airline_moderator'
        : 'hotel_moderator'
      : k === 'A1'
        ? 'admin'
        : 'traveler',
    assignedProviderId: p ? String(id(p)) : null,
    airlineId: air ? id(p) : null,
    status: k === 'U3' ? 'suspended' : 'active',
    preferredCurrency: currency,
    termsAccepted: true,
    termsAcceptedAt: day(-80),
  });
}
function media(dir, src, key) {
  const filename =
    [8, 4, 4, 4, 12]
      .map((n, i) =>
        crypto
          .createHash('sha256')
          .update(key + i)
          .digest('hex')
          .slice(0, n),
      )
      .join('-') + src.slice(-4);
  const path = here + 'media/' + src;
  files.push([path, 'uploads/' + dir, filename]);
  return {
    url:
      ({
        blog: '/api/media/blog/',
        activities: '/api/itineraries/public/media/',
      }[dir] || '/api/' + dir + '/media/') + filename,
    filename,
    mimeType: src.endsWith('png') ? 'image/png' : 'image/jpeg',
    size: fs.statSync(path).size,
  };
}
const tiers = [
  [7, 100],
  [3, 50],
  [1, 20],
].map(([daysBeforeDeparture, refundPercentage]) => ({
  daysBeforeDeparture,
  refundPercentage,
}));
for (const n of [1, 2, 4]) {
  const k = 'AL' + n;
  add('Airline', k, {
    name: 'Nile Wings ' + n,
    code: ['', 'NW', 'SR', '', 'DW'][n],
    logo: media('airlines', 'logo.png', k).url,
  });
  add('AirlineCancellationPolicy', 'policy' + n, { airlineId: id(k), tiers });
}
const baggage = {
  freeBaggageAllowanceKg: 23,
  freeBaggageAllowanceBags: 1,
  extraBaggagePrice: 200,
  maxExtraBagsPerPassenger: 2,
  maxExtraBaggageWeightKg: 23,
};
for (const [n, a, b, d] of [
  [1, 'CAI', 'LXR', 5],
  [2, 'LXR', 'CAI', 9],
  [3, 'CAI', 'DXB', 6],
  [4, 'CAI', 'DXB', 5],
  [5, 'DXB', 'CAI', 10],
  [6, 'CAI', 'DXB', -9],
  [7, 'LHR', 'DXB', 12],
  [8, 'CAI', 'LHR', 15],
  [9, 'DXB', 'LHR', 11],
  [10, 'DXB', 'CAI', 5],
  [11, 'CAI', 'DXB', 8],
  [12, 'CAI', 'DXB', 5],
]) {
  const al = n === 9 ? 'AL4' : [8, 10, 11].includes(n) ? 'AL2' : 'AL1';
  const f = add('Flight', 'F' + n, {
    airlineId: id(al),
    flightNumber: rows[al].code + (100 + n),
    departureAirportId: id(a),
    arrivalAirportId: id(b),
    departureAtUtc: day(d, n === 12 ? 14 : 10),
    arrivalAtUtc: day(
      d,
      n === 12
        ? 18
        : 10 + ([1, 2].includes(n) ? 1 : [7, 8, 9].includes(n) ? 7 : 4),
    ),
    departureLocalDate: iso(day(d)),
    status: n === 6 ? 'departed' : 'scheduled',
    hasBooking: [4, 5, 6, 9].includes(n),
    cabins: ['economy', 'business'].map((category, i) => ({
      category,
      totalSeats: n === 3 ? 1 : 20,
      price: 1000 * (1 + i),
      currency,
      ...baggage,
    })),
  });
  if (n === 7)
    for (const [code, date] of [
      [a, f.departureAtUtc],
      [b, f.arrivalAtUtc],
    ])
      console.log(
        code,
        date.toISOString(),
        date.toLocaleString('en-GB', {
          timeZone: rows[code].timeZone,
          timeZoneName: 'short',
        }),
      );
}
const policy = {
  checkInTime: '14:00',
  checkOutTime: '12:00',
  houseRules: ['No smoking'],
  cancellationTiers: tiers.map((t) => ({
    daysBeforeCheckIn: t.daysBeforeDeparture,
    refundPercentage: t.refundPercentage,
  })),
};
for (const n of [1, 2, 4])
  add('Hotel', 'H' + n, {
    name: 'Nile Terrace ' + n,
    description: 'A quiet riverside hotel with breakfast and a garden.',
    address: n + ' Garden Street',
    city: n === 4 ? lux || 'UNRESOLVED' : cairo,
    country: 'Egypt',
    starRating: 4,
    photos: ['river.jpg', 'dawn.jpg', 'sand.jpg'].map(
      (x) => media('hotels', x, n + x).url,
    ),
    amenities: ['WiFi', 'Pool'],
    policy,
    moderatorId: n === 4 ? null : id('M' + (n + 2)),
    averageRating: n === 1 ? 4 : null,
    ratingCount: n === 1 ? 11 : 0,
  });
for (const n of range(12)) {
  const k = 'R' + n;
  add('Room', k, {
    hotelId: id(n <= 8 ? 'H1' : n <= 10 ? 'H2' : 'H4'),
    roomNumber: String(100 + n),
    roomType: 'double',
    description: 'Double room with river view',
    bedCount: 2,
    capacity: 2,
    pricePerNight: [0, 1000, 1500, 1200, 1300, 1100, 2000, 2000, 900][n] || 800,
    currency,
  });
  add('Availability', 'AV' + n, {
    roomId: id(k),
    bookablePeriods: [{ startDate: day(1), endDate: day(31) }],
    blockedPeriods:
      n === 5
        ? [{ startDate: day(5), endDate: day(8), reason: 'Maintenance' }]
        : [],
  });
}
function booking(k, u, status, totalPrice, data) {
  const flight = k.startsWith('F') || k === 'HOLD',
    userId = id(u),
    bookingType = flight ? 'flight' : 'hotel';
  const expired = status === 'expired',
    hold = status === 'pending_payment',
    past = status === 'completed',
    cancel = status === 'cancelled';
  const createdAt = expired
    ? new Date(Date.now() - 1500000)
    : hold
      ? new Date()
      : day(-60);
  const b = add(flight ? 'FlightBooking' : 'HotelBooking', k, {
    userId,
    status,
    totalPrice,
    currency,
    createdAt,
    bookingReference:
      (flight ? 'FL-' : 'HT-') + String(id(k)).slice(-12).toUpperCase(),
    holdExpiresAt: expired || hold ? new Date(+createdAt + 600000) : null,
    completedAt: past ? data.checkOut || data.finalArrivalAtUtc : null,
    cancelledAt: cancel ? day(-3) : null,
    ...data,
  });
  if (hold || k === 'HB3') return;
  b.policiesAcceptedAt = createdAt;
  add('PolicyAcceptance', 'accept' + k, {
    userId,
    bookingType,
    bookingId: id(k),
    acceptedAt: createdAt,
    policySnapshot: flight ? { tiers } : policy,
  });
  payments.push({ k, b, bookingType, cancel, expired });
}
for (const [n, u, f, status, slot] of [
  [1, 1, 4, 'confirmed', 0],
  [2, 1, 8, 'cancelled'],
  [3, 2, 4, 'confirmed', 1],
  [4, 6, 9, 'confirmed', 0],
  [5, 2, 5, 'confirmed', 0],
  [6, 1, 6, 'completed'],
  [7, 2, 8, 'expired'],
  [0, 7, 5, 'pending_payment', 1],
]) {
  const k = n ? 'FB' + n : 'HOLD',
    flightId = id('F' + f),
    { airlineId, flightNumber, departureAtUtc, arrivalAtUtc } = rows['F' + f],
    cabinClass = 'economy';
  booking(k, 'U' + u, status, 1000, {
    flightId,
    cabinClass,
    segments: [
      {
        flightId,
        airlineId,
        flightNumber,
        departureAtUtc,
        arrivalAtUtc,
        cabinCategory: cabinClass,
        pricePerSeat: 1000,
        currency,
        baggageSnapshot: baggage,
        cancellationPolicySnapshot: { tiers },
      },
    ],
    passengers: [
      {
        firstName: 'Guest',
        lastName: 'Traveler',
        nationality: 'EG',
        passportNumber: 'TEST000' + u,
        dateOfBirth: new Date('1995-01-01'),
        passengerType: 'adult',
      },
    ],
    finalArrivalAtUtc: arrivalAtUtc,
  });
  if (slot != null)
    add('FlightSeatClaim', 'seat' + k, {
      flightId,
      bookingId: id(k),
      slot,
      cabinClass,
      state: n ? 'booked' : 'held',
      holdExpiresAt: rows[k].holdExpiresAt,
    });
}
function stay(k, u, r, start, nights, status) {
  const roomId = id('R' + r),
    hotelId = id('H1'),
    pricePerNight = rows['R' + r].pricePerNight,
    subtotal = nights * pricePerNight;
  booking(k, u, status, subtotal, {
    hotelId,
    hotelName: rows.H1.name,
    roomIds: [roomId],
    roomAllocations: [{ roomId, adults: 1 }],
    checkIn: day(start),
    checkOut: day(start + nights),
    guests: 1,
    nights,
    priceSnapshots: [
      { roomId, roomName: String(100 + r), pricePerNight, nights, subtotal },
    ],
    cancellationPolicySnapshot: policy,
    checkInOutSnapshot: policy,
  });
  if (status === 'confirmed')
    for (let i = 0; i < nights; i++)
      add('HotelRoomNightClaim', 'night' + k + i, {
        hotelId,
        roomId,
        night: day(start + i),
        bookingId: id(k),
        state: 'booked',
      });
}
stay('HB1', 'U1', 7, -6, 2, 'completed');
stay('HB2', 'U1', 1, 20, 2, 'confirmed');
stay('HB3', 'U2', 2, 12, 1, 'expired');
stay('HB4', 'U2', 8, 5, 1, 'confirmed');
stay('HB5', 'U2', 4, 6, 1, 'confirmed');
stay('HB6', 'U1', 3, 15, 1, 'cancelled');
for (const i of range(11)) {
  const u = i === 1 ? 'U5' : 'T' + i;
  stay('past' + i, u, 2, -8 - i * 2, 1, 'completed');
  add('HotelReview', 'review' + i, {
    hotelId: id('H1'),
    userId: id(u),
    reservationId: id('past' + i),
    rating: 4,
    review: 'Quiet room and helpful staff. Visit ' + i,
    createdAt: day(-7 - i * 2),
  });
}
for (const k of ['I1', 'I2', 'I3', 'I3c', 'I4', 'I5', 'I6', 'I7']) {
  const days = range(
    k.startsWith('I3') ? 60 : k === 'I2' ? 5 : k === 'I1' ? 4 : 2,
  ).map((dayNumber) => {
    const l = dayNumber > (k === 'I4' ? 1 : 2);
    return {
      dayNumber,
      city: l ? 'Luxor' : 'Cairo',
      cityId: l ? lux : cairo,
      date: day(4 + dayNumber),
      notes: 'Walk along the Nile',
      activities:
        dayNumber > 1 && ['I4', 'I5'].includes(k)
          ? []
          : [
              {
                title: 'River walk ' + dayNumber,
                cost: k === 'I4' ? 700 : k === 'I5' ? 50 : 0,
                currency: k === 'I5' ? 'USD' : currency,
                images:
                  k === 'I2'
                    ? [
                        {
                          url: media('activities', 'river.jpg', k + dayNumber)
                            .url,
                        },
                      ]
                    : [],
              },
            ],
    };
  });
  add('Itinerary', k, {
    ownerId: id(k === 'I6' ? 'U5' : ['I7', 'I3c'].includes(k) ? 'U2' : 'U1'),
    title: 'Nile journey ' + k,
    country: 'Egypt',
    countries: ['EG'],
    originalAuthorId: k === 'I3c' ? id('U1') : undefined,
    isPublic: ['I2', 'I3', 'I6', 'I7'].includes(k),
    startDate: day(5),
    days,
    budgetEntries: (k === 'I4'
      ? [
          ['food', 500],
          ['accommodation', 2000],
          ['transportation', 300],
        ]
      : k === 'I5'
        ? [['food', 1000]]
        : k === 'I2'
          ? [['food', 200]]
          : []
    ).map(([category, amount]) => ({ category, amount, currency })),
    transportCosts: ['I2', 'I4'].includes(k)
      ? [
          {
            fromCity: 'Cairo',
            toCity: 'Luxor',
            date: day(k === 'I4' ? 6 : 7),
            transportMode: 'train',
            amount: 1000,
            currency,
          },
        ]
      : [],
  });
}
for (const i of range(16)) {
  const k = 'P' + i,
    search = i >= 4 && i <= 14,
    likes = search ? Math.min(i, 13) - 3 : i === 2 ? 1 : 0;
  add('Post', k, {
    author: id(
      search
        ? 'T' + (i - 3)
        : i === 15
          ? 'U5'
          : i === 16
            ? 'U6'
            : i === 3
              ? 'U2'
              : 'U1',
    ),
    title: (search ? 'Luxor' : 'Cairo') + ' travel notes ' + k,
    content:
      'We followed the river at sunrise and stopped for breakfast at the market. ' +
      k,
    status: i === 1 ? 'draft' : 'published',
    tags: search ? ['luxor'] : ['egypt', 'nile'],
    images:
      i <= 2
        ? ['valid.jpg', 'valid.png']
            .slice(0, i)
            .map((x) => media('blog', x, k + x))
        : [],
    likesCount: likes,
    commentsCount: i === 2 ? 4 : 0,
    createdAt: day(-i - 4),
    publishedAt: i === 1 ? undefined : day(-i - 4),
  });
  for (const j of range(likes))
    add('Like', k + 'like' + j, {
      post: id(k),
      user: id(search ? 'T' + (((i + j - 4) % 11) + 1) : 'U2'),
    });
}
for (const name of ['luxor', 'egypt', 'nile'])
  add('Tag', 'tag' + name, { name, postsCount: name === 'luxor' ? 11 : 4 });
for (const i of range(4))
  add('Comment', 'C' + i, {
    post: id('P2'),
    author: id(['', 'U2', 'T1', 'T2', 'U5'][i]),
    content: 'Thanks for the route suggestion ' + i,
  });
for (const [i, targetType, key] of [
  [1, 'post', 'P5'],
  [2, 'comment', 'C2'],
  [3, 'review', 'review2'],
  [4, 'itinerary', 'I7'],
])
  add('Report', 'REP' + i, {
    targetType,
    targetId: id(key),
    reporter: id('T' + (i + 4)),
    reason: 'Please check the accuracy of this travel advice.',
  });
for (const i of range(3))
  add('AuditLog', 'log' + i, {
    actorId: id('A1'),
    targetId: id('M' + i),
    targetType: 'moderator',
    action: 'create',
    createdAt: day(-70 + i),
  });
for (const type of [
  'BOOKING_CONFIRMED',
  'BOOKING_CANCELLED',
  'REFUND_UPDATE',
  'FLIGHT_SCHEDULE_CHANGE',
])
  add('Notification', type, {
    userId: id('U1'),
    type,
    title: type.replaceAll('_', ' '),
    message:
      'Flight update for ' +
      rows[type === 'BOOKING_CONFIRMED' ? 'FB1' : 'FB2'].bookingReference,
    isRead: false,
  });
async function validate() {
  for (const model of [models.FlightSeatClaim, models.HotelRoomNightClaim]) {
    const expiry = model.schema.indexes().filter(([key]) => key.holdExpiresAt === 1);
    assert(expiry.length === 1 && expiry[0][1].expireAfterSeconds === 0,
      model.modelName + ' requires a single TTL index. Update both booking schemas.');
  }
  for (const [key, row] of Object.entries(rows)) {
    try {
      await row.validate();
    } catch (e) {
      throw Error(key + ' ' + e.message);
    }
  }
  assert.equal(rows.F3.cabins[0].totalSeats, 1);
  assert.equal(rows.I3.days.length, 60);
  assert.equal(
    rows.I4.budgetEntries.reduce((s, b) => s + b.amount, 0) +
      rows.I4.transportCosts[0].amount +
      rows.I4.days[0].activities[0].cost,
    4500,
  );
  assert.equal(rows.FB3.totalPrice / 2, 500);
  assert.equal(rows.HB4.totalPrice / 2, 450);
  for (const model of new Set(Object.values(rows).map((r) => r.constructor))) {
    for (const [fields, options] of model.schema.indexes()) {
      if (!options.unique) continue;
      const keys = Object.values(rows)
        .filter((r) => r instanceof model)
        .map((r) => JSON.stringify(Object.keys(fields).map((k) => r.get(k))));
      assert.equal(
        new Set(keys).size,
        keys.length,
        model.modelName + ' duplicate ' + JSON.stringify(fields),
      );
    }
  }
  assert.equal(payments.filter((x) => x.b.status === 'confirmed').length, 7);
  assert.equal(rows.P13.likesCount, rows.P14.likesCount);
  assert.notEqual(+rows.P13.publishedAt, +rows.P14.publishedAt);
  console.log(
    D,
    Object.keys(rows).length,
    'documents validated including optional hold;',
    payments.length,
    'Stripe intents planned',
  );
}
async function settle(run) {
  assert(
    /^sk_test_/.test(env.STRIPE_SECRET_KEY || ''),
    'Backend Stripe test secret required',
  );
  const stripe = new (require('stripe'))(env.STRIPE_SECRET_KEY);
  // Resume interrupted runs even after Stripe's key retention window.
  const existing = new Map();
  for await (const intent of stripe.paymentIntents.list({ limit: 100 })) {
    if (intent.metadata?.run !== run) continue;
    const label = intent.metadata.seed;
    assert(!existing.has(label), 'Multiple Stripe intents for ' + label);
    existing.set(label, intent);
  }
  for (const { k, b, bookingType, cancel, expired } of payments) {
    const paymentId = id('pay' + k),
      bookingId = b._id,
      userId = b.userId,
      amount = b.totalPrice;
    const key = 'sp1-' + run + '-' + k;
    const prior = existing.get(k);
    if (prior) {
      assert(prior.metadata.bookingId === String(bookingId) &&
        prior.metadata.paymentId === String(paymentId) &&
        prior.metadata.bookingType === bookingType, 'Stripe metadata mismatch for ' + k);
      console.log('Resuming', k, prior.status);
    }
    let pi = prior ?? await stripe.paymentIntents.create(
      {
        amount: amount * 100,
        currency: 'egp',
        ...(!expired && {
          payment_method: 'pm_card_visa',
          confirm: true,
          return_url: 'http://localhost:3001/trips',
        }),
        metadata: {
          paymentId: String(paymentId),
          bookingId: String(bookingId),
          bookingType,
          seed: k,
          run,
        },
      },
      // Version the changed create payload, keeping the key stable across retries.
      { idempotencyKey: key + '-dashboard-v2' },
    );
    assert(!pi.livemode && pi.amount === amount * 100 && pi.currency === 'egp');
    if (expired && pi.status !== 'canceled') {
      assert.equal(pi.status, 'requires_payment_method');
      pi = await stripe.paymentIntents.cancel(
        pi.id,
        {},
        { idempotencyKey: key + '-cancel' },
      );
    }
    assert.equal(pi.status, expired ? 'canceled' : 'succeeded');
    if (!expired) assert.equal(pi.amount_received, amount * 100);
    add('Payment', 'pay' + k, {
      userId,
      bookingType,
      bookingId,
      amount,
      currency,
      stripePaymentIntentId: pi.id,
      status: expired ? 'cancelled' : 'succeeded',
    });
    if (!expired) b.paymentId = String(paymentId);
    if (cancel) {
      const refunds = prior
        ? (await stripe.refunds.list({ payment_intent: pi.id, limit: 2 })).data
        : [];
      assert(refunds.length <= 1, 'Multiple refunds for ' + k);
      const refund = refunds[0] ?? await stripe.refunds.create(
        { payment_intent: pi.id },
        { idempotencyKey: key + '-refund' },
      );
      assert.equal(refund.status, 'succeeded');
      assert.equal(refund.amount, amount * 100);
      add('Refund', 'refund' + k, {
        userId,
        paymentId,
        bookingType,
        bookingId,
        amount,
        currency,
        percentage: 100,
        reason: 'user_cancellation',
        status: 'refunded',
        stripeRefundId: refund.id,
      });
      b.refundAmount = amount;
      b.refundStatus = 'refunded';
    }
    console.log(k, pi.id, pi.status);
  }
}
async function main() {
  await validate();
  if (mode === 'check') return;
  const uri = env.MONGODB_URI;
  assert(
    /^mongodb(\+srv)?:\/\/[^/]+\/sp1_evaluation(\?|$)/.test(uri || ''),
    'Use a dedicated sp1_evaluation database',
  );
  await m.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10000,
  });
  const db = m.connection;
  assert.equal(db.name, 'sp1_evaluation');
  const marker = db.collection('sp1_setup'),
    state = await marker.findOne({ _id: 'baseline' });
  const types = [
    ...new Set([
      ...Object.values(rows).map((r) => r.constructor),
      models.Payment,
      models.Refund,
    ]),
  ];
  if (mode === 'seed') {
    assert(
      !state,
      'Already seeded. Use reset for the dedicated evaluation database.',
    );
    for (const c of await db.db.listCollections().toArray())
      assert(
        !(await db.collection(c.name).findOne({})),
        'Seed requires empty DB',
      );
  } else
    assert(
      state?.date === D && state?.version === 1,
      'Missing baseline or wrong date',
    );
  if (mode === 'inactive' || mode === 'lock') {
    const lock = mode === 'lock';
    const result = await models.User.updateOne(
      lock
        ? { _id: id('U4') }
        : {
            _id: id('U2'),
            refreshTokenHash: { $type: 'string' },
            refreshTokenExpiresAt: { $gt: new Date() },
          },
      {
        $set: lock
          ? {
              failedLoginAttempts: 5,
              lockedUntil: new Date(Date.now() + 900000),
            }
          : { lastActivityAt: new Date(Date.now() - 1860000) },
      },
    );
    assert.equal(
      result.matchedCount,
      1,
      'Log in as U2 first and leave that tab idle',
    );
    console.log(mode, 'applied');
    return;
  }
  if (mode === 'hold') {
    await db.transaction(async (session) => {
      assert(
        await models.Flight.exists({
          _id: id('F5'),
          status: 'scheduled',
          departureAtUtc: { $gt: new Date() },
        }).session(session),
      );
      const old = await models.FlightBooking.findById(id('HOLD')).session(
        session,
      );
      assert(
        !old ||
          (['expired', 'pending_payment'].includes(old.status) &&
            !old.paymentId),
      );
      const expires = new Date(Date.now() + 600000);
      for (const r of [rows.HOLD, rows.seatHOLD]) {
        r.holdExpiresAt = expires;
        await r.constructor.replaceOne({ _id: r._id }, r.toObject(), {
          session,
          upsert: true,
        });
      }
    });
    console.log('F5 held for U7 for ten minutes');
    return;
  }
  if (mode === 'verify') {
    assert(/^sk_test_/.test(env.STRIPE_SECRET_KEY || ''));
    const stripe = new (require('stripe'))(env.STRIPE_SECRET_KEY);
    for (const model of types) {
      const wanted = Object.entries(rows)
        .filter(
          ([key, row]) =>
            row instanceof model && !['HOLD', 'seatHOLD'].includes(key),
        )
        .map(([, r]) => r._id);
      assert.equal(
        await model.countDocuments({ _id: { $in: wanted } }),
        wanted.length,
        model.modelName,
      );
    }
    for (const k of accounts) {
      const user = await models.User.findById(id(k)).select('+passwordHash');
      assert(
        user.email === creds[k].email &&
          (await bcrypt.compare(creds[k].password, user.passwordHash)),
        k,
      );
    }
    for (const { k, b, cancel, expired } of payments) {
      const stored = await b.constructor.findById(b._id);
      const pay = await models.Payment.findById(id('pay' + k));
      assert(
        pay &&
          pay.bookingId.equals(b._id) &&
          stored.status === b.status &&
          stored.totalPrice === b.totalPrice,
        k,
      );
      const pi = await stripe.paymentIntents.retrieve(
        pay.stripePaymentIntentId,
        { expand: ['latest_charge'] },
      );
      assert(
        !pi.livemode &&
          pi.metadata.run === state.run &&
          pi.currency === 'egp' &&
          pi.amount === b.totalPrice * 100,
        k,
      );
      assert.equal(pi.status, expired ? 'canceled' : 'succeeded');
      if (!expired)
        assert.equal(
          pi.latest_charge.amount_refunded,
          cancel ? pi.amount : 0,
          k,
        );
    }
    console.log(
      'Baseline IDs, credentials, booking totals and Stripe evidence verified',
    );
    return;
  }
  if (mode === 'fx-stale') {
    const cache = db.collection('exchange_rate_cache');
    const today = iso(new Date());
    const latest = await cache.findOne({ _id: today });
    assert(latest, 'Run fx first');
    await db.transaction(async (session) => {
      await cache.updateOne(
        { _id: iso(new Date(Date.now() - 86400000)) },
        { $setOnInsert: { data: latest.data } },
        { upsert: true, session },
      );
      await cache.deleteOne({ _id: today }, { session });
    });
    console.log('Cache key expired, original provider rate date retained');
    return;
  }
  if (mode === 'fx') {
    const {
      ExchangeRateService,
    } = require('../../src/itineraries/services/exchange-rate.service');
    const rates = await new ExchangeRateService(
      { get: (key) => env[key] },
      db,
    ).getLatestRates('USD');
    assert(
      rates.rates.EGP > 0 &&
        rates.rates.USD === 1 &&
        (await db
          .collection('exchange_rate_cache')
          .findOne({ _id: iso(new Date()) })),
    );
    console.log('FX cache populated', rates.date);
    return;
  }
  assert.equal(env.PLATFORM_CURRENCY, 'EGP');
  // A previous seed may have created a plain index before failing with code 85.
  if (mode === 'seed' && db.name === 'sp1_evaluation' && !state) {
    for (const model of [models.FlightSeatClaim, models.HotelRoomNightClaim]) {
      const name = model.collection.name;
      if (!(await db.db.listCollections({ name }).hasNext())) continue;
      const collection = db.db.collection(name);
      const indexes = await collection.listIndexes().toArray();
      const plain = indexes.find(i => i.name === 'holdExpiresAt_1' &&
        i.key.holdExpiresAt === 1 && Object.keys(i.key).length === 1 &&
        Object.keys(i).every(k => ['v', 'key', 'name', 'ns'].includes(k)));
      if (plain) {
        assert(!(await collection.findOne({})), 'Claim collection must be empty');
        await collection.dropIndex(plain.name);
        console.log('Replacing plain expiry index on', name);
      }
    }
  }
  for (const model of types) {
    try { await model.createIndexes(); }
    catch (error) { console.error('Index creation failed on', model.modelName); throw error; }
  }
  const run = crypto
    .createHash('sha256')
    .update(
      D +
        ':' +
        (state?.run || 'initial') +
        ':' +
        uri.split('@').pop().split('?')[0],
    )
    .digest('hex')
    .slice(0, 32);
  for (const [src, dir, name] of files) {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(src, dir + '/' + name);
  }
  await settle(run);
  await validate();
  delete rows.HOLD;
  delete rows.seatHOLD;
  await db.transaction(async (session) => {
    if (state) {
      const result = await marker.deleteOne(
        { _id: 'baseline', run: state.run },
        { session },
      );
      assert.equal(result.deletedCount, 1);
    }
    await marker.insertOne(
      { _id: 'baseline', version: 1, date: D, run },
      { session },
    );
    for (const model of types) {
      if (state) await model.deleteMany({}, { session });
      const docs = Object.values(rows)
        .filter((r) => r instanceof model)
        .map((r) => r.toObject());
      await model.insertMany(docs, { session, ordered: true });
      assert.equal(
        await model.countDocuments({}).session(session),
        docs.length,
      );
    }
  });
  console.log('Baseline committed. Run fx and prepare sessions.');
}
main()
  .catch((e) => {
    if (e.requestId) console.error('Stripe request', e.requestId, e.param || '');
    console.error(
      e.name,
      e.type || '',
      e.code || '',
      e.name === 'AssertionError'
        ? e.message
        : 'Check the backend configuration and service logs.',
    );
    process.exitCode = 1;
  })
  .finally(() => m.disconnect());
