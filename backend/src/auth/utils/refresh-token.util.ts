import { randomBytes, createHash } from 'node:crypto';

/**
 * Generate a cryptographically secure random refresh token.
 */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Hash a refresh token using SHA-256 before storing it.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}