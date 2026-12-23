import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const STABLE_FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(
    [
      process.env.SQL_HOST || 'localhost',
      process.env.SQL_USER || 'postgres',
      process.env.SQL_DB_NAME || 'wedding',
      process.env.SQL_PASSWORD || 'local',
      process.env.FIREBASE_PROJECT_ID || 'wedding-portal',
      process.env.ADMIN_PASSCODE || 'default',
      'wedding-portal-session-secret-v1',
    ].join(':')
  )
  .digest('hex');

function getSessionSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || STABLE_FALLBACK_SECRET;
}

export function getAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE || 'admin123';
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasscode(candidate: string, storedHash: string | null): boolean {
  if (!storedHash) {
    const fallback = getAdminPasscode();
    const a = Buffer.from(candidate);
    const b = Buffer.from(fallback);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(candidate, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function isRecoverySecretConfigured(storedHash: string | null): boolean {
  return Boolean(storedHash || process.env.ADMIN_RECOVERY_SECRET?.trim());
}

export function verifyRecoverySecret(candidate: string, storedHash: string | null): boolean {
  const cleanCandidate = candidate.trim();
  if (!cleanCandidate) return false;

  if (storedHash) {
    const parts = storedHash.split('$');
    if (parts.length === 3 && parts[0] === 'scrypt') {
      const [, salt, expectedHex] = parts;
      const derived = crypto.scryptSync(cleanCandidate, salt, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
        return true;
      }
    }
  }

  const envSecret = process.env.ADMIN_RECOVERY_SECRET?.trim();
  if (envSecret) {
    const a = Buffer.from(cleanCandidate);
    const b = Buffer.from(envSecret);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  return false;
}

export function createOrganizerToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'organizer',
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24, // 24 hours
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `org.${payload}.${sig}`;
}

export function verifyOrganizerToken(token: string): boolean {
  if (!token.startsWith('org.')) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'organizer' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export interface VerifiedGuestPrincipal {
  guestId: number;
  fullName: string;
  isDeveloper: boolean;
  isMonika?: boolean;
  sid?: string;
}

export function createGuestToken(
  guestId: number,
  fullName: string,
  isDeveloper = false,
  options?: { isMonika?: boolean; sid?: string }
): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'guest',
      guestId,
      fullName,
      isDeveloper: Boolean(isDeveloper),
      isMonika: Boolean(options?.isMonika),
      sid: options?.sid || undefined,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 365, // 365 days long-lived session
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `gst.${payload}.${sig}`;
}

export function verifyGuestToken(token: string): VerifiedGuestPrincipal | null {
  if (!token || !token.startsWith('gst.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      guestId?: unknown;
      fullName?: unknown;
      isDeveloper?: unknown;
      isMonika?: unknown;
      sid?: unknown;
      exp?: unknown;
    };
    if (
      decoded.role === 'guest' &&
      typeof decoded.guestId === 'number' &&
      Number.isInteger(decoded.guestId) &&
      decoded.guestId > 0 &&
      typeof decoded.fullName === 'string' &&
      decoded.fullName.trim().length > 0 &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    ) {
      return {
        guestId: decoded.guestId,
        fullName: decoded.fullName.trim(),
        isDeveloper: Boolean(decoded.isDeveloper),
        isMonika: Boolean(decoded.isMonika),
        sid: typeof decoded.sid === 'string' ? decoded.sid : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hashImageDigest(imageData: string): string {
  return crypto.createHash('sha256').update(imageData).digest('hex');
}

export function createGuardianScanToken(
  imageDigest: string,
  category: string,
  reason: string
): string {
  const payload = Buffer.from(
    JSON.stringify({
      kind: 'guardian-ready',
      digest: imageDigest,
      category,
      reason,
      exp: Date.now() + 1000 * 60 * 30, // 30 minutes
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `grd.${payload}.${sig}`;
}

export function verifyGuardianScanToken(
  token: string,
  expectedDigest: string
): { category: string; reason: string } | null {
  if (!token || !token.startsWith('grd.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      kind?: string;
      digest?: string;
      category?: string;
      reason?: string;
      exp?: number;
    };
    if (
      decoded.kind === 'guardian-ready' &&
      decoded.digest === expectedDigest &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    ) {
      return {
        category: typeof decoded.category === 'string' ? decoded.category : 'general',
        reason:
          typeof decoded.reason === 'string'
            ? decoded.reason
            : 'Passed safety screening and cleared for posting.',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface VerifiedAdminPrincipal {
  method: 'passcode';
  uid: string;
  email: string;
}

export async function verifyAdminToken(token: string): Promise<VerifiedAdminPrincipal | null> {
  if (!token) return null;

  if (verifyOrganizerToken(token)) {
    return {
      method: 'passcode',
      uid: 'organizer-passcode',
      email: 'organizer@claraandjulian.wedding',
    };
  }

  return null;
}

export interface AuthRequest extends Request {
  admin?: VerifiedAdminPrincipal;
}

export const requireAdminAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing admin credentials' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const principal = await verifyAdminToken(token);
  if (!principal) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired admin credentials' });
  }

  req.admin = principal;
  return next();
};
