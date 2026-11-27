import { env } from 'cloudflare:workers';
import { applyAction, type Competition } from '../../../lib/scoring';
export const dynamic='force-dynamic';
const response=(x:unknown,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const token=()=>crypto.randomUUID()+crypto.randomUUID();
export async function GET(req:Request){
 const user=req.headers.get('oai-authenticated-user-id');const id=new URL(req.url).searchParams.get('id');
 if(!id){if(!user)return response({error:'Sign in to manage competitions.'},401);const rows=await env.DB!.prepare('SELECT id,title FROM events WHERE owner=? ORDER BY rowid DESC LIMIT 30').bind(user).all();return response({events:rows.results})}
 const row=await env.DB!.prepare('SELECT * FROM events WHERE id=?').bind(id).first<any>();if(!row)return response({error:'Competition not found.'},404);
 const s:Competition=JSON.parse(row.data);const key=req.headers.get('x-judge-key');const team=key?s.teams.find(t=>t.keyHash):null;const h=key?await hash(key):'';const teamId=team?s.teams.find(t=>t.keyHash===h)?.id:undefined;
 const admin=!!user&&row.owner===user;
 return response({id,title:row.title,...s,teams:s.teams.map(({keyHash,...t})=>t),audit:admin?s.audit:[],admin,teamId:teamId||null,revision:row.revision});
}
export async function POST(req:Request){
 try{
 if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return response({error:'Invalid request origin.'},403);
 const b=await req.json() as any;const user=req.headers.get('oai-authenticated-user-id');
 if(b.action==='create'){
  if(!user)return response({error:'Sign in to create a competition.'},401);
  if(typeof b.title!=='string'||!b.title.trim()||b.title.length>100||!Array.isArray(b.names)||b.names.length<2||b.names.length>30||b.names.some((x:any)=>typeof x!=='string'||!x.trim()||x.length>60)||new Set(b.names.map((x:string)=>x.trim().toLowerCase())).size!==b.names.length)return response({error:'Enter a title and 2–30 unique team names.'},400);
  if(!Array.isArray(b.rounds)||b.rounds.length<1||b.rounds.length>8||b.rounds.some((r:any)=>typeof r.name!=='string'||!r.name.trim()||r.name.length>40||!Number.isInteger(r.count)||r.count<1||r.count>30||!Number.isInteger(r.points)||r.points<1||r.points>100))return response({error:'Each round needs a name, 1–30 questions, and 1–100 points.'},400);
  const id=crypto.randomUUID();const keys:Record<string,string>={};
  const teams=await Promise.all(b.names.map(async(name:string)=>{const tid=crypto.randomUUID();keys[tid]=token();return{id:tid,name:name.trim(),keyHash:await hash(keys[tid])}}));
  const s:Competition={teams,questions:b.rounds.flatMap((r:any)=>Array.from({length:r.count},(_,i)=>({round:r.name.trim(),number:i+1,points:r.points}))),current:0,open:false,finished:false,scores:{},audit:[{at:new Date().toISOString(),message:'Competition created'}]};
  await env.DB!.prepare('INSERT INTO events(id,owner,title,data,revision) VALUES(?,?,?,?,0)').bind(id,user,b.title.trim(),JSON.stringify(s)).run();return response({id,keys});
 }
 if(typeof b.id!=='string')return response({error:'Missing competition.'},400);
 const key=req.headers.get('x-judge-key');const h=key?await hash(key):'';
 for(let attempt=0;attempt<6;attempt++){
  const row=await env.DB!.prepare('SELECT * FROM events WHERE id=?').bind(b.id).first<any>();if(!row)return response({error:'Competition not found.'},404);
  const s:Competition=JSON.parse(row.data);const admin=!!user&&row.owner===user;
  const teamId=key?s.teams.find(t=>t.keyHash===h)?.id:undefined;
  let keys:Record<string,string>|undefined;
  if(b.action==='rotate'){
   if(!admin)return response({error:'Administrator access required.'},403);keys={};for(const t of s.teams){keys[t.id]=token();t.keyHash=await hash(keys[t.id])}s.audit.push({at:new Date().toISOString(),message:'Judge links regenerated. Previous links revoked.'});
  }else{try{applyAction(s,b,{admin,teamId})}catch(e){return response({error:(e as Error).message},409)}}
  const updated=await env.DB!.prepare('UPDATE events SET data=?, revision=revision+1 WHERE id=? AND revision=?').bind(JSON.stringify(s),b.id,row.revision).run();
  if(updated.meta.changes===1)return response({ok:true,keys});
 }
 return response({error:'Scores are updating. Please try again.'},409);
 }catch(e){console.error(e);return response({error:'Unable to save. Check your connection and try again.'},500)}
}
