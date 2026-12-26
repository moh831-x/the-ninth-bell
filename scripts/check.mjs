import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

// Only inspect this project's authored code, never environment values or credentials.
const directories=['src','test','scripts','public'];
let count=0;
for(const directory of directories){
  for(const name of await readdir(new URL('../'+directory+'/',import.meta.url))){
    if(!/\.(mjs|js)$/.test(name))continue;
    const path=new URL('../'+directory+'/'+name,import.meta.url);
    const result=spawnSync(process.execPath,['--check',path.pathname],{encoding:'utf8'});
    if(result.status!==0){process.stderr.write(result.stderr);process.exit(1);}count++;
  }
}
const config=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
if(Object.keys(config.dependencies??{}).length)throw new Error('Expected zero dependencies');
console.log(`Syntax OK: ${count} JavaScript files. Runtime dependencies: 0.`);
