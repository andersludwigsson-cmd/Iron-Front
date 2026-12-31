import test from 'node:test';
import assert from 'node:assert/strict';
import { OfflineEngine } from '../src/engine/OfflineEngine.js';
import { AllianceReliefDoctrine } from '../src/ai/AllianceReliefDoctrine.js';
const policy={minimum:6};
function reliefSetup(){
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const doctrine=new AllianceReliefDoctrine({dist,isAlly:(g,a,b)=>g.alliances[a]===g.alliances[b],hostile:(g,a,b)=>g.alliances[a]!==g.alliances[b],canSee:()=>true,UNITS:{ranger:{damage:10}},aiPointOnLand:(x,y)=>({x,y}),trackMatchEvent:()=>{}});
 const army=Array.from({length:24},(_,i)=>({id:i+1,team:1,kind:'unit',type:'ranger',hp:100,x:0,y:i,order:null}));
 const home={id:100,team:1,kind:'building',type:'hq',hp:100,x:0,y:0};
 const ally={id:101,team:0,kind:'building',type:'hq',hp:100,x:500,y:0};
 const foe={id:102,team:2,kind:'unit',type:'ranger',hp:100,x:520,y:0};
 const state={guardIds:[1,2,3],attackIds:[4,5,6],regroupIds:[7,8],recon:{id:9}};
 const game={mode:'solo',elapsed:200,alliances:['A','A','B'],spawns:[[500,0],[0,0],[1000,0]],aiState:[{},state,{}],entities:[home,ally,foe,...army]};
 return {doctrine,army,home,state,game};
}
test('relief and counterraids use only unassigned reserves',()=>{
 const {doctrine,army,home,state,game}=reliefSetup();
 const assigned=doctrine.update(game,1,army,home,false,policy);
 assert.ok(assigned.size>=2);for(let id=1;id<=9;id++)assert.ok(!assigned.has(id));
 assert.ok(state.reliefIds.length<=7);
 assert.ok(army.filter(u=>u.id>9&&!assigned.has(u.id)).length>=3);
});
test('earlier relief mission expires despite later alarms and missions',()=>{
 const {doctrine,army,home,state,game}=reliefSetup();
 state.reliefIds=[10,11,12,13];state.reliefUntil=300;state.nextReliefAllowed=400;state.nextCounterRaid=400;
 state.reliefMissions=[{id:1,unitIds:[10,11],goal:{x:500,y:0},returnAt:199,expires:220},{id:2,unitIds:[12,13],goal:{x:500,y:0},returnAt:280,expires:300}];
 for(const u of army.filter(u=>state.reliefIds.includes(u.id)))u.order={type:'attackmove',x:500,y:0};
 const assigned=doctrine.update(game,1,army,home,false,policy);
 assert.deepEqual([...assigned],[12,13]);assert.equal(army[9].order,null);assert.equal(army[11].order.type,'attackmove');
});
test('home emergency releases remote orders and rosters',()=>{
 const {doctrine,army,home,state,game}=reliefSetup();state.reliefIds=[10];state.counterRaidIds=[11];
 for(const u of army.slice(9,11))u.order={type:'attackmove',x:500,y:0};
 assert.equal(doctrine.update(game,1,army,home,true,policy).size,0);
 assert.equal(army[9].order,null);assert.equal(army[10].order,null);assert.deepEqual(state.reliefIds,[]);
});
function coalitionSetup(){
 const e=OfflineEngine.createHeadless(),g=e.createGame('solo',{cpuCount:3,difficulty:'hard',alliances:['A','A','B','B']});
 g.elapsed=200;const s=g.aiState[2];const home=g.entities.find(u=>u.team===2&&u.kind==='building');
 s.staging={x:home.x,y:home.y};s.homeAlertUntil=0;
 const army=Array.from({length:12},()=>e.makeEntity('ranger',2,home.x,home.y,false));g.entities.push(...army);
 return {e,g,s,home,army};
}
test('coalition eligibility excludes detached duties',()=>{
 const {e,g,s,army}=coalitionSetup();s.reliefIds=[army[0].id];s.counterRaidIds=[army[1].id];s.recon={id:army[2].id};s.guardIds=[army[3].id];s.regroupIds=[army[4].id];
 const ids=new Set(e.aiCoalitionEligible(g,2,g.elapsed).map(u=>u.id));
 for(const u of army.slice(0,5))assert.ok(!ids.has(u.id));for(const u of army.slice(5))assert.ok(ids.has(u.id));
});
test('lone ready coalition partner does not restart an expired waiting window',()=>{
 const {e,g,s,home}=coalitionSetup(),p=e.AI_PROFILES.hard;
 assert.equal(e.aiCoalitionSchedule(g,2,p,home,s.staging).hold,true);
 g.elapsed+=17;assert.equal(e.aiCoalitionSchedule(g,2,p,home,s.staging),null);
 g.elapsed+=.1;assert.equal(e.aiCoalitionSchedule(g,2,p,home,s.staging),null);
});
test('event log continues after old cap and reports bounded retention',()=>{
 const {e,g}=coalitionSetup();for(let i=0;i<4100;i++){g.elapsed=i;e.trackMatchEvent(g,'test',2,{i});}
 const r=e.finalMatchReport(g);
 assert.equal(r.events.length,4000);assert.equal(r.droppedMatchEvents,100);
 assert.equal(r.events[0].i,100);assert.equal(r.events.at(-1).i,4099);
});
