import { performance } from 'node:perf_hooks';
import { OfflineEngine } from '../src/engine/OfflineEngine.js';
const difficulty=process.argv[2]||'easy';
const seed=Number(process.argv[3]||42);
const mapId=process.argv[4]||'fracture';
if(!['fracture','drylands','twin'].includes(mapId))throw Error('Unknown map '+mapId);
let rng=seed>>>0;
Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
const e=OfflineEngine.createHeadless();
const g=e.createGame('solo',{cpuCount:3,difficulty,mapId,alliances:['A','B','C','D']});
if(g.mapId!==mapId)throw Error('Unexpected map '+g.mapId);
g.trainingAI=true;g.symmetricEvaluation=true;
const times=[];
for(let i=0;i<6000&&!g.ended;i++){
 const start=performance.now();e.updateGame(g,.1);times.push(performance.now()-start);
 if(!Number.isFinite(g.elapsed))throw Error('Nonfinite elapsed');
 for(const u of g.entities)if(!Number.isFinite(u.hp)||!Number.isFinite(u.x)||!Number.isFinite(u.y))throw Error('Nonfinite entity '+u.id);
}
const report=e.finalMatchReport(g);
times.sort((a,b)=>a-b);
console.log(JSON.stringify({difficulty,seed,mapId,elapsed:g.elapsed,ended:!!g.ended,p95ms:times[Math.floor(times.length*.95)],maxMs:times.at(-1),report},null,2));
