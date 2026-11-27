import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';
const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = 'quizbee_session';
export const SESSION_SECONDS = 12 * 60 * 60;
export function organizerId() { return process.env.ADMIN_USER_ID || 'organizer'; }
function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('Configure a SESSION_SECRET of at least 32 characters.');
  return new TextEncoder().encode(value);
}
function credentialVersion() { return createHash('sha256').update(process.env.ADMIN_PASSWORD_HASH || '').digest('hex'); }
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `scrypt:${salt}:${derived.toString('hex')}`;
}
export async function checkPassword(password: string) {
  const stored = process.env.ADMIN_PASSWORD_HASH;
  if (!stored) throw new Error('Organizer login is not configured.');
  const [scheme, salt, expected] = stored.split(':');
  if (scheme !== 'scrypt' || !/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{128}$/.test(expected || '')) throw new Error('Invalid organizer password configuration.');
  const derived = await scrypt(password, salt, 64) as Buffer;
  return timingSafeEqual(derived, Buffer.from(expected, 'hex'));
}
export async function createSession() {
  return new SignJWT({ credentialVersion: credentialVersion() }).setProtectedHeader({ alg: 'HS256' }).setSubject(organizerId()).setIssuer('quizbee').setAudience('quizbee-organizer').setIssuedAt().setExpirationTime(`${SESSION_SECONDS}s`).sign(secret());
}
export async function getOrganizer(req: Request): Promise<string | null> {
  const raw = req.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(SESSION_COOKIE + '='))?.slice(SESSION_COOKIE.length + 1);
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, secret(), { algorithms: ['HS256'], issuer: 'quizbee', audience: 'quizbee-organizer' });
    return payload.sub === organizerId() && payload.credentialVersion === credentialVersion() ? payload.sub : null;
  } catch { return null; }
}
export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = req.headers.get('host') || new URL(req.url).host;
    return parsed.host === host && (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && ['localhost','127.0.0.1'].includes(parsed.hostname)));
  } catch { return false; }
}
export function sessionCookie(value: string, maxAge = SESSION_SECONDS) {
  return `${SESSION_COOKIE}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}
