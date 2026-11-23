// Long-lived, server-side worker. Parsing the catalogue or preparing spelling
// corrections must not freeze page transitions or ongoing media streams.
const {parentPort}=require("node:worker_threads");
require("tsx/cjs/api").register();
const {loadMusicSuggestions}=require("../lib/music-suggest.ts");
parentPort.on("message",async ({id,q,limit,artists})=>{
  try{const find=await loadMusicSuggestions();parentPort.postMessage({id,data:find(q,limit,artists)});}
  catch{parentPort.postMessage({id,error:true});}
});
