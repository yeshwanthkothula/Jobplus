import { inbox, cachedInbox } from './inbox.js';
const corsHeaders = {
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};


const GMAIL_REDIRECT_URI = "https://jobplus.yeshwanth-kothula.workers.dev/api/gmail/callback";
const JOBPLUS_APP_URL = "https://yeshwanthkothula.github.io/Jobplus/";

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function signState(payload, secret) {
  const data = new TextEncoder().encode(payload);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, data);
  return base64url(data) + "." + base64url(new Uint8Array(signature));
}

async function verifyState(state, secret, purpose='gmail-connect',owner) {
  const [payloadPart, signaturePart] = String(state || "").split(".");
  if (!payloadPart || !signaturePart) return false;
  const data = fromBase64url(payloadPart);
  const signature = fromBase64url(signaturePart);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  if (!await crypto.subtle.verify("HMAC", key, signature, data)) return false;
  const payload = JSON.parse(new TextDecoder().decode(data));
  return payload.exp > Date.now() && payload.purpose === purpose && (!owner || payload.owner===owner);
}

async function encryptToken(token, secret) {
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
  return { ciphertext: base64url(new Uint8Array(ciphertext)), iv: base64url(iv) };
}

async function ensureGmailTable(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS gmail_connections (
    id TEXT PRIMARY KEY,
    email_address TEXT NOT NULL,
    scope TEXT NOT NULL,
    connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_synced_at TEXT,
    encrypted_refresh_token TEXT NOT NULL,
    token_iv TEXT NOT NULL
  )`).run();
}
const JOB_FEED = "https://raw.githubusercontent.com/yeshwanthkothula/Jobplus/main/jobs.json";

function cors(origin) {
  const allowed = new Set([
    "https://yeshwanthkothula.github.io",
    "https://jobplus.yeshwanth-kothula.workers.dev"
  ]);
  return {
    ...corsHeaders,
    "Access-Control-Allow-Origin": allowed.has(origin) ? origin : "https://yeshwanthkothula.github.io",
    "Vary": "Origin"
  };
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Cache-Control":"no-store", "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}

async function syncJobs(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT,
  city TEXT,
  mode TEXT,
  fit REAL NOT NULL DEFAULT 0,
  source TEXT,
  url TEXT NOT NULL UNIQUE,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'Not applied',
  posted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);`).run();
  const response = await fetch(JOB_FEED, { headers: { "Accept": "application/json" } });
  if (!response.ok) throw new Error("Could not read the public Jobplus job feed.");
  const feed = await response.json();
  if (!Array.isArray(feed.jobs)) throw new Error("The job feed format is invalid.");

  const statements = feed.jobs
    .filter(job => job && job.url && job.role && job.company)
    .map(job => {
      const id = String(job.id || job.url);
      const description = [
        job.why ? "Why it matches: " + job.why : "",
        job.watch ? "Things to check: " + job.watch : "",
        job.experience ? "Experience: " + job.experience : "",
        job.posted ? "Posted: " + job.posted : ""
      ].filter(Boolean).join("\n");
      return env.DB.prepare(
        `INSERT INTO jobs (id, role, company, location, city, mode, fit, source, url, description, status, posted_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(url) DO UPDATE SET
           role = excluded.role,
           company = excluded.company,
           location = excluded.location,
           city = excluded.city,
           mode = excluded.mode,
           fit = excluded.fit,
           source = excluded.source,
           description = excluded.description,
           posted_at = excluded.posted_at,
           updated_at = CURRENT_TIMESTAMP`
      ).bind(
        id, String(job.role), String(job.company), job.location || null,
        job.city || null, job.mode || null, Number(job.fit || 0),
        job.source || "Jobplus feed", String(job.url), description,
        job.status || "Not applied", job.posted || null
      );
    });

  if (statements.length) await env.DB.batch(statements);
  return { imported: statements.length, feedUpdated: feed.updated || null };
}

function configuredOwner(env){
  return env.OWNER_EMAIL?.trim().toLowerCase();
}

