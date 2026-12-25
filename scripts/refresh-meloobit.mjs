import { spawn } from 'node:child_process';
import { scrapeMeloobit, cliOptions } from './scrape-meloobit.mjs';
import { mkdir, open, unlink, stat } from 'node:fs/promises';

// Let the crawler checkpoint and the wrapper release its shared publication
// lock when a background import is stopped gracefully.
let interrupted = false;
const keepAlive = () => { interrupted = true; };
process.on('SIGTERM', keepAlive); process.on('SIGINT', keepAlive);

await mkdir('data',{recursive:true});
const file='data/daily-music-refresh.lock';
let lock;
try {lock=await open(file,'wx');}catch(e){
  if(e.code !== 'EEXIST')throw e;
  const info=await stat(file);
  if(Date.now()-info.mtimeMs<12*3600000){console.log('Another music catalog refresh is running; refusing a concurrent publisher.');process.exit(75);}
  await unlink(file);lock=await open(file,'wx');
}
await lock.writeFile(JSON.stringify({pid:process.pid,startedAt:new Date().toISOString(),provider:'meloobit'}));
try {
const status = await scrapeMeloobit(cliOptions());
if(status.state === 'locked') process.exitCode = 75;
else if(interrupted) process.exitCode = 1;
else {
  // Even a partial batch publishes verified successes; unchecked files stay private.
  for(const [script,args] of [['merge-meloobit-source.mjs',[]],['build-music-landing-index.mjs',[]],['build-mood-playlists.mjs',[]]]) {
    if (interrupted || Date.now() >= Number(process.env.MAINTENANCE_DEADLINE || Infinity)) {
      process.exitCode = 1;
      break;
    }
    const code = await new Promise((resolve,reject) => {
      const child=spawn(process.execPath,[`scripts/${script}`,...args],{stdio:'inherit',windowsHide:true});
      child.once('error',reject);child.once('exit',code=>resolve(code));
    });
    if(code !== 0) {process.exitCode=1;break;}
  }
  if(status.state !== 'completed') process.exitCode=1;
}
} finally {await lock.close();await unlink(file).catch(()=>{});process.removeListener('SIGTERM',keepAlive);process.removeListener('SIGINT',keepAlive);}
