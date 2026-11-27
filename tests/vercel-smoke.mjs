// Isolated integration fixture: never connects to Vercel or a real competition DB.
import {PGlite} from '@electric-sql/pglite';
import {PGLiteSocketServer} from '@electric-sql/pglite-socket';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {hashPassword} from '../lib/auth.ts';
const db=await PGlite.create();await db.exec(await readFile(new URL('../db/migrations/001_initial.sql',import.meta.url),'utf8'));
const socket=new PGLiteSocketServer({db,host:'127.0.0.1',port:55439});await socket.start();
const password=randomBytes(24).toString('hex');const base='http://127.0.0.1:3139';
const env={...process.env,DATABASE_URL:'postgresql://postgres:postgres@127.0.0.1:55439/postgres',DATABASE_URL_POOLED:'',POSTGRES_URL:'',ADMIN_USER_ID:'organizer',ADMIN_PASSWORD_HASH:await hashPassword(password),SESSION_SECRET:randomBytes(32).toString('hex'),TEST_ORGANIZER_PASSWORD:password,TEST_URL:base};
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3139'],{env,stdio:['ignore','ignore','pipe']});
let errors='';app.stderr.on('data',b=>errors+=b.toString());
try {
 let ready=false;for(let i=0;i<50;i++){try{const r=await fetch(base+'/login');if(r.ok){ready=true;break}}catch{}await wait(200)}assert.ok(ready,errors);
 assert.equal((await fetch(base+'/api/event',{headers:{'oai-authenticated-user-id':'organizer',Cookie:'__sites_local_auth=1'}})).status,401);
 const smoke=spawn(process.execPath,['tests/api-smoke.mjs'],{env,stdio:'inherit'});const code=await new Promise(resolve=>smoke.on('exit',resolve));assert.equal(code,0);
 for(let i=0;i<11;i++){
 const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({password:'wrong'})});assert.equal(r.status,i<10?401:429);
 }
 console.log('Vercel runtime smoke passed: production server, Postgres driver, organizer login, forged-header rejection, tournament flow, and rate limiting.');
} finally {app.kill('SIGTERM');await new Promise(resolve=>app.once('exit',resolve));await socket.stop();await db.close();}
