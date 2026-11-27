import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {SignJWT} from 'jose';
import {hashPassword,checkPassword,createSession,getOrganizer,sessionCookie,sameOrigin} from '../lib/auth.ts';
test('organizer authentication rejects forged headers, invalid cookies, expiry, and rotated credentials',async()=>{
 process.env.SESSION_SECRET=randomBytes(32).toString('hex');process.env.ADMIN_PASSWORD_HASH=await hashPassword('test-only-password-123');
 assert.equal(await checkPassword('wrong'),false);assert.equal(await checkPassword('test-only-password-123'),true);
 const req=token=>new Request('https://quizbee.example/api/event',{headers:{cookie:sessionCookie(token),'oai-authenticated-user-id':'organizer'}});
 assert.equal(await getOrganizer(new Request('https://quizbee.example/api/event',{headers:{'oai-authenticated-user-id':'organizer'}})),null);
 const token=await createSession();assert.equal(await getOrganizer(req(token)),'organizer');assert.equal(await getOrganizer(req(token+'x')),null);
 const expired=await new SignJWT({credentialVersion:createHash('sha256').update(process.env.ADMIN_PASSWORD_HASH).digest('hex')}).setProtectedHeader({alg:'HS256'}).setSubject('organizer').setIssuer('quizbee').setAudience('quizbee-organizer').setExpirationTime(Math.floor(Date.now()/1000)-10).setIssuedAt().sign(new TextEncoder().encode(process.env.SESSION_SECRET));assert.equal(await getOrganizer(req(expired)),null);
 process.env.ADMIN_PASSWORD_HASH=await hashPassword('new-test-password-123');assert.equal(await getOrganizer(req(token)),null);
 assert.equal(sameOrigin(new Request('https://quizbee.example/api/auth/login',{headers:{origin:'https://evil.example'}})),false);
 assert.equal(sameOrigin(new Request('https://quizbee.example/api/auth/login',{headers:{origin:'https://quizbee.example'}})),true);
});
