import { spawnSync } from 'node:child_process';
import { readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const startedAt=new Date().toISOString();
const check=spawnSync(process.execPath,['scripts/check.mjs'],{cwd:root,encoding:'utf8'});
process.stdout.write(check.stdout??'');process.stderr.write(check.stderr??'');
const tests=(await readdir(new URL('../test/',import.meta.url))).filter(name=>name.endsWith('.test.mjs')).sort().map(name=>'test/'+name);
const args=['--test','--test-reporter=tap','--test-concurrency=1',...tests];
const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:30000});
const output=(result.stdout??'')+(result.stderr??'');
await writeFile(new URL('../docs/test-output.txt',import.meta.url),output);
const summary=Object.fromEntries(['tests','suites','pass','fail','cancelled','skipped','todo','duration_ms'].map(key=>[key,Number(output.match(new RegExp(`^# ${key} ([\\d.]+)$`,'m'))?.[1]??NaN)]));
const report={startedAt,completedAt:new Date().toISOString(),node:process.version,
  scope:'Offline mocks and temporary loopback sockets only. No Twilio/OpenAI service requests or live calls.',
  checks:{command:'node scripts/check.mjs',exitCode:check.status,output:(check.stdout??'')+(check.stderr??'')},
  tests:{command:'node '+args.join(' '),exitCode:result.status,...summary},
  liveCallPerformed:false,realLLMRequestPerformed:false};
await writeFile(new URL('../docs/verification.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report.tests,null,2));
console.log('Saved docs/test-output.txt and docs/verification.json.');
process.exitCode=check.status===0&&result.status===0?0:1;
