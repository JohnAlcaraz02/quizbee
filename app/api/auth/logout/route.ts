import { sameOrigin, sessionCookie } from '../../../../lib/auth';
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': sessionCookie('', 0), 'Cache-Control': 'no-store' } });
}
