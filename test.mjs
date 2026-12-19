import worker from './worker/index.js'
import {parseMail} from './worker/inbox.js'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync(':memory:')
const env={OWNER_KEY:'owner',FEED_KEY:'feed',DB:{prepare(sql){
 const statement=db.prepare(sql)
 let args=[]
 return {bind(...values){args=values;return this},first(){return statement.get(...args)},run(){return statement.run(...args)},all(){return {results:statement.all(...args)}}}
}}}
const job={role:'UX Designer',company:'Example',description:'Figma and React',url:'https://www.linkedin.com/jobs/view/123456789'}
const call=(key,body,path='live')=>worker.fetch(new Request('https://localhost/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key},body:JSON.stringify(body)}),env)
assert.equal((await call('other')).status,401)
assert.equal((await call('other',{},'gmail/inbox')).status,401)
assert.equal((await call('owner',job)).status,401)
assert.equal((await call('feed',job)).status,201)
assert.equal((await call('feed',job)).status,201)
const result=await (await call('owner')).json()
assert.equal(result.jobs.length,1)
assert.equal(result.jobs[0].description,job.description)
const mail=parseMail({internalDate:Date.now(),payload:{headers:[{name:'From',value:'jobs@linkedin.com'}],mimeType:'text/html',body:{data:btoa('<a href="https://www.linkedin.com/comm/jobs/view/123456789?abc">Designer</a>')}}})
assert.equal(mail.jobs[0].id,result.jobs[0].id)
console.log('Worker tests passed')
import {readFileSync} from 'node:fs'
assert.deepEqual(JSON.parse(readFileSync('wrangler.jsonc','utf8')).triggers.crons,['*/5 * * * *'])
const schedule=async minute=>{
  const work=[]
  await worker.scheduled({scheduledTime:Date.UTC(2026,11,19,12,minute)},env,{waitUntil:p=>work.push(p)})
  await Promise.all(work)
  return work.length
}
assert.equal(await schedule(5),0)
Object.assign(env,{OWNER_EMAIL:'test@example.org',TOKEN_ENCRYPTION_KEY:'test',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test'})
assert.equal(await schedule(5),1)
const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',Buffer.from('test')),'AES-GCM',false,['encrypt'])
const iv=crypto.getRandomValues(new Uint8Array(12))
const token=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,Buffer.from('sample'))
db.prepare('INSERT INTO gmail_connections (id,email_address,scope,encrypted_refresh_token,token_iv) VALUES (?,?,?,?,?)').run('primary',env.OWNER_EMAIL,'test',Buffer.from(token).toString('base64url'),Buffer.from(iv).toString('base64url'))
env.DB.batch=async queries=>queries.map(q=>q.run())
let reads=0
globalThis.fetch=async url=>{
 if(url==='https://oauth2.googleapis.com/token') return Response.json({access_token:'mock'})
 if(url.includes('/messages?')){reads++;return Response.json({messages:[{id:'123'}]})}
 assert.ok(url.endsWith('/messages/123?format=full'))
 return Response.json({id:'123',internalDate:Date.now(),payload:{headers:[{name:'Subject',value:'Application received'}],mimeType:'text/plain',body:{data:''}}})
}
await schedule(10)
assert.equal(reads,1)
const response=await call('owner',{},'gmail/inbox?auto=1')
assert.equal(response.status,200)
const summary=await response.json()
assert.ok(Date.parse(summary.syncedAt))
assert.equal(summary.replies[0].stage,'Applied')
assert.equal(reads,1)
console.log('Scheduled sync and cache passed')
const base='https://jobplus.yeshwanth-kothula.workers.dev/api/gmail/'
const visit=(path,headers={})=>worker.fetch(new Request(base+path,{headers}),env)
env.OAUTH_STATE_SECRET='test-only'
const start=await visit('login')
assert.equal(start.status,303)
const state=new URL(start.headers.get('location')).searchParams.get('state')
const cookie=start.headers.get('set-cookie').split(';')[0]
const callback='callback?code=mock&state='+encodeURIComponent(state)
assert.equal((await visit(callback)).status,400)
let address='other@example.org'
globalThis.fetch=async url=>Response.json(url.includes('oauth2.googleapis.com')?
 {access_token:'test',refresh_token:'test',scope:'https://www.googleapis.com/auth/gmail.readonly'}:
 {email:address,email_verified:true})
assert.equal((await visit(callback,{cookie})).status,403)
address=env.OWNER_EMAIL
const ok=await visit(callback,{cookie})
assert.equal(ok.status,303)
const ownerCookie=ok.headers.get('set-cookie').split(';')[0]
assert.equal((await (await visit('session',{cookie:ownerCookie})).json()).active,true)
assert.equal((await (await visit('session')).json()).active,false)
const link='https://www.linkedin.com/jobs/view/456789012'
const alert=parseMail({internalDate:Date.now(),payload:{headers:[{name:'From',value:'Jobs <jobs@linkedin.com>'},{name:'Subject',value:'Jobs'}],mimeType:'text/html',body:{data:btoa('<a href="'+encodeURIComponent(link)+'">View job</a><a href="'+link+'">Product Designer</a>')}}})
assert.equal(alert.jobs.length,1)
assert.equal(alert.jobs[0].role,'Product Designer')
console.log('Google flow and LinkedIn alert tests passed')
