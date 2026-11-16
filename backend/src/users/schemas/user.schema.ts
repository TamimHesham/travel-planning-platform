import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

export enum UserRole {
  TRAVELER = 'traveler',
  ADMIN = 'admin',
  HOTEL_MODERATOR = 'hotel_moderator',
  AIRLINE_MODERATOR = 'airline_moderator',
  MODERATOR = 'moderator',
}

export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  DELETED = 'deleted',
}

@Schema({ timestamps: true })
export class User {
  @Prop({ type: Number, default: 0, select: false })
  bookingFence: number;
  @Prop({ required: true, trim: true })
  firstName: string;

  @Prop({ required: true, trim: true })
  lastName: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({
    type: String,
    enum: UserRole,
    default: UserRole.TRAVELER,
  })
  role: UserRole;

  // Provider assigned to this moderator
  @Prop({
    type: String,
    default: null,
  })
  assignedProviderId: string | null;

  @Prop({
    type: String,
    enum: UserStatus,
    default: UserStatus.ACTIVE,
  })
  status: UserStatus;

  @Prop({ default: false })
  termsAccepted: boolean;

  @Prop({ type: Date })
  termsAcceptedAt?: Date;

  // Profile information
  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  phoneNumber: string;

  @Prop({
    type: String,
    uppercase: true,
    trim: true,
    default: 'EGP',
  })
  preferredCurrency: string;

  // Login security
  @Prop({ default: 0 })
  failedLoginAttempts: number;

  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  @Prop({ default: 0 })
  tokenVersion: number;

  // Mandatory password change
  @Prop({ default: false })
  mustChangePassword: boolean;

  // Password recovery
  @Prop({
    type: String,
    select: false,
  })
  passwordResetTokenHash?: string;

  @Prop({
    type: Date,
    select: false,
  })
  passwordResetExpiresAt?: Date;

  // Refresh-token security
  @Prop({
    type: String,
    select: false,
  })
  refreshTokenHash?: string;

  @Prop({
    type: Date,
    select: false,
  })
  refreshTokenExpiresAt?: Date;

  // Session inactivity tracking
  @Prop({
    type: Date,
    select: false,
  })
  lastActivityAt?: Date;

  @Prop({
    type: Types.ObjectId,
    ref: 'Airline',
    default: null,
  })
  airlineId: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);