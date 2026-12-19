import worker from './worker/index.js'
import {parseMail} from './worker/inbox.js'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync(':memory:')
const env={OWNER_KEY:'owner',FEED_KEY:'feed',DB:{prepare(sql){
 const statement=db.prepare(sql)
 let args=[]
 return {bind(...values){args=values;return this},run(){return statement.run(...args)},all(){return {results:statement.all(...args)}}}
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
