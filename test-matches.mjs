// Run with node test-matches.mjs. Use the same matching code as the static page.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const html = readFileSync(new URL('index.html', import.meta.url), 'utf8')
const logic = html.slice(html.indexOf('  const indiaPlace='), html.indexOf('  let feed=SEED'))
const {assess,terms}=runInNewContext(logic+'\n;({assess,terms})')
const jd='5+ years of UX design experience. Figma, wireframes, prototyping and accessibility.'
const profile=new Set(terms('UX / UI, wireframing, Figma, WCAG, prototypes'))
const job={role:'Senior Product Designer',location:'Hyderabad',fit:1}
const match=(attrs={},desc=jd,skills=profile,years=7)=>assess({...job,...attrs},desc,skills,years)
for(const role of ['UI/UX Designer','UX/UI Designer','UI UX Designer','User Experience Designer','Product Designer','Senior Product Designer (UI/UX)']){
  for(const location of ['Bengaluru (Hybrid)','Remote, India','Hyderabad','Gurgaon','Pune, Maharashtra']){
    assert.equal(match({role,location}).fit,1,role+' in '+location)
  }
}
for(const role of ['UI/UX Software Engineer','Product Manager','Junior UX Designer','Design Intern','Data Scientist','Graphic Designer','Sales','UX Researcher']){
  assert.equal(match({role}),null,role)
}
for(const location of ['Remote','EMEA','Worldwide','United States','Indiana','London, UK','Remote except India']){
  assert.equal(match({location},'Our team works with colleagues in India. '+jd),null,location)
}
assert.equal(match({location:'Remote'},'Open to applicants in India. '+jd).fit,1)
assert.equal(match({experience:'8+ yrs'}),null)
assert.equal(match({experience:'1–4 yrs'}),null)
assert.equal(match({},'9+ years of experience. '+jd),null)
assert.equal(match({},jd+' Photoshop is mandatory.'),null)
assert.equal(match({},'').fit,null)
assert.equal(match({},'Why it matches: '+jd).fit,null)
assert.equal(match({},'Figma, web and UX.').fit,null)
assert.equal(match({},jd,new Set()).fit,null)
assert.equal(match({},jd,new Set(['figma','ux'])),null)
assert.equal(match({},jd,profile,null).fit,null)
assert.match(match({},jd+' Sketch and React.').why,/Not found in résumé: sketch, react/)
assert.ok(match({},jd+' Sketch and React.').fit<1)
console.log('India, design title, résumé coverage and experience checks passed.')

const merge=html.slice(html.indexOf('  function postingKey('),html.indexOf('  function refresh() {'))
const local={'track':{status:'Interview',notes:'Keep notes'},'saved':{saved:true}}
const {uniqueJobs}=runInNewContext(logic+'\n'+merge+'\n;({uniqueJobs})',{
  URL,local,status:j=>local[j.id]?.status||j.status||'Not applied'
})
const base={company:'Example Pvt. Ltd.',role:'Sr. Product Designer',location:'Bangalore, Karnataka',id:'track',url:'https://in.linkedin.com/jobs/view/example-7654321?trk=test'}
const copy={...base,id:'saved',company:'Example',role:'Senior Product Designer',location:'Bengaluru, India',description:jd,source:'Greenhouse',url:'https://boards.greenhouse.io/example/jobs/101?gh_src=abc'}
const groups=uniqueJobs([copy,base,{...base,id:'alert',company:'LinkedIn alert',location:'See listing',url:'https://www.linkedin.com/jobs/view/7654321/'}])
assert.equal(groups.length,1)
assert.equal(groups[0].id,'track')
assert.equal(groups[0].description,jd)
assert.equal(local.track.notes,'Keep notes')
assert.equal(local.track.saved,true)
const distinct=attrs=>({...copy,id:'another',url:'https://example.com/careers/another',...attrs})
assert.equal(uniqueJobs([copy,distinct({role:'Lead Product Designer'}),distinct({location:'Hyderabad',id:'third',url:''})]).length,3)
assert.equal(uniqueJobs([copy,distinct({company:'Another',url:'https://example.com/?gh_jid=101'})]).length,1)
assert.equal(uniqueJobs([base,distinct({url:base.url})]).length,1)
assert.equal(uniqueJobs([copy,distinct({company:'Another'})]).length,2)
assert.equal(uniqueJobs([copy,distinct({location:'London'})]).length,2)
const weighted=match({},jd+' Analytics and Sketch.')
assert.equal(Math.round(weighted.fit*100),77)
assert.equal(weighted.missing.join(', '),'sketch, analytics')
console.log('Posting identity, duplicate merging, tracker state and weighted scores passed.')