const appOrigin = new URL(GMAIL_REDIRECT_URI).origin;
const cookie = (req,name)=> (req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const sessionName='__Host-jobplus';
const stateName='__Host-gmailstate';
function redirectWithCookie(location,name,value,seconds){
  return new Response(null,{status:303,headers:{
    Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'Set-Cookie':name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds
  }});
}
async function sessionAllowed(request,env){
  const value=cookie(request,sessionName);
  if(!value || !env.OAUTH_STATE_SECRET || !configuredOwner(env))return false;
  if(request.method==='POST' && request.headers.get('Origin')!==appOrigin)return false;
  try{return await verifyState(value,env.OAUTH_STATE_SECRET,'owner-session',configuredOwner(env));}
  catch{return false;}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }


    if (url.pathname === '/api/live') {
      const writing=request.method==='POST';
      const secret=writing?env.FEED_KEY:env.OWNER_KEY;
      if(!secret || request.headers.get('Authorization')!=='Bearer '+secret)
        return json({error:'Access denied'},401,origin);
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS live_jobs (id TEXT PRIMARY KEY, payload TEXT, received INTEGER)').run();
      if(writing){
        const data=await request.json().catch(()=>null);
        if(!data || !['role','company','description','url'].every(k=>typeof data[k]==='string' && data[k].trim()))
          return json({error:'Provide role, company, description and url'},400,origin);
        const match=data.url.match(/^https:\/\/(?:[\w-]+\.)?linkedin\.com\/jobs\/view\/(?:[\w-]+-)?(\d{6,})(?:[/?#]|$)/i);
        if(!match)return json({error:'Expected a LinkedIn job URL'},400,origin);
        const id=match[1],day=new Date(Date.now()+19800000).toISOString().slice(0,10);
        const job={id,url:'https://www.linkedin.com/jobs/view/'+id,role:data.role.slice(0,150),
          company:data.company.slice(0,150),description:data.description.slice(0,12000),
          location:String(data.location||'See listing').slice(0,150),mode:String(data.mode||'Not stated').slice(0,60),
          source:'LinkedIn',foundOn:day,posted:day,fit:null,why:'Save résumé text to score this listing.'};
        await env.DB.prepare('INSERT OR REPLACE INTO live_jobs VALUES (?,?,?)').bind(id,JSON.stringify(job),Date.now()).run();
        return json({id},201,origin);
      }
      const rows=await env.DB.prepare('SELECT payload FROM live_jobs ORDER BY received DESC LIMIT 100').all();
      return json({jobs:rows.results.map(r=>JSON.parse(r.payload))},200,origin);
    }
    if(url.pathname==='/api/gmail/readiness' && request.method==='GET'){
      const google=Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
      const storage=Boolean(env.DB && env.OAUTH_STATE_SECRET && env.TOKEN_ENCRYPTION_KEY);
      const owner=Boolean(env.DB && await configuredOwner(env));
      return json({google,storage,owner,db:Boolean(env.DB),state:Boolean(env.OAUTH_STATE_SECRET),encryption:Boolean(env.TOKEN_ENCRYPTION_KEY),client:Boolean(env.GOOGLE_CLIENT_ID),secret:Boolean(env.GOOGLE_CLIENT_SECRET)},200,origin);
    }
    if(url.pathname==='/api/gmail/logout' && request.method==='POST' && origin===appOrigin)
      return redirectWithCookie('/',sessionName,'',0);
    if(url.pathname==='/api/gmail/session' && request.method==='GET')
      return json({active:await sessionAllowed(request,env)},200,origin);
    const interactive=url.pathname==='/api/gmail/login' && request.method==='GET';
    if (!interactive && url.pathname.startsWith("/api/gmail/") && url.pathname !== "/api/gmail/callback") {
      if (!(env.OWNER_KEY && request.headers.get("Authorization")==="Bearer "+env.OWNER_KEY)
          && !await sessionAllowed(request,env))
        return json({error:"Owner access required"},401,origin);
    }
    if (url.pathname === "/api/gmail/inbox" && request.method === "POST") {
      try {
        await ensureGmailTable(env);
        const row = await env.DB.prepare("SELECT * FROM gmail_connections WHERE id='primary'").first();
        if (!row || !env.OWNER_EMAIL || row.email_address.toLowerCase() !== configuredOwner(env))
          return json({error:"Connect your Gmail account"},409,origin);
        const last=Date.parse((row.last_synced_at||'').replace(' ','T')+'Z');
        if(url.searchParams.get('auto')==='1' && last>=Math.floor(Date.now()/300000)*300000)
          return json(await cachedInbox(env,new Date(last).toISOString()),200,origin);
        return json(await inbox(env,row,fromBase64url),200,origin);
      } catch { return json({error:"Sync failed. Check Gmail access and retry."},503,origin); }
    }
    if (url.pathname === "/api/gmail/status" && request.method === "GET") {
      try {
        await ensureGmailTable(env);
        const row = await env.DB.prepare("SELECT email_address, scope, connected_at, last_synced_at FROM gmail_connections ORDER BY connected_at DESC LIMIT 1").first();
        return json({ connected: !!row, account: row?.email_address || null, scope: row?.scope || null, connectedAt: row?.connected_at || null, lastSyncedAt: row?.last_synced_at || null }, 200, origin);
      } catch {
        return json({ connected: false, error: "Gmail connection status is unavailable." }, 503, origin);
      }
    }

    if (interactive || (url.pathname === "/api/gmail/start" && request.method === "GET")) {
      if(!configuredOwner(env)||!env.DB||!env.GOOGLE_CLIENT_SECRET||!env.TOKEN_ENCRYPTION_KEY)
        return json({error:'Configure owner email, Gmail OAuth and D1 in Cloudflare first.'},503,origin);
      if (!env.GOOGLE_CLIENT_ID || !env.OAUTH_STATE_SECRET) {
        return json({ error: "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and OAUTH_STATE_SECRET as Worker secrets." }, 503, origin);
      }
      const payload = JSON.stringify({ purpose: "gmail-connect", interactive, nonce:crypto.randomUUID(), exp: Date.now() + 10 * 60 * 1000 });
      const state = await signState(payload, env.OAUTH_STATE_SECRET);
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
      auth.searchParams.set("redirect_uri", GMAIL_REDIRECT_URI);
      auth.searchParams.set("response_type", "code");
      auth.searchParams.set("scope", "openid email https://www.googleapis.com/auth/gmail.readonly");
      auth.searchParams.set("access_type", "offline");
      auth.searchParams.set("prompt", "consent");

      auth.searchParams.set("state", state);
      if(interactive)return redirectWithCookie(auth.toString(),stateName,state,600);
      return json({url:auth.toString()},200,origin);
    }

    if (url.pathname === "/api/gmail/callback" && request.method === "GET") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      if (url.searchParams.has("error")) return Response.redirect(JOBPLUS_APP_URL + "?gmail=denied", 302);
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.OAUTH_STATE_SECRET || !env.TOKEN_ENCRYPTION_KEY) {
        return new Response("Gmail OAuth configuration is incomplete. Check Worker secrets.", { status: 503 });
      }
      try {
        if (!await verifyState(state, env.OAUTH_STATE_SECRET)) return new Response("Invalid or expired OAuth state. Please start again from Jobplus.", { status: 400 });
        const flow=JSON.parse(new TextDecoder().decode(fromBase64url(state.split('.')[0])));
        if(flow.interactive && cookie(request,stateName)!==state)
          return new Response('Please restart Google sign-in in this browser.',{status:400});
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code: code || "",
            client_id: env.GOOGLE_CLIENT_ID,
            client_secret: env.GOOGLE_CLIENT_SECRET,
            redirect_uri: GMAIL_REDIRECT_URI,
            grant_type: "authorization_code"
          })
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.refresh_token) throw new Error("Google did not return a refresh token. Revoke the Jobplus grant in Google Account permissions and reconnect.");
        const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
          headers: { Authorization: "Bearer " + tokens.access_token }
        });
        const profile = await profileResponse.json();
        if(!tokens.scope?.split(' ').includes('https://www.googleapis.com/auth/gmail.readonly'))
          return new Response('Gmail read access was not granted. Return to Jobplus to reconnect.',{status:403});
        if (!profileResponse.ok || !profile.email_verified || !profile.email) throw new Error("Could not verify the Google account email.");
        if (!env.OWNER_EMAIL || profile.email.toLowerCase() !== configuredOwner(env)) return new Response("Owner account required",{status:403});
        const encrypted = await encryptToken(tokens.refresh_token, env.TOKEN_ENCRYPTION_KEY);
        await ensureGmailTable(env);
        const prior=await env.DB.prepare("SELECT email_address FROM gmail_connections WHERE id='primary'").first();
        if(prior && prior.email_address.toLowerCase()!==configuredOwner(env))return new Response('Clear the previous mailbox before switching owner.',{status:409});
        await env.DB.prepare(
          "INSERT INTO gmail_connections (id, email_address, scope, encrypted_refresh_token, token_iv) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email_address=excluded.email_address, scope=excluded.scope, encrypted_refresh_token=excluded.encrypted_refresh_token, token_iv=excluded.token_iv, last_synced_at=NULL, connected_at=CURRENT_TIMESTAMP"
        ).bind("primary", profile.email, tokens.scope || "https://www.googleapis.com/auth/gmail.readonly", encrypted.ciphertext, encrypted.iv).run();
        if(flow.interactive){
          const lifetime=8*3600;
          const signed=await signState(JSON.stringify({owner:configuredOwner(env),purpose:'owner-session',exp:Date.now()+lifetime*1000}),env.OAUTH_STATE_SECRET);
          return redirectWithCookie('/?gmail=connected',sessionName,signed,lifetime);
        }
        return Response.redirect(JOBPLUS_APP_URL + "?gmail=connected" , 302);
      } catch (error) {
        return new Response("Gmail connection failed: " + (error.message || "Unknown error"), { status: 400 });
      }
    }

    if (url.pathname === "/api/gmail/config-check" && request.method === "GET") {
      return json({
        googleClientIdPresent: Boolean(env.GOOGLE_CLIENT_ID),
        googleClientSecretPresent: Boolean(env.GOOGLE_CLIENT_SECRET),
        oauthStateSecretPresent: Boolean(env.OAUTH_STATE_SECRET),
        tokenEncryptionKeyPresent: Boolean(env.TOKEN_ENCRYPTION_KEY)
      }, 200, origin);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, service: "Jobplus API", database: row?.ok === 1 ? "connected" : "unavailable" }, 200, origin);
      } catch {
        return json({ ok: false, service: "Jobplus API", database: "not_ready" }, 503, origin);
      }
    }

    if (url.pathname === "/api/sync-jobs" && request.method === "GET") {
      try {
        const result = await syncJobs(env);
        return json({ ok: true, ...result }, 200, origin);
      } catch (error) {
        return json({ ok: false, error: error.message || "Job sync failed." }, 502, origin);
      }
    }

    if (url.pathname === "/api/jobs" && request.method === "GET") {
      try {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 250);
        const result = await env.DB.prepare(
          "SELECT id, role, company, location, city, mode, fit, source, url, description, status, posted_at, updated_at FROM jobs ORDER BY fit DESC, updated_at DESC LIMIT ?"
        ).bind(limit).all();
        return json({ jobs: result.results || [] }, 200, origin);
      } catch {
        return json({ error: "Jobs are not available yet." }, 503, origin);
      }
    }

    if (url.pathname === "/api/applications" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT id, job_id, company, role, status, applied_at, updated_at FROM applications ORDER BY updated_at DESC LIMIT 250"
        ).all();
        return json({ applications: result.results || [] }, 200, origin);
      } catch {
        return json({ error: "Applications are not available yet." }, 503, origin);
      }
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);
    return json({ error: "Not found", path: url.pathname }, 404, origin);
  },

  async scheduled(controller, env, ctx) {
    if(new Date(controller.scheduledTime).getUTCMinutes()===15)ctx.waitUntil(syncJobs(env));
    if(!env.OWNER_EMAIL || !env.TOKEN_ENCRYPTION_KEY ||
       !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)return;
    ctx.waitUntil((async()=>{
      await ensureGmailTable(env);
      const row=await env.DB.prepare("SELECT * FROM gmail_connections WHERE id='primary'").first();
      if(!row || row.email_address.toLowerCase()!==configuredOwner(env))return;
      const last=Date.parse((row.last_synced_at||'').replace(' ','T')+'Z');
      if(last>=controller.scheduledTime)return;
      await inbox(env,row,fromBase64url);
    })());
  }
};
