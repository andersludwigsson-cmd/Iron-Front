import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
const [baseline,candidate,scenario,seedText]=process.argv.slice(2);
if(!baseline||!candidate||!['ffa','allied'].includes(scenario)||!Number.isInteger(Number(seedText)))throw Error('Usage: compare-tactical baseline-dir candidate-dir ffa|allied seed');
const seed=Number(seedText),alliances=scenario==='allied'?['A','A','B','B']:['A','B','C','D'];
async function run(directory){
 const {OfflineEngine}=await import(pathToFileURL(path.resolve(directory,'src/engine/OfflineEngine.js')).href);
 let rng=seed>>>0;
 Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
 const engine=OfflineEngine.createHeadless();
 const game=engine.createGame('solo',{cpuCount:3,difficulty:'hard',mapId:'fracture',alliances});
 game.trainingAI=true;game.symmetricEvaluation=true;
 const ticks=[],observations=Array.from({length:4},()=>({samples:0,gatherWithSixReserves:0,reliefFighterSeconds:0,peakDetached:0}));
 for(let i=0;i<8500&&!game.ended;i++){
  const start=performance.now();engine.updateGame(game,.1);ticks.push(performance.now()-start);
  if(!Number.isFinite(game.elapsed))throw Error('Nonfinite time');
  for(const u of game.entities)if(!Number.isFinite(u.hp)||!Number.isFinite(u.x)||!Number.isFinite(u.y))throw Error('Nonfinite entity '+u.id);
  if(i%10!==0)continue;
  for(let t=0;t<4;t++){
   const s=game.aiState[t],a=engine.UNITS,army=game.entities.filter(u=>u.team===t&&u.hp>0&&u.kind==='unit'&&a[u.type]?.damage>0);
   if(!army.length)continue;
   const o=observations[t],detached=new Set([...(s.reliefIds||[]),...(s.counterRaidIds||[])]),assigned=new Set([...(s.guardIds||[]),...(s.attackIds||[]),...(s.regroupIds||[]),...detached,s.recon?.id]);
   const count=army.filter(u=>detached.has(u.id)).length;
   o.samples++;o.reliefFighterSeconds+=count;o.peakDetached=Math.max(o.peakDetached,count);
   if(s.phase==='gather'&&army.filter(u=>!assigned.has(u.id)&&s.staging&&Math.hypot(u.x-s.staging.x,u.y-s.staging.y)<365).length>=6)o.gatherWithSixReserves++;
  }
 }
 const r=engine.finalMatchReport(game);ticks.sort((a,b)=>a-b);
 return {version:r.gameVersion,seconds:r.durationSeconds,ended:!!game.ended,winner:game.winningAlliance,p95ms:Number(ticks[Math.floor(ticks.length*.95)].toFixed(2)),events:r.events.length,droppedEvents:r.droppedMatchEvents??null,factions:r.factions.map((f,t)=>({team:t,alliance:f.alliance,result:f.result,ore:f.oreDelivered,produced:f.unitsProduced,damage:f.damageDealt,structureDamage:f.damageToBuildings,buildingsDestroyed:f.buildingsDestroyed,waves:f.military.attackWaves,retreats:f.military.retreats,reinforcements:f.military.reinforcementsSent,relief:f.military.alliedReliefDispatched,reliefArrived:f.military.alliedReliefArrived,...observations[t]}))};
}
console.log(JSON.stringify({scenario,seed,baseline:await run(baseline),candidate:await run(candidate)},null,2));
