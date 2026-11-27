import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('Postgres schema preserves events and revisions prevent lost writes',async()=>{
 const db=await PGlite.create();try{
 const sql=await readFile(new URL('../db/migrations/001_initial.sql',import.meta.url),'utf8');await db.exec(sql);
 await db.query('INSERT INTO events(id,owner,title,data) VALUES($1,$2,$3,$4)',['event','organizer','Test','{}']);await db.exec(sql);
 assert.equal((await db.query('SELECT count(*)::int AS count FROM events')).rows[0].count,1);
 const update='UPDATE events SET data=$1,revision=revision+1 WHERE id=$2 AND revision=$3 RETURNING revision';
 const outcomes=await Promise.all([db.query(update,['{"a":1}','event',0]),db.query(update,['{"b":1}','event',0])]);
 assert.equal(outcomes.filter(r=>r.rows.length===1).length,1);
 assert.equal((await db.query('SELECT revision FROM events WHERE id=$1',['event'])).rows[0].revision,1);
 }finally{await db.close()}
});
