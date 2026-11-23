import { createRequire } from "node:module";
import { register } from "tsx/cjs/api";
import { gzipSync } from "node:zlib";
import { writeFile,rename,unlink } from "node:fs/promises";
register();
const require=createRequire(import.meta.url);
const {loadMusicArtistIndex,normalizeMusicTrack}=require("../lib/music.ts");
const {projectMusic,suggestFile,musicSourceStamp}=require("../lib/music-suggest.ts");
const stamp=await musicSourceStamp(),data=projectMusic(await loadMusicArtistIndex(),stamp,normalizeMusicTrack);
if(!data.tracks.length || stamp!==await musicSourceStamp())throw Error("Catalogue empty or changed; previous suggestion index preserved");
const buffer=gzipSync(JSON.stringify(data),{level:6}),temp=suggestFile+"."+process.pid+".tmp";
try{await writeFile(temp,buffer);await rename(temp,suggestFile);}finally{await unlink(temp).catch(()=>{});}
console.log(JSON.stringify({tracks:data.tracks.length,artists:data.artists.length,bytes:buffer.length}));
