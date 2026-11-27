import { createHash } from 'node:crypto';
import { query } from '../../../../db';
import { checkPassword, createSession, sameOrigin, sessionCookie } from '../../../../lib/auth';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  try {
    const body = await req.json() as { password?: unknown };
    if (typeof body.password !== 'string' || body.password.length > 1024) return Response.json({ error: 'Enter your organizer password.' }, { status: 400 });
    const ip = process.env.VERCEL ? req.headers.get('x-vercel-forwarded-for') || 'unknown' : 'local';
    const bucket = createHash('sha256').update(ip).digest('hex');
    // Database-backed limits work across concurrent serverless instances.
    for (const [name, limit] of [[bucket, 10], ['global', 100]] as const) {
      const result = await query<{ attempts: number }>(`INSERT INTO login_attempts(bucket, attempts, reset_at) VALUES($1,1,NOW()+INTERVAL '15 minutes')
        ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN login_attempts.reset_at<NOW() THEN 1 ELSE login_attempts.attempts+1 END,
        reset_at=CASE WHEN login_attempts.reset_at<NOW() THEN NOW()+INTERVAL '15 minutes' ELSE login_attempts.reset_at END RETURNING attempts`, [name]);
      if (result.rows[0].attempts > limit) return Response.json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' }, { status: 429, headers: { 'Retry-After': '900' } });
    }
    if (!await checkPassword(body.password)) return Response.json({ error: 'Incorrect organizer password.' }, { status: 401 });
    const token = await createSession();
    await query('DELETE FROM login_attempts WHERE bucket=$1 OR reset_at<NOW()', [bucket]);
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': sessionCookie(token), 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Organizer login failed:', error instanceof Error ? error.name : 'Unknown error');
    return Response.json({ error: 'Sign-in is unavailable. Ask the organizer to check the deployment configuration.' }, { status: 503 });
  }
}
