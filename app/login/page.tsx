'use client';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
export default function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <main style={{maxWidth:460,margin:'10vh auto',padding:24}}><a className="brand" href="/">quizbee.</a><section className="card" style={{padding:30,marginTop:28}}><ShieldCheck size={30} className="green-text"/><h1 style={{fontSize:26,marginTop:18}}>Organizer sign-in</h1><p style={{marginTop:10}}>Manage the competition, rounds, and judge links.</p><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const j=await r.json();if(!r.ok)throw Error(j.error);const back=new URLSearchParams(location.search).get('returnTo');location.href=back?.startsWith('/')&&!back.startsWith('//')&&!back.includes('\\')?back:'/';}catch(err){setError((err as Error).message)}finally{setBusy(false)}}}><label>Organizer password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} maxLength={1024}/></label>{error&&<p role="alert" className="alert">{error}</p>}<button className="primary wide" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form><p className="footnote">Judges don’t need this password. Use the team link provided by your organizer.</p></section></main>;
}
