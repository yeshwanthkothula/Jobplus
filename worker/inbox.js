const root = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const decode = data => new TextDecoder().decode(Uint8Array.from(
  atob(data.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0)));

function body(part) {
  if (part.filename) return '';
  if (part.parts) return part.parts.map(body).join('\n');
  return /^text\/(plain|html)$/.test(part.mimeType) && part.body?.data ? decode(part.body.data) : '';
}

export function parseMail(message) {
  const header = key => message.payload.headers.find(h=>h.name.toLowerCase()===key)?.value || '';
  const subject = header('subject');
  const text = body(message.payload)
    .replace(/https%3A%2F%2F(?:[\w-]+(?:%2E|\.))*linkedin(?:%2E|\.)com%2F[^\s"'<> &]+/gi, encoded=>{
      try{return decodeURIComponent(encoded)}catch{return encoded}
    }).replace(/&amp;/gi,'&');
  const day = new Date(Number(message.internalDate)+19800000).toISOString().slice(0,10);
  const jobs = new Map();
  if (/@(?:[\w-]+\.)*linkedin\.com>?\s*$/i.test(header('from'))) {
    const links = /https:\/\/(?:[\w-]+\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[\w-]+-)?(\d{6,})[^\s"<>]*/gi;
    for (const match of text.matchAll(links)) {
      const id = match[1];
      const existing=jobs.get(id);
      const tail = text.slice(match.index+match[0].length,match.index+match[0].length+1800);
      const label = tail.match(/^[^>]*>([\s\S]*?)<\/a>/i)?.[1]?.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
      const title=label && !/^(view|apply|see job|see more|learn more)\b/i.test(label)?label.slice(0,120):null;
      if(existing && (!title || existing.role!==subject))continue;
      jobs.set(id,{id,role:title||subject||'LinkedIn role',company:'LinkedIn alert',
        location:'See listing',city:'See listing',source:'LinkedIn',posted:day,foundOn:day,
        url:'https://www.linkedin.com/jobs/view/'+id,fit:null,why:'Paste the job description to score this alert.'});
    }
  }
  const stage = /unfortunately|not moving forward|not selected/i.test(subject) ? 'Rejected'
    : /interview/i.test(subject) ? 'Interview'
    : /application (received|submitted|sent)|thank you for applying|we received your application/i.test(subject) ? 'Applied' : null;
  return {jobs:[...jobs.values()],reply:stage ? {stage,subject,day,id:message.id} : null};
}

export async function inbox(env,row,fromBase64url) {
  const material = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.TOKEN_ENCRYPTION_KEY));
  const key = await crypto.subtle.importKey('raw',material,'AES-GCM',false,['decrypt']);
  const token = await crypto.subtle.decrypt({name:'AES-GCM',iv:fromBase64url(row.token_iv)},key,fromBase64url(row.encrypted_refresh_token));
  const auth = await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
    client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,
    grant_type:'refresh_token',refresh_token:new TextDecoder().decode(token)
  })});
  if (!auth.ok) throw Error('Reconnect Gmail');
  const {access_token} = await auth.json();
  async function read(path) {
    const result = await fetch(root+path,{headers:{Authorization:'Bearer '+access_token}});
    if (!result.ok) throw Error('Gmail unavailable');
    return result.json();
  }
  const query = 'newer_than:14d {from:linkedin.com from:jobs-noreply@linkedin.com from:jobalerts-noreply@linkedin.com subject:application subject:interview subject:"thank you for applying" subject:"not moving forward"}';
  const list = await read('?maxResults=100&q='+encodeURIComponent(query));
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS inbox_cache (id TEXT PRIMARY KEY, payload TEXT, created INTEGER)').run();
  const now=Date.now();
  await env.DB.prepare('DELETE FROM inbox_cache WHERE created < ?').bind(now-14*86400000).run();
  const cached = await env.DB.prepare('SELECT id,payload FROM inbox_cache').all();
  const records = new Map(cached.results.map(r=>[r.id,JSON.parse(r.payload)]));
  const pending = (list.messages||[]).filter(m=>!records.has(m.id)).slice(0,30);
  const writes=[];
  for (let i=0;i<pending.length;i+=4) {
    await Promise.all(pending.slice(i,i+4).map(async m=>{
      const message = await read('/'+m.id+'?format=full');
      const parsed = parseMail(message);
      records.set(m.id,parsed);
      writes.push(env.DB.prepare('INSERT OR REPLACE INTO inbox_cache VALUES (?,?,?)').bind(m.id,JSON.stringify(parsed),Number(message.internalDate)));
    }));
  }
  writes.push(env.DB.prepare("UPDATE gmail_connections SET last_synced_at=CURRENT_TIMESTAMP WHERE id='primary'"));
  await env.DB.batch(writes);
  return summarize([...records.values()],new Date().toISOString());
}

export async function cachedInbox(env,syncedAt) {
  const cached=await env.DB.prepare('SELECT payload FROM inbox_cache WHERE created >= ?').bind(Date.now()-14*86400000).all();
  return summarize(cached.results.map(r=>JSON.parse(r.payload)),syncedAt);
}

function summarize(data,syncedAt){
  data.sort((a,b)=>(b.jobs[0]?.foundOn||'').localeCompare(a.jobs[0]?.foundOn||''));
  return {syncedAt,jobs:[...new Map(data.reverse().flatMap(r=>r.jobs).map(job=>[job.id,job])).values()],replies:data.map(r=>r.reply).filter(Boolean)};
}
