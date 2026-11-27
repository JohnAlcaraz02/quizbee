export type Result = 'correct'|'incorrect'|'unanswered';
export type Team = {id:string;name:string;keyHash:string};
export type Question = {round:string;number:number;points:number};
export type Entry = {result:Result;at:string};
export type Competition = {teams:Team[];questions:Question[];current:number;open:boolean;finished:boolean;scores:Record<string,Record<string,Entry>>;audit:{at:string;message:string}[]};
export function applyAction(s:Competition,b:any,actor:{admin:boolean;teamId?:string}) {
 const q=s.questions[s.current]; const at=new Date().toISOString();
 function fail(msg:string):never {throw new Error(msg)}
 function log(message:string){s.audit.push({at,message})}
 if(b.action==='score') {
  const team=s.teams.find(t=>t.id===actor.teamId); if(!team)fail('This judge link is invalid.');
  if(s.finished||!s.open||b.question!==s.current)fail('This question is no longer open. Refresh and try again.');
  if(!['correct','incorrect','unanswered'].includes(b.result))fail('Choose a valid result.');
  s.scores[s.current]??={};
  if(s.scores[s.current][team.id])fail('This team already submitted. Ask the administrator for a correction.');
  s.scores[s.current][team.id]={result:b.result,at};log(`${team.name}: ${b.result} · ${q.round} Q${q.number}`); return;
 }
 if(!actor.admin)fail('Only the competition administrator can do that.');
 if(b.expectedCurrent!==s.current)fail('The question changed. Refresh and try again.');
 if(b.action==='open'){if(s.finished)fail('The competition has ended.');s.open=true;log(`Opened ${q.round} Q${q.number}`)}
 else if(b.action==='lock'){s.open=false;log(`Locked ${q.round} Q${q.number}`)}
 else if(b.action==='next'){
  if(s.open)fail('Lock this question first.');
  if(s.teams.some(t=>!s.scores[s.current]?.[t.id]))fail('Record a result for every team before advancing.');
  if(s.current>=s.questions.length-1)fail('This is the final question.');
  s.current++;log('Advanced to the next question');
 }else if(b.action==='finish'){
  if(s.open||s.teams.some(t=>!s.scores[s.current]?.[t.id]))fail('Lock the question and complete all team results first.');
  if(s.current!==s.questions.length-1)fail('Complete the scheduled questions first.');
  s.finished=true;log('Competition finished');
 }else if(b.action==='correct'){
  if(!Number.isInteger(b.question)||b.question<0||b.question>s.current||!s.teams.some(t=>t.id===b.teamId)||!['correct','incorrect','unanswered'].includes(b.result)||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>300)fail('Select a team, question, result, and correction reason.');
  s.scores[b.question]??={};const previous=s.scores[b.question][b.teamId]?.result||'pending';
  s.scores[b.question][b.teamId]={result:b.result,at}; const cq=s.questions[b.question];
  log(`Correction · ${s.teams.find(t=>t.id===b.teamId)!.name} · ${cq.round} Q${cq.number}: ${previous} to ${b.result}. ${b.reason.trim()}`);
 }else fail('Unknown action.');
}
export function standings(s:Competition){return s.teams.map(t=>({id:t.id,name:t.name,total:s.questions.reduce((sum,q,i)=>sum+(s.scores[i]?.[t.id]?.result==='correct'?q.points:0),0)})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name));}
