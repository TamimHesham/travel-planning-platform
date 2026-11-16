import 'dotenv/config';
import mongoose from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as dns from 'node:dns';

import {
  User,
  UserSchema,
  UserRole,
  UserStatus,
} from '../src/users/schemas/user.schema';

async function seedAdmin() {
    dns.setServers(['8.8.8.8']);
  const mongoUri = process.env.MONGODB_URI;
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!mongoUri || !adminEmail || !adminPassword) {
    throw new Error(
      'MONGODB_URI, ADMIN_EMAIL, and ADMIN_PASSWORD must be configured',
    );
  }

  if (
    adminPassword.length < 12 ||
    !/[A-Za-z]/.test(adminPassword) ||
    !/[0-9]/.test(adminPassword)
  ) {
    throw new Error(
      'Admin password must contain at least 12 characters, one letter, and one number',
    );
  }

  const normalizedEmail = adminEmail.toLowerCase().trim();

  try {
    await mongoose.connect(mongoUri);

    console.log('Connected to MongoDB');

    const UserModel = mongoose.model(User.name, UserSchema);

    // Never promote an existing traveler account automatically.
    const existingUser = await UserModel.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      console.log(
        'An account with this email already exists. No changes made.',
      );
      return;
    }

    // Only bootstrap an admin if none exists.
    const existingAdmin = await UserModel.exists({
      role: UserRole.ADMIN,
    });

    if (existingAdmin) {
      console.log(
        'An administrator already exists. No changes made.',
      );
      return;
    }

    const passwordHash = await bcrypt.hash(adminPassword, 12);

    await UserModel.create({
      firstName: 'System',
      lastName: 'Administrator',
      email: normalizedEmail,
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      termsAccepted: true,
      termsAcceptedAt: new Date(),
      tokenVersion: 0,
    });

    console.log('Administrator account created successfully');
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((error) => {
  console.error('Admin seed failed:', error.message);
  process.exitCode = 1;
});