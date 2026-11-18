const path = require("node:path");
const { createRequire } = require("node:module");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const dns = require("node:dns");

const localRequire = createRequire(path.join(process.cwd(), "package.json"));
localRequire("reflect-metadata");
const mongoose = localRequire("mongoose");
const { HotelSchema } = localRequire("./dist/hotels/schemas/hotel.schema.js");
const { HotelBookingSchema } = localRequire("./dist/hotel-bookings/schemas/hotel-booking.schema.js");
const { HotelReviewSchema } = localRequire("./dist/hotels/schemas/hotel-review.schema.js");

const tag = randomUUID().replaceAll("-", "");
const password = `Test9!${tag}`;
const base = "http://localhost:3000/api";
const accounts = [];
const records = [];
let connection;

async function api(method, route, body, cookie = "", expected = 200) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });

  assert.equal(response.status, expected,
    `${method} ${route}: expected ${expected}, received ${response.status}`);

  const data = await response.json();
  const cookies = response.headers.getSetCookie()
    .map(value => value.split(";")[0]).join("; ");

  console.log(`PASS ${method} ${route} (HTTP ${response.status})`);
  return { data, cookies };
}

async function account(label) {
  const email = `task1-display-${label.toLowerCase()}-${tag}@example.test`;
  const result = await api("POST", "/auth/register", {
    firstName: "Visible",
    lastName: label,
    email,
    password,
    acceptTerms: true
  }, "", 201);

  const user = {
    id: new mongoose.Types.ObjectId(result.data.user.id),
    email
  };
  accounts.push(user);

  assert.ok(await connection.collection("users").findOne({
    _id: user.id, email
  }), "The .env database does not match the running server.");

  const login = await api("POST", "/auth/login", { email, password });
  user.cookie = login.cookies;
  return user;
}

async function insert(Model, data) {
  const document = new Model(data);
  await document.validate();
  const collection = Model.collection.name;
  records.push({ collection, id: document._id });
  await connection.collection(collection).insertOne(document.toObject());
  return document;
}

async function main() {
  process.loadEnvFile(path.join(process.cwd(), ".env"));
  dns.setServers(["8.8.8.8"]);

  connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000
  }).asPromise();

  const Hotel = connection.model("Hotel", HotelSchema);
  const Booking = connection.model("HotelBooking", HotelBookingSchema);
  const Review = connection.model("HotelReview", HotelReviewSchema);

  const author = await account("Commenter");
  const publisher = await account("Publisher");

  const post = await api("POST", "/posts", {
    title: `Task1 display ${tag}`,
    content: "Disposable post belonging to a different test account.",
    status: "published"
  }, publisher.cookie, 201);

  const postId = new mongoose.Types.ObjectId(post.data._id);
  records.push({ collection: "posts", id: postId });

  const comment = await api("POST", `/posts/${postId}/comments`, {
    content: "This comment should remain after its author deactivates."
  }, author.cookie, 201);

  const commentId = new mongoose.Types.ObjectId(comment.data._id);
  records.push({ collection: "comments", id: commentId });

  const hotel = await insert(Hotel, {
    name: `Task1 display hotel ${tag}`,
    description: "Disposable review-display fixture.",
    address: "Test address",
    city: "Cairo",
    country: "Egypt",
    starRating: 3,
    isActive: true,
    policy: {
      checkInTime: "15:00",
      checkOutTime: "11:00",
      cancellationTiers: [],
      houseRules: []
    }
  });

  const roomId = new mongoose.Types.ObjectId();
  const booking = await insert(Booking, {
    userId: author.id,
    hotelId: hotel._id,
    hotelName: hotel.name,
    roomIds: [roomId],
    roomAllocations: [{ roomId, adults: 1, childAges: [] }],
    checkIn: new Date(Date.now() - 4 * 86400000),
    checkOut: new Date(Date.now() - 3 * 86400000),
    guests: 1,
    nights: 1,
    totalPrice: 100,
    currency: "EGP",
    priceSnapshots: [{
      roomId, roomName: "Fixture",
      pricePerNight: 100, nights: 1, subtotal: 100
    }],
    bookingReference: `TASK1-DISPLAY-${tag}`,
    status: "completed"
  });

  const review = await insert(Review, {
    hotelId: hotel._id,
    userId: author.id,
    reservationId: booking._id,
    rating: 4,
    review: "This review should remain after its author deactivates."
  });

  let comments = await api("GET", `/posts/${postId}/comments`);
  let displayedComment = comments.data.data.find(
    row => String(row._id) === String(commentId)
  );
  assert.ok(displayedComment, "Test comment missing.");
  assert.equal(displayedComment.author.firstName, "Visible");

  let reviews = await api("GET", `/hotels/${hotel._id}/reviews`);
  let displayedReview = reviews.data.data.find(
    row => String(row._id) === String(review._id)
  );
  assert.ok(displayedReview, "Test review missing.");
  assert.equal(displayedReview.authorName, "Visible Commenter");
  console.log("PASS active author names appear correctly");

  await api("DELETE", "/users/me", { confirmed: true }, author.cookie);

  await api("GET", `/posts/${postId}`);
  comments = await api("GET", `/posts/${postId}/comments`);
  displayedComment = comments.data.data.find(
    row => String(row._id) === String(commentId)
  );

  assert.ok(displayedComment, "Deactivation removed the comment.");
  assert.equal(displayedComment.author.name, "Deleted user");
  assert.equal(
    displayedComment.content,
    "This comment should remain after its author deactivates."
  );
  console.log("PASS comment remains and its author displays as Deleted user");

  reviews = await api("GET", `/hotels/${hotel._id}/reviews`);
  displayedReview = reviews.data.data.find(
    row => String(row._id) === String(review._id)
  );

  assert.ok(displayedReview, "Deactivation removed the review.");
  assert.equal(displayedReview.authorName, "Deleted user");
  assert.equal(displayedReview.rating, 4);
  assert.equal(
    displayedReview.review,
    "This review should remain after its author deactivates."
  );
  console.log("PASS review remains and its author displays as Deleted user");
  console.log("ALL TASK 1 DELETED-USER DISPLAY CHECKS PASSED");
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
        for (const record of [...records].reverse()) {
          await connection.collection(record.collection).deleteOne({
            _id: record.id
          });
        }
        for (const user of accounts) {
          await connection.collection("users").updateOne(
            { _id: user.id, email: user.email },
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
        }
        console.log("Cleanup finished: test records removed and test accounts deactivated.");
      } catch {
        console.error("Cleanup incomplete. Disposable account IDs:",
          accounts.map(user => String(user.id)).join(", "));
        process.exitCode = 1;
      } finally {
        await connection.close();
      }
    }
  }
})();
