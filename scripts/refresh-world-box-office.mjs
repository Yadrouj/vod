import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { canRefreshPreviousYear, parseWorldBoxOffice } from './lib/world-box-office.mjs';
import { writeJsonAtomic } from './atomic-json.mjs';

const file = path.join(process.env.VOD_DATA_DIR || 'public/data', 'world-box-office.json');
const previous = await readFile(file, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(new Date());
const year = Number(today.slice(0, 4));
let result;
for (const candidate of [year, year - 1]) {
  const url = `https://www.boxofficemojo.com/year/world/${candidate}/`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'text/html' } });
  if (response.ok) {
    result = parseWorldBoxOffice(await response.text(), candidate);
    break;
  }
  await response.body?.cancel();
  // The new annual report may not have opened yet. Only refresh the previous
  // year's actual chart, with its original year, while waiting for publication.
  if (candidate === year && canRefreshPreviousYear(today, response.status, previous?.year)) continue;
  throw new Error(`Box Office Mojo returned ${response.status}; existing snapshot retained`);
}
if (!result || result.year < previous?.year) throw Error('Refusing to regress the chart year');
await writeJsonAtomic(file, result);
console.log(JSON.stringify({ films: result.films.length, year: result.year, observedAt: result.observedAt }));
