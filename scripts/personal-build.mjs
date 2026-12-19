// Run only in the personal account's disposable Workers Builds checkout.
import { readFileSync, writeFileSync } from 'node:fs';
const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const binding = config.d1_databases.find(b=>b.binding==='DB');
binding.database_id='9f520588-7fd2-4fd4-9cd5-961e40679e87';
config.keep_vars=true;
writeFileSync('wrangler.jsonc',JSON.stringify(config,null,2));
for (const file of ['index.html','worker/index.js','test.mjs']) {
  let code=readFileSync(file,'utf8').replaceAll('jobplus.yeshwanthkothula1.workers.dev','jobplus.yeshwanth-kothula.workers.dev');
  if(file==='worker/index.js' && !code.includes('CREATE TABLE IF NOT EXISTS jobs (')){
    const schema=readFileSync('database/schema.sql','utf8');
    const jobs=schema.match(/CREATE TABLE IF NOT EXISTS jobs [^;]+;/)[0];
    code=code.replace('async function syncJobs(env) {','async function syncJobs(env) {\n  await env.DB.prepare('+JSON.stringify(jobs)+').run();');
  }
  writeFileSync(file,code);
}
