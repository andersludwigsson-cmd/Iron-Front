import { StrategicInvestmentPlanner } from "../ai/StrategicInvestmentPlanner.js";
import { StrategicCommand } from "../ai/StrategicCommand.js";
import { HighCommandDoctrine } from "../ai/HighCommandDoctrine.js";
import { RuleCatalog } from "../shared/RuleCatalog.js";
import { DecisionPacing } from "../ai/DecisionPacing.js";
import { AIPolicy } from "../ai/AIPolicy.js";
import { OpponentModel } from "../ai/OpponentModel.js";
import { StrategicTargetPlanner } from "../ai/StrategicTargetPlanner.js";
import { EconomicExpansionPlanner } from "../ai/EconomicExpansionPlanner.js";
import { ContinuousProductionPlanner } from "../ai/ContinuousProductionPlanner.js";
import { ProductionLanePlanner } from "../ai/ProductionLanePlanner.js";
import { TechnologyPlanner } from "../ai/TechnologyPlanner.js";
import { CombinedArmsPlanner } from "../ai/CombinedArmsPlanner.js";
import { StrategicBudgetPlanner } from "../ai/StrategicBudgetPlanner.js";
import { TacticalController } from "../ai/TacticalController.js";
import { CoalitionDiagnostics } from "../ai/CoalitionDiagnostics.js";
import { TerrainMap } from "./TerrainMap.js";
import { NavigationSystem } from "./NavigationSystem.js";
import { RepairSystem } from "./RepairSystem.js";
import { CombatRules } from "./CombatRules.js";
import { EconomySystem } from "./EconomySystem.js";
import { ConstructionSystem } from "./ConstructionSystem.js";
import { ProductionSystem } from "./ProductionSystem.js";
import { BuildingNavigation } from "./BuildingNavigation.js";
import { FormationSystem } from "./FormationSystem.js";
import { HarvesterFieldScheduler } from "./HarvesterFieldScheduler.js";
import { CombatAlertSystem } from "./CombatAlertSystem.js";
import { EconomicRecoveryDoctrine } from "../ai/EconomicRecoveryDoctrine.js";
import { AllianceReliefDoctrine } from "../ai/AllianceReliefDoctrine.js";
import { DefenseDoctrine } from "../ai/DefenseDoctrine.js";
import { InfantryFloodDoctrine } from "../ai/InfantryFloodDoctrine.js";
import { CounterPressureDoctrine } from "../ai/CounterPressureDoctrine.js";
import { CombatIntelligence } from "../ai/CombatIntelligence.js";
import { DefensePerimeterPlanner } from "../ai/DefensePerimeterPlanner.js";
import { OpeningDefensePlanner } from "../ai/OpeningDefensePlanner.js";
import { EconomicRaidPlanner } from "../ai/EconomicRaidPlanner.js";
import { BreakthroughDoctrine } from "../ai/BreakthroughDoctrine.js";
import { HarvesterTrafficController } from "./HarvesterTrafficController.js";
import { CoreCollisionSystem } from "./CoreCollisionSystem.js";

/** Owns the deterministic-in-a-step offline simulation and local transport. */
class OfflineEngine {
  /** Creates an isolated simulation API without timers, DOM or Canvas. */
  static createHeadless() { return this.boot({headless:true}); }
  static boot({headless=false}={}) {

const MAP_SCALE=1.5, W = 3600, H = 2325;
const MAP_NAMES={fracture:'FRACTURE BASIN',drylands:'IRON FLATS',twin:'TWIN CROSSING'};
let activeMap='fracture';
let ACTIVE_SPAWNS=[[280,780],[2120,780]];
function isAlly(g,a,b){return a===b || g.alliances?.[a]===g.alliances?.[b];}
function hostile(g,a,b){return !isAlly(g,a,b);}
function mapSpawnPositions(n){
  const original=n<=2?[[280,780],[2120,780]]:[[310,370],[315,1165],[2090,370],[2085,1165]].slice(0,n);
  return original.map(([x,y])=>[Math.round(x*MAP_SCALE),Math.round(y*MAP_SCALE)]);
}
function setActiveMap(mapId){const next=Object.prototype.hasOwnProperty.call(MAP_NAMES,mapId)?mapId:'fracture';if(activeMap!==next){activeMap=next;terrain.setMap(next);navigation.refresh();}}

// Version 2.0: observed-enemy opponent memory, adaptive counter production and fair damage classes.
// Version 1.9: shared AI brain for all difficulties: economy, defensive response,
// staging, group attacks, target selection and regrouping. Difficulty only tunes
// decision pacing, formation discipline and tactical parameters (never cheats).
// Version 1.8: controllable factory/barracks rally points, safe ore docks, listener-relative audio.
// Both sides use the exact same costs, elapsed build seconds and power modifiers.
// AI decisions are made by updateAI(), but AI never receives a production multiplier.
const PRODUCTION_RATE = 1;

const { BUILDINGS, UNITS, TRAINING } = RuleCatalog.create();
const ROOM_RE = /^[A-Z2-9]{5}$/;
const rooms = new Map();
const orePositions = [[420,430],[560,1020],[875,390],[940,1070],[890,620],[1030,1010],[1610,400],[1650,1050],[1870,490],[1930,1000],[770,750],[1640,770]];
let uid = 1;
const rand = (a,b) => a+Math.random()*(b-a);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const terrain=new TerrainMap(MAP_SCALE);
const navigation=new NavigationSystem(terrain,W,H);
const waterAt=(x,y,mapId)=>terrain.waterAt(x,y,mapId);
const onWater=(x,y)=>terrain.onWater(x,y);
const unitTouchesWater=(x,y,r)=>navigation.unitTouchesWater(x,y,r);
const drySegment=(a,b)=>navigation.drySegment(a,b);
const buildingNavigation=new BuildingNavigation({width:W,height:H});
const formations=new FormationSystem({width:W,height:H,units:UNITS});
const harvestFields=new HarvesterFieldScheduler();
const harvesterTraffic=new HarvesterTrafficController();
const coreCollision=new CoreCollisionSystem();
const defensePerimeter=new DefensePerimeterPlanner();
const aiRecovery=new EconomicRecoveryDoctrine();
const combinedArms=new CombinedArmsPlanner({UNITS,dist});
const expansionPlanner=new EconomicExpansionPlanner({BUILDINGS,UNITS,dist});
const technologyPlanner=new TechnologyPlanner({BUILDINGS,UNITS,dist});
const openingDefense=new OpeningDefensePlanner({dist,hostile,BUILDINGS,UNITS});
const allianceRelief=new AllianceReliefDoctrine({dist,isAlly,hostile,canSee,UNITS,aiPointOnLand:(x,y)=>aiPointOnLand(x,y),trackMatchEvent});
let movementGame=null;
const combatAlerts=new CombatAlertSystem();
const routeClear=(a,b,options)=>navigation.routeClear(a,b,options);
const findRoute=(a,b,options=null)=>navigation.findRoute(a,b,options);
if(!headless&&typeof window!=='undefined')window.__ironWaterAt=waterAt;
const repairSystem=new RepairSystem(BUILDINGS);
const repairCreditsPerHp=(b)=>repairSystem.creditsPerHp(b);
const remainingRepairCost=(b)=>repairSystem.remainingCost(b);
const applyBuildingRepair=(g,b,dt)=>repairSystem.apply(g,b,dt);
const combatRules=new CombatRules();
const combatEffectiveness=(attacker,target,targetKind)=>combatRules.effectiveness(attacker,target,targetKind);
// Terrain and A* navigation are instantiated above as independent services.
const asType=(t, defs)=>typeof t==='string' && Object.prototype.hasOwnProperty.call(defs,t);
function makeEntity(type, team, x, y, building, extras={}) {
  const def=(building?BUILDINGS:UNITS)[type];
  return {id:uid++,type,team,x,y,hp:def.hp,maxHp:def.hp,r:def.r,rally:null,kind:building?'building':'unit',progress:1,angle:(ACTIVE_SPAWNS[team]?.[0]??280)<W/2?0:Math.PI,turretAngle:(ACTIVE_SPAWNS[team]?.[0]??280)<W/2?0:Math.PI,cd:rand(0,.5),queue:[],order:null,carry:0,...extras};
}
function newMatchStats(total){return Array.from({length:total},()=>({
  unitsProduced:0,unitsLost:0,unitKills:0,buildingsBuilt:0,buildingsLost:0,buildingsDestroyed:0,
  oreDelivered:0,damageDealt:0,damageTaken:0,damageToUnits:0,damageToBuildings:0,
  damageTakenUnits:0,damageTakenBuildings:0,creditsSpent:0,repairSpent:0,
  creditsSpentUnits:0,creditsSpentBuildings:0,creditsRefunded:0,creditsEarnedFromSales:0,
  buildingsSold:0,buildingsSoldByType:{},harvesterDeliveries:0,
  harvesterTrafficReroutes:0,harvesterWaitingSeconds:0,
  shotsFired:0,shotsAtUnits:0,shotsAtBuildings:0,repairHpRestored:0,repairsCompleted:0,
  unitValueDestroyed:0,unitValueLost:0,buildingValueDestroyed:0,buildingValueLost:0,
  firstShotAt:null,firstDamageTakenAt:null,firstUnitKillAt:null,firstUnitLossAt:null,
  firstBuildingKillAt:null,firstBuildingLossAt:null,
  unitsProducedByType:{},unitsLostByType:{},unitKillsByType:{},
  buildingsBuiltByType:{},buildingsLostByType:{},buildingsDestroyedByType:{},
  damageByAttackerType:{},damageByVictimType:{}
}));}
function statCount(bucket,key,value=1){bucket[key]=(bucket[key]||0)+value;}
function trackMatchEvent(g,kind,team,detail={}){
 if(!g.matchEvents)g.matchEvents=[];
 // Retain the newest events even in long matches; never silently stop logging.
 if(g.matchEvents.length>=4000){g.matchEvents.shift();g.droppedMatchEvents=(g.droppedMatchEvents||0)+1;}
 g.matchEvents.push({second:Math.round(g.elapsed),kind,team,...detail});
}
const coalitionDiagnostics=new CoalitionDiagnostics({dist,hostile,canSee,UNITS,trackMatchEvent});
function recordStatsSnapshot(g,force=false){
 if(!force&&g.elapsed<(g.nextStatsSample||30))return;
 if(!force)g.nextStatsSample=Math.floor(g.elapsed/30)*30+30;
 if(!g.statTimeline)g.statTimeline=[];
 if(g.statTimeline.length>=240)return;
 const snapshot={second:Math.round(g.elapsed),factions:g.players.map((_,t)=>{
  const living=g.entities.filter(e=>e.team===t&&e.hp>0);
  const units=living.filter(e=>e.kind==='unit'),buildings=living.filter(e=>e.kind==='building');
  const fighters=units.filter(e=>(UNITS[e.type]?.damage||0)>0);
  const state=g.aiState[t]||{};
  return {team:t,credits:Math.floor(g.credits[t]),oreDelivered:Math.round(g.matchStats[t].oreDelivered),
    creditsSpent:Math.round(g.matchStats[t].creditsSpent),units:units.length,combatUnits:fighters.length,
    idleCombatUnits:fighters.filter(e=>!e.order&&!e.autoTargetId).length,
    harvesters:units.filter(e=>e.type==='harvester').length,
    structures:buildings.length,queuedUnits:buildings.reduce((n,e)=>n+(e.queue?.length||0),0),
    armyValue:Math.round(units.reduce((n,e)=>n+(UNITS[e.type]?.cost||0),0)),
    structureValue:Math.round(buildings.reduce((n,e)=>n+(BUILDINGS[e.type]?.cost||1800),0)),
    hp:Math.round(living.reduce((n,e)=>n+e.hp,0)),kills:g.matchStats[t].unitKills,
    losses:g.matchStats[t].unitsLost,damageDealt:Math.round(g.matchStats[t].damageDealt),
    wave:sstateNum(state.waveIndex),
    // Sample *living* fighters only: roster IDs may be stale until the next
    // CPU decision after combat deaths. Historical golden replay is frozen.
    assaultUnits:g.unitSeparationEnabled===false?(state.attackIds||[]).length:
      fighters.filter(e=>(state.attackIds||[]).includes(e.id)).length,
    guardUnits:g.unitSeparationEnabled===false?(state.guardIds||[]).length:
      fighters.filter(e=>(state.guardIds||[]).includes(e.id)).length,
    reinforcements:sstateNum(state.reinforcements)};
 })};
 if(force&&g.statTimeline.length&&g.statTimeline[g.statTimeline.length-1].second===snapshot.second){g.statTimeline[g.statTimeline.length-1]=snapshot;return;}
 g.statTimeline.push(snapshot);
}
function sstateNum(v){return Number.isFinite(v)?v:0;}

function matchResult(g,t){
  if(g.eliminationReasons[t]==='surrendered')return 'SURRENDERED';
  const standing=g.entities.some(e=>e.team===t&&e.kind==='building'&&e.hp>0);
  if(!standing)return 'ELIMINATED';
  if(g.winningAlliance!==null)return g.alliances[t]===g.winningAlliance?'VICTORY':'SURVIVED';
  return 'STANDING';
}
function finalMatchReport(g){
 recordStatsSnapshot(g,true);
 return {schemaVersion:3,gameVersion:'2.5.2',durationSeconds:Math.round(g.elapsed),
  mapId:g.mapId,difficulty:g.difficulty,cpuCount:g.cpuCount,mode:g.mode,
  alliances:[...g.alliances],initialCredits:1350,snapshotPeriodSeconds:30,
  startingInventory:g.startingInventory||[],
  notes:[g.legacyEconomy?'Starting HQ, Refinery, two Harvesters and two Rifle Squads are not counted as produced.':'Starting Command Core and two Rifle Squads are not counted as produced. Each purchased Refinery includes one Harvester, counted when spawned; additional Harvesters are paid unit jobs.',
    'Damage means actual hit-point loss, excluding overkill.',
    'Credits spent excludes refunded queued orders; sales proceeds are tracked separately.',
    'Timeline is sampled every 30 seconds plus the final result.',
    'Coalition predicted ETA is approach arrival; first shot is measured separately.',
    'In-range and ready-but-not-firing durations are sampled estimates, not proof of a specific AI defect.'],
  factions:g.matchStats.map((st,t)=>{
    const living=g.entities.filter(e=>e.team===t&&e.hp>0);
    const ai=g.aiState[t]||{};
    return {team:t,alliance:g.alliances[t],result:matchResult(g,t),
      ...Object.fromEntries(Object.entries(st).map(([k,v])=>[k,typeof v==='number'?Math.round(v):v])),
      creditsRemaining:Math.floor(g.credits[t]),
      remainingUnitTypes:countTypes(living.filter(e=>e.kind==='unit')),
      remainingBuildingTypes:countTypes(living.filter(e=>e.kind==='building')),
      military:{attackWaves:ai.waveIndex||0,retreats:ai.retreats||0,
       reinforcementsSent:ai.reinforcements||0,phaseTransitions:ai.phaseTransitions||{},
       currentPhase:ai.phase||'none',lastEngagementRatio:Number.isFinite(ai.lastEngagementRatio)?Math.round(ai.lastEngagementRatio*100)/100:null,
       lastProjectedRisk:Number.isFinite(ai.lastProjectedRisk)?Math.round(ai.lastProjectedRisk*100)/100:null,
       firstAssaultAt:ai.firstAssaultAt??null,peakWaveSize:ai.peakWaveSize||0,
       economyStalled:!!ai.economyStalled,recentOreIncome:ai.economyLastWindowIncome??null,
       economyRecoveryActions:ai.economyRecoveryActions||0,
       alliedReliefDispatched:ai.reliefDispatches||0,
       alliedReliefGroups:ai.reliefGroupsDispatched||0,
       alliedReliefArrived:ai.reliefArrivedUnits||0,
       alliedReliefGroupsArrived:ai.reliefGroupsArrived||0,
       alliedReliefDamage:Math.round(ai.reliefDamage||0),
       alliedReliefCombatants:ai.reliefCombatants||0,
       alliedCounterRaidUnits:ai.counterRaidUnits||0,
       alliedCounterRaidDamage:Math.round(ai.counterRaidDamage||0),
       rushAlerts:ai.rushAlerts||0,
       infantryFloodEpisodes:ai.infantryFloodEpisodes||0,
       peakVisibleInfantry:ai.peakVisibleInfantry||0,
       peakRecentInfantry:ai.peakRecentInfantry||0,
       openingWaveBlocks:ai.openingWaveBlocks||0,
       counterScoutsQueued:ai.counterScoutsQueued||0,
       counterPressureWaves:ai.counterPressureWaves||0,
       counterPressureDamage:Math.round(ai.counterPressureDamage||0),
       breakthroughSorties:ai.breakthroughSorties||0,
       breakthroughDamage:Math.round(ai.breakthroughDamage||0),
       economicRaids:ai.economicRaids||0,
       productiveRaids:ai.productiveRaids||0,raidOutcomes:ai.raidOutcomes||{},
       ffaRetargets:ai.ffaRetargets||0,reconMissions:ai.reconMissions||0,riskBlocks:ai.riskBlocks||0,
       economicRaidDamage:Math.round((ai.economicRaidDamage||0)+(ai.reconRaidDamage||0)),
       economicTargetsDamaged:Math.round(ai.economicTargetsDamaged||0),
       economicDamageByTarget:Object.fromEntries(Object.entries(ai.economicPressureByTeam||{})
         .map(([team,hp])=>[team,Math.round(hp)])),
       sustainedReinforcementBatches:ai.sustainedReinforcementBatches||0,
       defenseAlerts:ai.defenseAlerts||0,
       armorAlerts:ai.armorAlerts||0,
       defenseOrders:ai.defenseOrders||0,
       defenseDamage:Math.round(ai.defenseDamage||0),
       defenseArmorKills:ai.defenseArmorKills||0,
       pressureSorties:ai.pressureSorties||0,
       alliedCounterRaids:ai.counterRaidsLaunched||0,
       coalitionReschedules:ai.coalitionReschedules||0,
       coalitionLateMisses:ai.coalitionLateMisses||0,
       waveTargets:ai.waveTargetCounts||{},
       targetChanges:ai.targetChanges||0,
       coalitionWaveId:ai.coalitionWaveId||null,
       coalitionExpectedContact:ai.coalitionETA??null,
       coalitionActualContact:ai.coalitionContactAt??null,
       coalitionApproachArrival:ai.coalitionApproachAt??null,
       coalitionFirstShotAt:ai.coalitionFirstShotAt??null,
       coalitionReleaseAt:ai.coalitionReleasedAt??null,
       engagement:coalitionDiagnostics.report(g,t),
       ...(ai.strategicCommandStats?{strategicCommand:ai.strategicCommandStats}:{}),
       ...(ai.investmentStats?{investment:{...ai.investmentStats,active:ai.investment||null,lastPaid:ai.lastInvestmentPaid||null}}:{}),
       ...(ai.productionLanes?{productionLanes:Object.fromEntries(Object.entries(ai.productionLanes).map(([type,stats])=>[type,Object.fromEntries(Object.entries(stats).map(([key,v])=>[key,Math.round(v)]))]))}:{})}}
  }), matchups:g.matchups||[],timeline:g.statTimeline||[],events:g.matchEvents||[],
  droppedMatchEvents:g.droppedMatchEvents||0};
}
function countTypes(entities){const types={};for(const e of entities)statCount(types,e.type);return types;}

function createGame(mode,opts={}) {
  const cpuCount=mode==='solo'?clamp(Math.floor(Number(opts.cpuCount)||1),1,3):1;
  const total=mode==='solo'?cpuCount+1:2;
  const mapId=Object.prototype.hasOwnProperty.call(MAP_NAMES,opts.mapId)?opts.mapId:'fracture';
  const difficulty=['easy','normal','hard'].includes(opts.difficulty)?opts.difficulty:'normal';
  const teams=['A','B','C','D'];
  let alliances=Array.from({length:total},(_,i)=>i===0?'A':String(opts.alliances?.[i]||'B'));
  alliances=alliances.map(v=>teams.includes(v)?v:'B');
  if(mode==='solo'&&alliances.every(v=>v==='A'))alliances[total-1]='B';
  setActiveMap(mapId);
  const spawns=mapSpawnPositions(total);ACTIVE_SPAWNS=spawns;
  const mapOreBase=mapId==='drylands'?[[400,250],[490,550],[480,970],[420,1310],[870,340],[930,1140],[1520,390],[1520,1180],[1910,240],[1940,560],[1880,970],[1950,1330],[1120,600],[1320,930]]:orePositions;
  // Deposits hold three times as much ore to support longer matches.
  // Extra ore deposits create multiple expansion options on the enlarged maps;
  // keep placement symmetric and exclude water on river maps.
  const newDeposits=[[330,640],[320,910],[620,220],[690,1320],[870,1260],
                     [2070,640],[2080,910],[1780,220],[1710,1320],[1530,1260]];
  const mapOre=[...mapOreBase,...newDeposits].filter(([x,y])=>!onWater(x*MAP_SCALE,y*MAP_SCALE)).map(([x,y])=>[Math.round(x*MAP_SCALE),Math.round(y*MAP_SCALE)]);
  const game={code:'',mode,mapId,difficulty,cpuCount,alliances,spawns,players:Array(total).fill(null),credits:Array(total).fill(1350),buildJobs:Array(total).fill(null),entities:[],ore:mapOre.map(([x,y],i)=>({id:30000+i,x,y,amount:7800+(i%4)*1200})), shots:[],seq:0,elapsed:0,ended:false,winner:null,winningAlliance:null,eliminatedTeams:Array(total).fill(false),eliminationReasons:Array(total).fill(null),matchStats:newMatchStats(total),
    matchups:Array.from({length:total},()=>Array.from({length:total},()=>({damage:0,unitKills:0,buildingKills:0,shots:0}))),
    statTimeline:[],matchEvents:[],legacyEconomy:headless&&(opts.legacyEconomy===true||opts.unitSeparationEnabled===false),unitSeparationEnabled:!headless||opts.unitSeparationEnabled!==false,nextStatsSample:30,surrenderTimers:Array(total).fill(0),coalitionOps:Object.create(null),aiState:Array.from({length:total},()=>({think:4,wave:0,waveIndex:0,phase:'gather',phaseSince:0,lastAssault:0,attackIds:[],guardIds:[],regroupIds:[],waveSize:0,staging:null,targetTeam:null,targetId:null,decide:0,lastPlan:0,defendIds:[],lastDefense:0})),simAcc:0,connectedAt:Date.now(),emptySince:null};
  for(let t=0;t<total;t++) {
    const b=spawns[t],dir=b[0]<W/2?1:-1,dy=b[1]<H/2?1:-1;
    game.entities.push(makeEntity('hq',t,b[0],b[1],true));
    if(game.legacyEconomy){
      game.entities.push(makeEntity('refinery',t,b[0]+dir*110,b[1]+dy*110,true));
      game.entities.push(makeEntity('harvester',t,b[0]+dir*172,b[1]+dy*105,false,{order:{type:'harvest'}}));
      game.entities.push(makeEntity('harvester',t,b[0]+dir*165,b[1]-dy*115,false,{order:{type:'harvest'}}));
    }
    game.entities.push(makeEntity('ranger',t,b[0]+dir*105,b[1]+20,false));
    game.entities.push(makeEntity('ranger',t,b[0]+dir*135,b[1]+60,false));
  }
  // Correct legacy starting-unit positions that intersect a refinery footprint.
  // Only new simulations use this; frozen historical fixtures remain unchanged.
  if(game.unitSeparationEnabled){
    const structures=buildingNavigation.structures(game);
    for(const u of game.entities.filter(e=>e.kind==='unit')){
      const options=buildingNavigation.routeOptions(game,u);
      if(options.blocked(u.x,u.y)){
        const safe=buildingNavigation.accessibleGoal({x:u.x,y:u.y},options,u,unitTouchesWater);
        if(!options.blocked(safe.x,safe.y)){u.x=safe.x;u.y=safe.y;}
      }
    }
  }
  // Initial resources must have usable docking space around the starting base.
  // The same deterministic relocation applies to every faction / difficulty.
  for(const ore of game.ore){
    const occupiedByBase=(x,y)=>game.entities.some(e=>e.kind==='building' && Math.hypot(x-e.x,y-e.y)<e.r+110);
    if(!occupiedByBase(ore.x,ore.y))continue;
    const origin={x:ore.x,y:ore.y};let relocated=false;
    for(const radius of [105,165,225,285,350]){
      for(let i=0;i<16;i++){
        const angle=i*2*Math.PI/16;
        const x=clamp(origin.x+radius*Math.cos(angle),100,W-100),y=clamp(origin.y+radius*Math.sin(angle),100,H-100);
        if(onWater(x,y)||occupiedByBase(x,y)||game.ore.some(o=>o!==ore&&Math.hypot(o.x-x,o.y-y)<115))continue;
        // Keep resources on the side of the map on which they were placed.
        if((origin.x<W/2)!==(x<W/2))continue;
        ore.x=Math.round(x);ore.y=Math.round(y);relocated=true;break;
      }
      if(relocated)break;
    }
  }
  coalitionDiagnostics.init(game);
  combatAlerts.init(game);
  game.startingInventory=game.players.map((_,t)=>({
    units:countTypes(game.entities.filter(e=>e.team===t&&e.kind==='unit')),
    buildings:countTypes(game.entities.filter(e=>e.team===t&&e.kind==='building'))
  }));
  return game;
}
const economySystem=new EconomySystem(BUILDINGS);
const powerOf=(g,t)=>economySystem.powerOf(g,t);
const powerRate=(g,t)=>economySystem.powerRate(g,t)*PRODUCTION_RATE;
function publicState(g) {
  return {type:'state',code:g.code,mode:g.mode,seq:g.seq,elapsed:Math.round(g.elapsed),credits:g.credits,buildJobs:g.buildJobs,power:g.players.map((_,t)=>powerOf(g,t)),entities:g.entities,ore:g.ore,shots:g.shots,attackAlerts:g.attackAlerts,ended:g.ended,winner:g.winner,winningAlliance:g.winningAlliance,eliminatedTeams:g.eliminatedTeams,connected:g.players.map(p=>!!p&&p.ws?.open===true),mapId:g.mapId,difficulty:g.difficulty,alliances:g.alliances,spawns:g.spawns,cpuCount:g.cpuCount};
}
function send(ws,obj){if(ws&&ws.open) ws.receive(obj);}
function broadcast(g,obj){for (const p of g.players) if(p)send(p.ws,obj);}
function randomCode(){const alpha='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<5;i++)s+=alpha[Math.floor(Math.random()*alpha.length)];return s;}
function newRoom(mode,opts={}){let code;do{code=randomCode()}while(rooms.has(code));let g=createGame(mode,opts);g.code=code;rooms.set(code,g);return g;}
function getEntity(g,id){return g.entities.find(e=>e.id===id&&e.hp>0);}
function nearest(list,obj){let best=null,short=Infinity;for(const e of list){const d=dist(e,obj);if(d<short){short=d;best=e;}}return best;}
function occupied(g,x,y,r,skip){if(onWater(x,y)||onWater(x-r*.64,y)||onWater(x+r*.64,y)||onWater(x,y-r*.64)||onWater(x,y+r*.64))return true;return g.entities.some(e=>e.id!==skip && e.hp>0 && dist(e,{x,y}) < e.r+r+16);}
function nearOre(g,x,y,r){return g.ore.some(o=>dist(o,{x,y}) < r+55);}
function hasActive(g,t,type){return g.entities.some(e=>e.team===t&&e.type===type&&e.kind==='building'&&e.hp>0&&e.progress>=1);}
// Repairing a completely destroyed structure is impossible. Repair price is based
// on the replacement cost, not on a flat click fee; original HQs have a notional
// construction value so repairing the starting Command Core is not free.
// Both human and AI factions obey the same prerequisite gates.
function unlocked(g,t,def){return !def.requires||hasActive(g,t,def.requires);}
function unitSight(e){return UNITS[e.type]?.sight||({harvester:190,mcv:240,ranger:275,rocket:295,scout:450,tank:320}[e.type]||300);}
function entitySight(e){return e.kind==='building'?(BUILDINGS[e.type]?.sight||({hq:410,radar:400,bunker:280,turret:320}[e.type]||260)):unitSight(e);}
let aiVisibilityCache=null;
function canSee(g,t,target){
  const cache=aiVisibilityCache?.game===g&&aiVisibilityCache.team===t?aiVisibilityCache:null;
  if(cache&&target.id!=null&&cache.values.has(target.id))return cache.values.get(target.id);
  const visible=(cache?cache.global:hasActive(g,t,'radar')&&hasActive(g,t,'tech')&&!powerOf(g,t).low)||isAlly(g,t,target.team)||
    (cache?cache.sources:g.entities).some(e=>(cache||isAlly(g,t,e.team)&&e.hp>0&&e.progress>=1)&&dist(e,target)<entitySight(e)+target.r*.30);
  if(cache&&target.id!=null)cache.values.set(target.id,visible);
  return visible;
}
function refreshAIVisibility(g,t){return {game:g,team:t,global:hasActive(g,t,'radar')&&hasActive(g,t,'tech')&&!powerOf(g,t).low,values:new Map(),sources:g.entities.filter(e=>isAlly(g,t,e.team)&&e.hp>0&&e.progress>=1)};}

function revokeTechJobs(g,t){
 if(hasActive(g,t,'tech'))return;
 let refund=0;
 for(const b of g.entities){if(b.team!==t||b.kind!=='building'||!b.queue?.length)continue;
   b.queue=b.queue.filter(q=>{if(UNITS[q.type]?.requires!=='tech')return true;refund+=UNITS[q.type].cost;return false;});
 }
 if(refund){g.credits[t]+=refund;g.matchStats[t].creditsSpent=Math.max(0,g.matchStats[t].creditsSpent-refund);
    g.matchStats[t].creditsSpentUnits=Math.max(0,g.matchStats[t].creditsSpentUnits-refund);
    g.matchStats[t].creditsRefunded+=refund;msg(g,t,`Tech Center lost: advanced orders refunded (+${refund})`);}
}
function hasHQ(g,t){return g.entities.some(e=>e.team===t&&e.type==='hq'&&e.kind==='building'&&e.hp>0&&e.progress>=1);}
function hasConstructionReach(g,t,x,y){return g.entities.some(e=>e.team===t&&e.kind==='building'&&e.hp>0&&e.progress===1&&dist(e,{x,y})<=360);}
function msg(g,t,text){broadcast(g,{type:'notice',text,team:t});}
const constructionSystem=new ConstructionSystem({BUILDINGS,UNITS,asType,hasHQ,unlocked,occupied,nearOre,hasConstructionReach,makeEntity,statCount,msg,send,W,H,powerRate,releaseIncludedHarvester:(g,b)=>productionSystem.releaseIncludedHarvester(g,b)});
const productionLanePlanner=new ProductionLanePlanner({UNITS,TRAINING,unlocked});
const continuousPlanner=new ContinuousProductionPlanner({UNITS,TRAINING,unlocked,lanes:productionLanePlanner});
const productionSystem=new ProductionSystem({UNITS,TRAINING,asType,getEntity,unlocked,send,clamp,powerRate,W,H,occupied,makeEntity,statCount});
function command(g,t,msgIn){
  const planning=aiVisibilityCache?.game===g;
  if(planning)aiVisibilityCache=null;
  try{return executeCommand(g,t,msgIn);}finally{if(planning)aiVisibilityCache=refreshAIVisibility(g,t);}
}
function executeCommand(g,t,msgIn){
  movementGame=g;
  setActiveMap(g.mapId);ACTIVE_SPAWNS=g.spawns;
  if(g.ended || !Number.isInteger(t)||t<0||t>=g.players.length || !msgIn || typeof msgIn!=='object')return;
  if(g.eliminatedTeams?.[t])return;
  const a=msgIn.action;
  if(a==='toggleRepair') {
    const b=getEntity(g,Number(msgIn.buildingId));
    if(!b||b.team!==t||b.kind!=='building'||b.progress<1)return;
    if(b.repairing){b.repairing=false;msg(g,t,BUILDINGS[b.type].name+' repair stopped');return;}
    if(b.hp>=b.maxHp-.0001)return send(g.players[t]?.ws,{type:'error',text:'Building is already at full integrity'});
    if(g.credits[t]<=0)return send(g.players[t]?.ws,{type:'error',text:'Not enough credits to begin repairs'});
    b.repairing=true;
    msg(g,t,BUILDINGS[b.type].name+' repairing · credits deducted over time');
  } else if(a==='prepareBuild') {
    constructionSystem.prepareBuild(g,t,msgIn);
  } else if(a==='placeBuild') {
    constructionSystem.placeBuild(g,t,msgIn);
  } else if(a==='cancelBuild') {
    constructionSystem.cancelBuild(g,t,msgIn);
  } else if(a==='train') {
    productionSystem.train(g,t,msgIn);
  } else if(a==='setRally') {
    const b=getEntity(g,Number(msgIn.buildingId)),x=Number(msgIn.x),y=Number(msgIn.y);
    if(!b||b.team!==t||b.kind!=='building'||!['barracks','factory'].includes(b.type)||!Number.isFinite(x)||!Number.isFinite(y))return;
    if(x<25||x>W-25||y<25||y>H-25||unitTouchesWater(x,y,27))
      return send(g.players[t]?.ws,{type:'error',text:'Choose a land rally destination'});
    const route=findRoute({x:b.x,y:b.y},{x,y});
    if(!route.length)return send(g.players[t]?.ws,{type:'error',text:'Rally destination is unreachable'});
    b.rally={x:Math.round(x),y:Math.round(y)};
    msg(g,t,`${BUILDINGS[b.type].name} rally point refined`);
  } else if(a==='sell') {
    const b=getEntity(g,Number(msgIn.buildingId));
    if(!b||b.team!==t||b.kind!=='building')return;
    // No free credits from the zero-cost original Command Center.
    const ratio=clamp(b.hp/b.maxHp,0,1);
    const refund=Math.floor((BUILDINGS[b.type].cost||0)*0.60*ratio);
    const returned=(b.queue||[]).reduce((sum,q)=>sum+(UNITS[q.type]?.cost||0),0);
    g.credits[t]+=refund+returned;
    g.matchStats[t].creditsEarnedFromSales+=refund;
    g.matchStats[t].creditsRefunded+=returned;
    g.matchStats[t].creditsSpent=Math.max(0,g.matchStats[t].creditsSpent-returned);
    g.matchStats[t].creditsSpentUnits=Math.max(0,g.matchStats[t].creditsSpentUnits-returned);
    g.matchStats[t].buildingsSold++;statCount(g.matchStats[t].buildingsSoldByType,b.type);
    g.entities=g.entities.filter(e=>e.id!==b.id);
    if(b.type==='tech')revokeTechJobs(g,t);
    g.shots.push({id:uid++,x:b.x,y:b.y,tx:b.x,ty:b.y,team:t,weapon:'sell',ttl:.45});
    msg(g,t,`${BUILDINGS[b.type].name} sold · +${refund+returned} credits`);
  } else if(a==='deploy') {
    const u=getEntity(g,Number(msgIn.unitId));
    if(!u||u.team!==t||u.type!=='mcv'||u.kind!=='unit')return;
    const def=BUILDINGS.hq;
    if(u.x<def.r+35||u.x>W-def.r-35||u.y<def.r+35||u.y>H-def.r-35||
      occupied(g,u.x,u.y,def.r,u.id)||nearOre(g,u.x,u.y,def.r))
       return send(g.players[t]?.ws,{type:'error',text:'MCV needs clear ground away from structures and ore'});
    g.entities=g.entities.filter(e=>e.id!==u.id);
    g.entities.push(makeEntity('hq',t,u.x,u.y,true));g.matchStats[t].buildingsBuilt++;statCount(g.matchStats[t].buildingsBuiltByType,'hq');
    g.shots.push({id:uid++,x:u.x,y:u.y,tx:u.x,ty:u.y,team:t,weapon:'deploy',ttl:.45});
    msg(g,t,'MCV deployed · Command Center operational');
  } else if(a==='order') {
    if(!Array.isArray(msgIn.ids)||msgIn.ids.length>100)return;
    const ids=new Set(msgIn.ids.map(Number));const units=g.entities.filter(e=>ids.has(e.id)&&e.team===t&&e.kind==='unit');
    const targetId=Number(msgIn.targetId),target=getEntity(g,targetId);
    let p={x:Number(msgIn.x),y:Number(msgIn.y)};
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return;
    p.x=clamp(p.x,20,W-20);p.y=clamp(p.y,20,H-20);
    if(target && hostile(g,t,target.team) && canSee(g,t,target) && msgIn.mode!=='move') {
      formations.assign(units.filter(u=>u.type!=='harvester'),target,'attack',target);
    } else if((target&&isAlly(g,t,target.team))||msgIn.mode==='move') {
      formations.assign(units,p,'move');
    } else if(msgIn.mode==='attackmove') {
      formations.assign(units.filter(u=>u.type!=='harvester'),p,'attackmove');
    } else {
      const ore=g.ore.find(o=>o.id===targetId);
      if(ore){for(const u of units)if(u.type==='harvester'){u.order={type:'harvest',oreId:ore.id,manualOre:true};harvestFields.release(u);u.nav=null;}}
      else formations.assign(units,p,'move');
    }
  } else if(a==='harvest'){
    if(!Array.isArray(msgIn.ids)||msgIn.ids.length>100)return;
    const ids=new Set(msgIn.ids.map(Number));for(const u of g.entities)if(ids.has(u.id)&&u.team===t&&u.type==='harvester'){u.order={type:'harvest'};harvestFields.release(u);u.nav=null;}
  }
}
function moveToward(u,at,dt,stop=0,routeOptions=null) {
  const modern=movementGame?.unitSeparationEnabled!==false;
  if(!modern){
    // Exact historical movement, retained only for the frozen v2.4.7 fixtures.
    const d=dist(u,at);if(d<=stop+1)return true;
    const goal={x:clamp(at.x,20,W-20),y:clamp(at.y,20,H-20)};
    const mode=routeOptions?'safe-harvest':'normal';
    const nextUnsafe=routeOptions&&u.nav?.path?.length&&!routeClear(u,u.nav.path[0],routeOptions);
    if(!u.nav||u.nav.mode!==mode||Math.hypot(u.nav.goal.x-goal.x,u.nav.goal.y-goal.y)>45||nextUnsafe){
      u.nav={goal,path:findRoute(u,goal,routeOptions),mode};
    }
    while(u.nav.path.length&&dist(u,u.nav.path[0])<6)u.nav.path.shift();
    const next=u.nav.path[0];if(!next)return d<=stop+4;
    const remaining=dist(u,next);if(remaining<1){u.nav.path.shift();return false;}
    const step=Math.min(remaining,Math.max(0,remaining-(u.nav.path.length===1?Math.max(0,stop):0)),UNITS[u.type].speed*dt);
    const dx=(next.x-u.x)/remaining,dy=(next.y-u.y)/remaining;
    const nx=clamp(u.x+dx*step,20,W-20),ny=clamp(u.y+dy*step,20,H-20);
    if(unitTouchesWater(nx,ny,u.r)||!drySegment(u,{x:nx,y:ny})){u.nav=null;return false;}
    u.x=nx;u.y=ny;u.angle=Math.atan2(dy,dx);if(u.type==='harvester')u.turretAngle=u.angle;
    if(dist(u,next)<7)u.nav.path.shift();
    return dist(u,goal)<=stop+4 || (u.nav.path.length===0&&onWater(goal.x,goal.y));
  }
  const d=dist(u,at);
  // Orders settle at a small destination tolerance; no physical hull separation
  // is needed because only the 10%-diameter central core is solid.
  const finalTolerance=u.order?.formationId!=null?Math.max(stop+1,Math.min(13,u.r*.65)):stop+1;
  if(d<=finalTolerance){u.coreBypass=null;return true;}
  const rules=buildingNavigation.routeOptions(movementGame,u,routeOptions);
  let goal={x:clamp(at.x,20,W-20),y:clamp(at.y,20,H-20)};
  if(at.kind&&stop>0){
    const spread=u.order?.formationId!=null?((u.order.slot%5)-2)*.12:0;
    const bearing=Math.atan2(u.y-at.y,u.x-at.x)+spread;
    // Weapon-range stand-off is independent of collision (and remains intact).
    const reach=Math.max(coreCollision.clearance(u,at)+1,stop-9);
    goal={x:clamp(at.x+Math.cos(bearing)*reach,20,W-20),
          y:clamp(at.y+Math.sin(bearing)*reach,20,H-20)};
  }
  if(rules.blocked(goal.x,goal.y))goal=buildingNavigation.accessibleGoal(goal,rules,u,unitTouchesWater);
  // A fully occupied core at the exact endpoint is not a reason to circle.
  // Settle close to it if already within one unit body diameter of the order.
  if(!at.kind&&(u.order?.type==='move'||u.order?.type==='attackmove')&&
      dist(u,goal)<Math.max(22,u.r*2)&&movementGame.entities.some(v=>
        v!==u&&v.kind==='unit'&&v.hp>0&&
        dist(v,goal)<coreCollision.clearance(u,v)+1.5)){
    u.nav=null;u.coreBypass=null;
    return true;
  }
  const mode=routeOptions?'safe-harvest':'normal';
  const nextUnsafe=u.nav?.path?.length&&!navigation.routeClear(u,u.nav.path[0],rules);
  if(!u.nav||u.nav.mode!==mode||Math.hypot(u.nav.goal.x-goal.x,u.nav.goal.y-goal.y)>45||nextUnsafe){
    u.nav={goal,path:navigation.findRoute(u,goal,rules),mode};
    u.coreBypass=null;
  }
  if(u.nav.path.length>1&&movementGame.elapsed>=(u.nextRouteSimplifyAt||0)){
    u.nextRouteSimplifyAt=movementGame.elapsed+1;
    if(navigation.routeClear(u,goal,rules))u.nav.path=[goal];
  }
  while(u.nav.path.length&&dist(u,u.nav.path[0])<(u.nav.path.length===1?.75:6))u.nav.path.shift();
  const next=u.nav.path[0];if(!next)return d<=stop+4;
  const speed=u.order?.formationSpeed?Math.min(UNITS[u.type].speed,u.order.formationSpeed):UNITS[u.type].speed;
  const segmentOK=(a,b)=>a.x>=20+u.r&&a.x<=W-20-u.r&&a.y>=20+u.r&&a.y<=H-20-u.r&&
    b.x>=20+u.r&&b.x<=W-20-u.r&&b.y>=20+u.r&&b.y<=H-20-u.r&&
    navigation.routeClear(a,b,rules);
  const now=movementGame.elapsed;
  if(u.coreBypass){
    const bypass=u.coreBypass;
    if(now>bypass.expiresAt||dist({x:bypass.goalX,y:bypass.goalY},next)>45)u.coreBypass=null;
    else{
      const point=bypass.phase==='shift'?bypass.shift:bypass.pass;
      if(dist(u,point)<1.25){
        if(bypass.phase==='shift')bypass.phase='pass';
        else u.coreBypass=null;
      }
    }
  }
  let travel=u.coreBypass?(u.coreBypass.phase==='shift'?u.coreBypass.shift:u.coreBypass.pass):next;
  const remaining=dist(u,travel);
  if(remaining<.75){if(!u.coreBypass)u.nav.path.shift();return false;}
  const step=Math.min(remaining,Math.max(0,remaining-(u.coreBypass?0:u.nav.path.length===1?Math.max(0,at.kind?0:stop):0)),speed*dt);
  if(step<=0)return d<=stop+4;
  let dx=(travel.x-u.x)/remaining,dy=(travel.y-u.y)/remaining;
  let heading=Math.atan2(dy,dx);
  let nx=u.x+dx*step,ny=u.y+dy*step;
  if(!segmentOK(u,{x:nx,y:ny})){
    u.coreBypass=null;
    u.nav=null; // A new static obstacle requires a new A* path, not traffic steering.
    return false;
  }
  const blocker=coreCollision.blocker(u,u,{x:nx,y:ny},movementGame.entities,'unit');
  if(blocker){
    if(!u.coreBypass){
      const bypass=coreCollision.bypass(u,blocker,next,movementGame.entities,segmentOK,now);
      if(bypass)u.coreBypass=bypass;
    }else u.coreBypass=null;
    // The tiny core can be worked around next tick. No body-wide traffic lane,
    // physical pushing, speed debuff, or repeatedly changing avoidance angles.
    return false;
  }
  u.x=nx;u.y=ny;u.angle=heading;
  if(u.type==='harvester')u.turretAngle=u.angle;
  if(!u.coreBypass&&dist(u,next)<(u.nav.path.length===1?.75:7))u.nav.path.shift();
  return dist(u,at)<=stop+4 || (u.nav.path.length===0&&onWater(goal.x,goal.y));
}
// Small, symmetric rock-paper-scissors: weapon classes rather than difficulty cheats.
// Light infantry, rockets vs armor, mobile anti-infantry and siege vs structures.
function shoot(g,u,v,def) {
  u.turretAngle=Math.atan2(v.y-u.y,v.x-u.x);
  u.cd=def.cooldown;
  // Symmetric damage-type matchups make tactical counter-composition meaningful.
  // Same rules apply to human, ally and CPU units; power and build time untouched.
  const dealt=def.damage*combatEffectiveness(u.type,v.type,v.kind);
  const effectiveDamage=Math.min(Math.max(0,v.hp),dealt);
  v.hp-=dealt;
  combatAlerts.hit(g,v,effectiveDamage);
  const attacker=g.matchStats[u.team],victim=g.matchStats[v.team];
  attacker.damageDealt+=effectiveDamage;victim.damageTaken+=effectiveDamage;
  attacker.shotsFired++;
  // Attribute *actual HP damage* only to fighters currently serving a
  // relief or counter-raid mission. No telemetry counts a dispatch as combat.
  const tactical=g.aiState?.[u.team];
  if(tactical&&effectiveDamage>0){
    if((tactical.reliefIds||[]).includes(u.id)){
      tactical.reliefDamage=(tactical.reliefDamage||0)+effectiveDamage;
      tactical.reliefShotIds ||= Object.create(null);
      if(!tactical.reliefShotIds[u.id]){
        tactical.reliefShotIds[u.id]=true;
        tactical.reliefCombatants=(tactical.reliefCombatants||0)+1;
      }
    }
    if(v.kind==='building'&&g.elapsed<=(tactical.breakthroughUntil||0)&&
       tactical.breakthroughTargets?.[u.id]===v.id)
      tactical.breakthroughDamage=(tactical.breakthroughDamage||0)+effectiveDamage;
    if(v.type==='harvester'&&g.elapsed<=(tactical.economicRaidUntil||0)&&
       tactical.economicRaidTargets?.[u.id]===v.id)
      tactical.economicRaidDamage=(tactical.economicRaidDamage||0)+effectiveDamage;
    const reconRaid=tactical.reconRaid;
    if(v.type==='harvester'&&reconRaid?.id===u.id&&reconRaid.targetId===v.id&&g.elapsed<=reconRaid.until){
      reconRaid.hp+=effectiveDamage;
      tactical.reconRaidDamage=(tactical.reconRaidDamage||0)+effectiveDamage;
    }
    // Include *all* real CPU hits on paid economy / production targets, not
    // just scripted raiders. Human statistics retain their ordinary values.
    if((u.team>0||g.trainingAI)&&['harvester','refinery','factory','barracks'].includes(v.type)){
      tactical.economicTargetsDamaged=(tactical.economicTargetsDamaged||0)+effectiveDamage;
      tactical.economicPressureByTeam ||= Object.create(null);
      tactical.economicPressureByTeam[v.team]=(tactical.economicPressureByTeam[v.team]||0)+effectiveDamage;
    }
    if((tactical.counterRaidIds||[]).includes(u.id))
      tactical.counterRaidDamage=(tactical.counterRaidDamage||0)+effectiveDamage;
    if(v.kind==='building'&&v.team===tactical.counterPressureTargetTeam&&
       g.elapsed<=(tactical.counterPressureUntil||0)&&
       (tactical.attackIds||[]).includes(u.id)&&
       (tactical.counterPressureIds||[]).includes(u.id))
      tactical.counterPressureDamage=(tactical.counterPressureDamage||0)+effectiveDamage;
    if(g.unitSeparationEnabled!==false&&g.elapsed<=(tactical.defenseUntil||0)&&
       tactical.defenseAssignments?.[u.id]===v.id){
      tactical.defenseDamage=(tactical.defenseDamage||0)+effectiveDamage;
      if(v.hp<=0&&['tank','siege'].includes(v.type))
        tactical.defenseArmorKills=(tactical.defenseArmorKills||0)+1;
    }
  }
  coalitionDiagnostics.shot(g,u);
  if(v.kind==='unit'){
    attacker.shotsAtUnits++;attacker.damageToUnits+=effectiveDamage;victim.damageTakenUnits+=effectiveDamage;
  }else{
    attacker.shotsAtBuildings++;attacker.damageToBuildings+=effectiveDamage;victim.damageTakenBuildings+=effectiveDamage;
  }
  statCount(attacker.damageByAttackerType,u.type,effectiveDamage);
  statCount(attacker.damageByVictimType,v.type,effectiveDamage);
  if(attacker.firstShotAt===null)attacker.firstShotAt=Math.round(g.elapsed);
  if(victim.firstDamageTakenAt===null)victim.firstDamageTakenAt=Math.round(g.elapsed);
  const versus=g.matchups?.[u.team]?.[v.team];if(versus){versus.damage+=effectiveDamage;versus.shots++;}
  if(v.hp<=0&&v.hp+dealt>0){
    const destroyedValue=(v.kind==='unit'?UNITS[v.type]:BUILDINGS[v.type])?.cost||
      (v.type==='hq'?1800:0);
    if(v.kind==='unit'){
      attacker.unitKills++;victim.unitsLost++;
      attacker.unitValueDestroyed+=destroyedValue;victim.unitValueLost+=destroyedValue;
      statCount(attacker.unitKillsByType,v.type);statCount(victim.unitsLostByType,v.type);
      if(attacker.firstUnitKillAt===null)attacker.firstUnitKillAt=Math.round(g.elapsed);
      if(victim.firstUnitLossAt===null)victim.firstUnitLossAt=Math.round(g.elapsed);
      if(versus)versus.unitKills++;
    }else{
      attacker.buildingsDestroyed++;victim.buildingsLost++;
      attacker.buildingValueDestroyed+=destroyedValue;victim.buildingValueLost+=destroyedValue;
      statCount(attacker.buildingsDestroyedByType,v.type);
      statCount(victim.buildingsLostByType,v.type);
      if(attacker.firstBuildingKillAt===null)attacker.firstBuildingKillAt=Math.round(g.elapsed);
      if(victim.firstBuildingLossAt===null)victim.firstBuildingLossAt=Math.round(g.elapsed);
      if(versus)versus.buildingKills++;
      trackMatchEvent(g,'buildingDestroyed',u.team,{victimTeam:v.team,building:v.type,attacker:u.type});
    }
  }
  // Being struck is legitimate, short-lived combat intelligence: the shooter
  // has revealed its muzzle position. It is not global fog-of-war vision.
  v.lastHit={attackerId:u.id,at:g.elapsed,x:u.x,y:u.y};
  if(g.mode==='solo'&&(g.trainingAI||v.team>0)&&v.hp>0){
    const defenders=g.entities.filter(e=>e.kind==='unit'&&e.team===v.team&&e.hp>0&&
      UNITS[e.type]?.damage>0&&dist(e,v)<(v.kind==='building'?480:245)&&dist(e,u)<730)
      .sort((a,b)=>dist(a,v)-dist(b,v));
    let alerted=0;
    for(const guard of defenders){
      if(alerted>=(v.kind==='building'?5:3))break;
      const outsideWeaponRange=dist(guard,u)>UNITS[guard.type].range+u.r-7;
      // Existing nearby attack orders already handle foes in range. Prioritize
      // long-range attackers so static defenders cannot be kited indefinitely.
      if(!outsideWeaponRange)continue;
      // v2.4.55: retain a lawful immediate shot or an explicit regrouping move.
      // All modern difficulty profiles preserve legal orders; old revisions do not.
      // Explicit historical evaluation revisions keep their old reaction behavior.
      const reactionPolicy=policyFor(g,guard.team);
      if(AIPolicy.intelligence(g,reactionPolicy,55)&&
         (reactionPolicy.tacticalRevision==null||reactionPolicy.tacticalRevision===55||reactionPolicy.tacticalRevision===56||reactionPolicy.tacticalRevision===58||reactionPolicy.tacticalRevision===59||reactionPolicy.tacticalRevision===60||reactionPolicy.tacticalRevision===61||reactionPolicy.tacticalRevision===68||reactionPolicy.tacticalRevision===6101||
          (headless&&(g.trainingAI||g.researchTrial)&&reactionPolicy.tacticalRevision===5705))){
        const assigned=guard.order?.type==='attack'?getEntity(g,guard.order.targetId):null;
        if(assigned?.hp>0&&hostile(g,guard.team,assigned.team)&&dist(guard,assigned)<=UNITS[guard.type].range+assigned.r-8&&canSee(g,guard.team,assigned))continue;
        if(guard.order?.type==='move'&&(g.aiState[guard.team]?.regroupIds||[]).includes(guard.id))continue;
      }
      if(guard.order?.reaction&&guard.order.reactUntil>g.elapsed&&
         guard.order.targetId!==u.id&&getEntity(g,guard.order.targetId))continue;
      guard.order={type:'attack',targetId:u.id,reaction:true,reactUntil:g.elapsed+9};
      guard.nav=null;guard.lastHit={attackerId:u.id,at:g.elapsed,x:u.x,y:u.y};
      alerted++;
    }
  }
  if(g.trainingStats){
    g.trainingStats.damage[u.team]+=Math.min(Math.max(0,v.hp+dealt),dealt);
    if(v.hp<=0&&v.hp+dealt>0){
      g.trainingStats.kills[u.team]++;
      g.trainingStats.losses[v.team]++;
      g.trainingStats.killValue[u.team]+=((v.kind==='unit'?UNITS[v.type]:BUILDINGS[v.type])?.cost||0);
      g.trainingStats.lostValue[v.team]+=((v.kind==='unit'?UNITS[v.type]:BUILDINGS[v.type])?.cost||0);
      if(v.kind==='building')g.trainingStats.buildingKills[u.team]++;
    }
  }
  g.shots.push({id:uid++,x:u.x,y:u.y,tx:v.x,ty:v.y,team:u.team,weapon:u.type==='rocket'?'rocket':u.type==='shock'?'laser':['tank','siege'].includes(u.type)?'cannon':u.type==='turret'?'laser':'rifle',ttl:.32});
}
// Automatic mining remains on the original side of the central divide.
// A publicly eliminated same-side faction releases its quadrant for all commanders.
function homeTerritory(team,x,y,g=null){
 const spawns=g?.spawns||ACTIVE_SPAWNS;
 const pos=spawns[team]||[team===0?280:2120,780];
 const left=pos[0]<W/2,top=pos[1]<H/2;
 if(left?x>W/2-30:x<W/2+30){
   if(!g||g.legacyEconomy||g.unitSeparationEnabled===false||spawns.length<=2||!Number.isFinite(y))return false;
   return spawns.some((p,id)=>id!==team&&g.eliminatedTeams?.[id]&&(p[0]<W/2)!==left&&
     ((p[1]<H/2)?y<=H/2+60:y>=H/2-60));
 }
 if(spawns.length<=2||!Number.isFinite(y))return true;
 if(top?y<=H/2+60:y>=H/2-60)return true;
 return !!g&&!g.legacyEconomy&&g.unitSeparationEnabled!==false&&spawns.some((p,id)=>id!==team&&g.eliminatedTeams?.[id]&&(p[0]<W/2)===left&&(p[1]<H/2)!==top);
}
// Transit can cross the river only after a public opposite-bank elimination.
// Mining targets and ore depots remain restricted to home/captured sectors.
function harvesterTransit(g,team,x){
 if(homeTerritory(team,x))return true;
 if(g.legacyEconomy||g.unitSeparationEnabled===false||g.spawns.length<=2)return false;
 const left=g.spawns[team][0]<W/2;
 return g.spawns.some((p,id)=>g.eliminatedTeams?.[id]&&(p[0]<W/2)!==left);
}
// Keep the exact original danger geometry and arithmetic. A conservative
// axis bound avoids expensive hypot calls well outside the danger radius.
function harvesterDangerRange(g,team,e){
 if(isAlly(g,team,e.team)||e.hp<=0||e.progress<.25)return 0;
 const def=e.kind==='building'?BUILDINGS[e.type]:UNITS[e.type];
 if(e.kind==='unit'&&!(def.range>0))return 0;
 return e.kind==='building'?(def.range>0?def.range+95:e.r+155):def.range+e.r+105;
}
function harvesterDangerScore(g,team,x,y){
 let score=0;
 for(const e of g.entities){
  const range=harvesterDangerRange(g,team,e);if(!range)continue;
  const dx=x-e.x,dy=y-e.y;
  if(Math.abs(dx)>range+1||Math.abs(dy)>range+1)continue;
  const closeness=(range-Math.hypot(dx,dy))/range;
  if(closeness>0)score+=closeness;
 }
 return score;
}
function harvesterThreat(g,team,x,y){
 for(const e of g.entities){
  const range=harvesterDangerRange(g,team,e);if(!range)continue;
  const dx=x-e.x,dy=y-e.y;
  if(Math.abs(dx)>range+1||Math.abs(dy)>range+1)continue;
  if((range-Math.hypot(dx,dy))/range>0)return true;
 }
 return false;
}
// An ambushed harvester must move *out* of threatened cells. Regular safe
// routes cannot start in a dangerous cell, so this is an emergency escape.
function harvesterEscape(g,u,dt){
 const current=harvesterDangerScore(g,u.team,u.x,u.y);
 if(current<=0)return false;
 const step=UNITS.harvester.speed*dt;
 let best=null,bestScore=current;
 for(let k=0;k<24;k++){
  const a=2*Math.PI*k/24,dx=Math.cos(a),dy=Math.sin(a);
  const xx=clamp(u.x+dx*step,21,W-21),yy=clamp(u.y+dy*step,21,H-21);
  if(!harvesterTransit(g,u.team,xx)||!drySegment(u,{x:xx,y:yy})||
    (g.unitSeparationEnabled&& !buildingNavigation.segmentClear(buildingNavigation.structures(g),u.r,u,{x:xx,y:yy})))continue;
  const danger=harvesterDangerScore(g,u.team,xx,yy);
  if(danger<bestScore-0.0001){bestScore=danger;best={x:xx,y:yy,angle:a};}
 }
 if(!best)return false;
 u.x=best.x;u.y=best.y;u.angle=best.angle;u.turretAngle=best.angle;
 u.nav=null;return true;
}
function harvesterRouteRules(g,u){
 // Scoped to ONE synchronous harvester action. No hostile unit can move,
 // spawn, die or change alliance inside this action. Never share across ticks,
 // workers, or AI decisions; subsequent workers see the updated world.
 let hazards=null;
 return {
  // Shared only by route searches within this action. Grid predicates and
  // directed building edges are invariant until another entity takes a turn.
  gridCacheScope:{},
  allowed:(x)=>harvesterTransit(g,u.team,x),
  danger:(x,y)=>{
   if(!hazards)hazards=g.entities.flatMap(e=>{
    const range=harvesterDangerRange(g,u.team,e);
    return range?[{x:e.x,y:e.y,range,bound:range+1}]:[];
   });
   for(const e of hazards){
    const dx=x-e.x,dy=y-e.y;
    if(Math.abs(dx)>e.bound||Math.abs(dy)>e.bound)continue;
    if((e.range-Math.hypot(dx,dy))/e.range>0)return 1;
   }
   return 0;
  }
 };
}
// Find a stand-off location to mine: ore is often adjacent to base structures.
// Harvesters should approach the edge of the deposit instead of its occupied center.
function findOreDock(g,u,ore,rules){
  const approaches=[];
  for(const radius of [38,48,55])for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    const x=ore.x+Math.cos(a)*radius,y=ore.y+Math.sin(a)*radius;
    if(x<22||x>W-22||y<22||y>H-22||unitTouchesWater(x,y,u.r+3))continue;
    if(!homeTerritory(u.team,x,y,g)||harvesterThreat(g,u.team,x,y))continue;
    // A docking spot cannot overlap a building, but may be beside one.
    if(g.entities.some(b=>b.kind==='building'&&b.hp>0&&dist(b,{x,y})<b.r+u.r+9))continue;
    const path=findRoute(u,{x,y},g.unitSeparationEnabled?buildingNavigation.routeOptions(g,u,rules):rules);
    if(!path.length && dist(u,{x,y})>12)continue;
    const routeLength=path.reduce((sum,p,i)=>sum+dist(i?path[i-1]:u,p),0);
    approaches.push({x,y,score:routeLength + (dist(u,{x,y})*.12)});
  }
  approaches.sort((a,b)=>a.score-b.score);
  return approaches.length?{x:approaches[0].x,y:approaches[0].y}:null;
}
// In modern matches mining lanes are real per-unit reservations. The historical
// branch remains byte-for-byte equivalent for frozen v2.4.7 fixture replays.
function reserveModernOreDock(g,u,ore,rules){
 const allowed=(p)=>p.x>=22&&p.x<=W-22&&p.y>=22&&p.y<=H-22&&
   !unitTouchesWater(p.x,p.y,u.r+3)&&harvesterTransit(g,u.team,p.x)&&
   !harvesterThreat(g,u.team,p.x,p.y)&&
   !g.entities.some(b=>b.kind==='building'&&b.hp>0&&dist(b,p)<b.r+u.r+9);
 const routeRules=buildingNavigation.routeOptions(g,u,rules);
 return harvestFields.reserve(g,u,ore,allowed,p=>{
   // A standing worker is already at its own legitimate mining station.
   if(dist(u,p)<12)return true;
   return navigation.findRoute(u,p,routeRules).length>0;
 });
}
function findModernMiningTarget(g,u,safeOre,drop,blacklist,rules){
 const ranked=safeOre.filter(o=>!(blacklist[o.id]>g.elapsed))
   .sort((a,b)=>{
     const score=o=>dist(u,o)+(drop?dist(o,drop)*.55:0)+
       (o.amount<250?400:0)+harvestFields.occupancy(g,u,o.id)*260;
     return score(a)-score(b)||a.id-b.id;
   });
 for(const candidate of ranked){
   const dock=reserveModernOreDock(g,u,candidate,rules);
   if(dock)return {ore:candidate,dock};
   // A full site is not an unreachable site. Other miners may soon leave it.
 }
 return null;
}
function actHarvester(g,u,dt) {
 // Explicit commander MOVE orders still work. Only automatic mining is territorial.
 if(u.order?.type==='move'){
  u.harvestStatus='MANUAL ORDER';
  if(moveToward(u,u.order,dt,4))u.order={type:'harvest'};
  return;
 }
 if(u.order?.type!=='harvest')u.order={type:'harvest'};
 let trafficRecovery=null;
 if(g.unitSeparationEnabled){
  if(u.harvestStatus?.startsWith('WAITING'))g.matchStats[u.team].harvesterWaitingSeconds+=dt;
  trafficRecovery=harvesterTraffic.observe(g,u);
  if(trafficRecovery)g.matchStats[u.team].harvesterTrafficReroutes++;
 }
 const rules=harvesterRouteRules(g,u);
 const drops=economySystem.oreDepots(g,u.team,(team,x,y)=>homeTerritory(team,x,y,g));
 let drop=drops.find(d=>d.id===u.returnDropId)||nearest(drops,u);
 // Shared rule: a loaded worker may divert from an unsafe or repeatedly
 // blocked depot. Preserve a healthy route rather than switching every tick.
 if(!g.legacyEconomy&&g.unitSeparationEnabled!==false&&drops.length>1&&u.carry>0&&
    (!u.returnDropId||trafficRecovery==='retry-unload'||(drop&&harvesterThreat(g,u.team,drop.x,drop.y)))){
  const safe=drops.filter(d=>!harvesterThreat(g,u.team,d.x,d.y));
  const alternatives=safe.filter(d=>trafficRecovery!=='retry-unload'||d.id!==drop?.id);
  const choices=alternatives.length?alternatives:safe;
  if(choices.length){
   const score=d=>dist(u,d)+85*g.entities.filter(w=>w!==u&&w.team===u.team&&w.type==='harvester'&&w.hp>0&&w.returnDropId===d.id&&w.carry>0).length;
   const best=choices.reduce((a,b)=>score(a)<=score(b)?a:b);
   if(best!==drop){drop=best;u.returnDropId=best.id;u.returnDock=null;u.nav=null;u.returnDockRetryAt=0;}
  }
 }
 // Only mine home or publicly captured territory; never a living enemy sector.
 const localOre=g.ore.filter(o=>o.amount>1&&!onWater(o.x,o.y)&&homeTerritory(u.team,o.x,o.y,g));
 const safeOre=localOre.filter(o=>!harvesterThreat(g,u.team,o.x,o.y));
 const exposed=harvesterThreat(g,u.team,u.x,u.y);
 if(exposed){
  if(g.unitSeparationEnabled)harvestFields.release(u);
  // Drop the exposed target immediately and actively escape weapon range.
  u.order.oreId=null;
  u.harvestAvoidUntil=Math.max(u.harvestAvoidUntil||0,g.elapsed+3);
  if(harvesterEscape(g,u,dt)){u.harvestStatus='RETREATING';return;}
 }
 // Full cargo, unsafe position or no safe resource: head back to home infrastructure.
 if(!g.legacyEconomy&&!drop){
  harvestFields.release(u);u.returnDock=null;u.returnDropId=null;u.nav=null;
  u.harvestStatus='NO REFINERY';return; // preserve cargo until a paid depot is restored
 }
 const shouldReturn=u.carry>=240||exposed||g.elapsed<(u.harvestAvoidUntil||0)||(!safeOre.length);
 if(shouldReturn){
  if(g.unitSeparationEnabled){harvestFields.release(u);u.harvestPark=null;if(!u.order.manualOre)u.order.oreId=null;if(!u.returnDropId||!drops.some(d=>d.id===u.returnDropId))u.returnDropId=drop?.id||null;}
  if(!drop){u.harvestStatus='NO REFINERY';u.nav=null;return;}
  const unloaded=dist(u,drop)<=drop.r+u.r+5;
  if(unloaded&&u.carry>0){
   const output=drop.type==='refinery'&&!powerOf(g,u.team).low?1:.75;
   const delivered=Math.floor(u.carry*output);
   g.credits[u.team]+=delivered;
   g.matchStats[u.team].oreDelivered+=delivered;g.matchStats[u.team].harvesterDeliveries++;
   if(g.trainingStats)g.trainingStats.oreIncome[u.team]+=delivered;
   u.carry=0;
   if(g.unitSeparationEnabled){u.returnDock=null;u.returnDropId=null;u.returnDockRetryAt=0;}
  }
  // If the nearest friendly refinery itself is under attack, use a fallback
  // point deeper in friendly territory; harvesters must not join the fight.
  let home=drop;
  if(harvesterThreat(g,u.team,drop.x,drop.y)){
   home={x:clamp(drop.x+((ACTIVE_SPAWNS[u.team]?.[0]??280)<W/2?-230:230),35,W-35),y:drop.y};
   if(onWater(home.x,home.y))home=drop;
  }
  if(g.unitSeparationEnabled&&home===drop&&u.carry>0){
   // Returning harvesters also reserve separate unload lanes. A moving target
   // on the refinery circumference caused crowded miners to stop indefinitely.
   const valid=p=>!unitTouchesWater(p.x,p.y,u.r+2)&&harvesterTransit(g,u.team,p.x)&&
     !harvesterThreat(g,u.team,p.x,p.y)&&
     !g.entities.some(b=>b.kind==='building'&&b!==drop&&b.hp>0&&dist(b,p)<b.r+u.r+6);
   if(u.returnDock?.depotId!==drop.id||!valid(u.returnDock)){
    u.returnDock=null;u.nav=null;
   }
   if(!u.returnDock&&g.elapsed>=(u.returnDockRetryAt||0)){
    const routeRules=buildingNavigation.routeOptions(g,u,rules);
    u.returnDock=harvestFields.reserveDrop(g,u,drop,p=>valid(p)&&harvesterTraffic.allowedReturn(u,drop,p.slot,g.elapsed),p=>dist(u,p)<12||navigation.findRoute(u,p,routeRules).length>0);
    if(!u.returnDock)u.returnDockRetryAt=g.elapsed+1;
   }
   if(u.returnDock&&dist(u,drop)>drop.r+u.r+5)
    moveToward(u,u.returnDock,dt,0,rules);
  }else if(dist(u,home)>home.r+u.r+5||!('r' in home)&&dist(u,home)>42){
   moveToward(u,home,dt,home.r?home.r+u.r+3:38,rules);
  }
  u.harvestStatus=exposed?'RETREATING':u.carry>0?(g.unitSeparationEnabled&&!u.returnDock?'WAITING TO UNLOAD':'RETURNING ORE'):localOre.length?'WAITING FOR SAFE ORE':'LOCAL ORE DEPLETED';
  return;
 }
 // A field has to be both safe AND reachable through our territory. Inaccessible
 // sites are briefly blacklisted to prevent repeated route searches and stalling.
 const blacklist=u.harvestBlacklist||(u.harvestBlacklist={});
 let ore=g.ore.find(o=>o.id===u.order.oreId);
 if(ore&&!safeOre.includes(ore))ore=null;
 if(ore&&blacklist[ore.id]>g.elapsed)ore=null;
 if(g.unitSeparationEnabled&&(!ore||u.harvestDock?.id!==ore.id)&&u.harvestDock){harvestFields.release(u);u.nav=null;}
 if(g.unitSeparationEnabled){
  if(ore&&u.harvestDock?.id===ore.id){
   const dock=u.harvestDock;
   const blocked=harvesterThreat(g,u.team,dock.x,dock.y)||
     g.entities.some(b=>b.kind==='building'&&b.hp>0&&dist(b,dock)<b.r+u.r+9)||
     !harvestFields.claimStillValid(g,u,dock);
   if(blocked){harvestFields.release(u);u.nav=null;}
  }
  if(ore&&!u.harvestDock&&g.elapsed>=(u.harvestRetryAt||0)){
   const dock=reserveModernOreDock(g,u,ore,rules);
   if(dock){u.harvestDock=dock;u.nav=null;}
   else if(!u.order.manualOre)ore=null;
  }
  // An explicit order to mine this deposit is honored, even if the miner
  // must queue for an available station instead of switching fields.
  if(!ore||!u.harvestDock){
   if(!u.order.manualOre){
    const selection=g.elapsed<(u.harvestRetryAt||0)?null:
      findModernMiningTarget(g,u,safeOre,drop,blacklist,rules);
    if(selection){ore=selection.ore;u.harvestDock=selection.dock;u.nav=null;}
   }
  }
  if(!ore||!u.harvestDock){
   u.harvestStatus='WAITING FOR MINING SLOT';
   if(g.elapsed>=(u.harvestRetryAt||0))u.harvestRetryAt=g.elapsed+1.15;
   const preferred=ore||safeOre[0];
   if(preferred){
    const allowed=p=>p.x>22&&p.x<W-22&&p.y>22&&p.y<H-22&&
      harvesterTransit(g,u.team,p.x)&&!unitTouchesWater(p.x,p.y,u.r+3)&&
      !harvesterThreat(g,u.team,p.x,p.y)&&
      !g.entities.some(b=>b.kind==='building'&&b.hp>0&&dist(b,p)<b.r+u.r+9);
    if(!u.harvestPark||u.harvestPark.oreId!==preferred.id||!allowed(u.harvestPark)){
      u.harvestPark=harvestFields.park(g,u,preferred,allowed);
      u.nav=null;
    }
    if(u.harvestPark&&dist(u,u.harvestPark)>20){
      moveToward(u,u.harvestPark,dt,9,rules);
    }
   }
   if(!u.order.manualOre)u.order.oreId=null;
   return;
  }
 } else {
  // Preserve the original docking/selection path for historical golden tests.
  if(ore && (!u.harvestDock||u.harvestDock.id!==ore.id||
    harvesterThreat(g,u.team,u.harvestDock.x,u.harvestDock.y)||
    g.entities.some(b=>b.kind==='building'&&b.hp>0&&dist(b,u.harvestDock)<b.r+u.r+9))) {
    const dock=findOreDock(g,u,ore,rules);
    u.harvestDock=dock?{...dock,id:ore.id}:null;
    if(!dock)ore=null;
  }
  if(!ore){
   const sorted=safeOre.filter(o=>!(blacklist[o.id]>g.elapsed))
    .sort((a,b)=>(dist(u,a)+(drop?dist(a,drop)*.55:0)+(a.amount<250?400:0))-
                 (dist(u,b)+(drop?dist(b,drop)*.55:0)+(b.amount<250?400:0)));
   for(const candidate of sorted){
    const dock=findOreDock(g,u,candidate,rules);
    if(dock){ore=candidate;u.harvestDock={...dock,id:candidate.id};u.nav=null;break;}
    blacklist[candidate.id]=g.elapsed+8;
   }
  }
  if(!ore){
   u.order.oreId=null;u.harvestDock=null;
   u.harvestStatus='NO SAFE ROUTE';
   if(drop)moveToward(u,drop,dt,drop.r+u.r+3,rules);
   return;
  }
 }
 u.order.oreId=ore.id;
 if(g.unitSeparationEnabled){u.harvestPark=null;u.harvestRetryAt=0;}
 const dock=u.harvestDock;
 if(!dock||!moveToward(u,dock,dt,11,rules)){
  if(g.unitSeparationEnabled){
   // Traffic is temporary: do not invalidate a reserved dock just because
   // another harvester occupies the corridor for a few frames.
   const remaining=dock?dist(u,dock):Infinity;
   if(u.harvestLastSpotId!==ore.id+':'+dock.slot||remaining<(u.harvestLastDist??Infinity)-1){
    u.harvestBlockedFor=0;
   }else u.harvestBlockedFor=(u.harvestBlockedFor||0)+dt;
   u.harvestLastSpotId=ore.id+':'+dock.slot;
   u.harvestLastDist=remaining;
   u.harvestStatus=(u.harvestBlockedFor||0)>1.2?'WAITING FOR CLEAR LANE':'MOVING TO SAFE ORE';
   // Hold a stable claim during congestion. A changed building or enemy
   // hazard is handled by the separate validation at the top of this function.
   return;
  }
  // Historical movement, still used only for frozen-reference comparisons.
  if(!u.nav?.path?.length){blacklist[ore.id]=g.elapsed+4;u.order.oreId=null;u.harvestDock=null;}
  u.harvestStatus='MOVING TO SAFE ORE';
  return;
 }
 if(g.unitSeparationEnabled){u.harvestBlockedFor=0;u.harvestLastDist=null;}
 if(harvesterThreat(g,u.team,u.x,u.y)||harvesterThreat(g,u.team,ore.x,ore.y)){
  u.order.oreId=null;u.harvestStatus='RETREATING';return;
 }
 const mined=Math.min(ore.amount,55*dt,240-u.carry);
 ore.amount-=mined;u.carry+=mined;
 u.harvestStatus='HARVESTING';
}

// Defend nearby ground automatically without overriding player-issued orders.
// Fog-of-war visibility is authoritative: an undiscovered enemy is not a valid target.
function autoDefenseTarget(g,u,def){
  const anchor=u.guardAnchor||u;
  const scan=Math.max(unitSight(u)+45,def.range+105);
  const leash=u.type==='scout'||u.type==='siege'?475:385;
  const valid=v=>v&&hostile(g,u.team,v.team)&&v.hp>0&&v.progress>=.25&&
    dist(v,u)<=scan+v.r&&dist(v,anchor)<=leash+v.r&&canSee(g,u.team,v);
  const previous=getEntity(g,u.autoTargetId);
  if(valid(previous))return previous; // Don't bounce between nearby targets every tick.
  const candidates=g.entities.filter(valid);
  // Protect against immediate threats first, then choose the nearest visible target.
  candidates.sort((a,b)=>{
    const score=v=>dist(v,u)-(v.kind==='unit'&&UNITS[v.type]?.damage>0?65:v.kind==='unit'?30:0);
    return score(a)-score(b);
  });
  return candidates[0]||null;
}
function updateGame(g,dt){
  movementGame=g;
  if(g.ended)return;setActiveMap(g.mapId);ACTIVE_SPAWNS=g.spawns;
  g.elapsed+=dt;g.seq++;
  for(const s of g.shots)s.ttl-=dt;
  g.shots=g.shots.filter(s=>s.ttl>0);
  constructionSystem.advance(g,dt);
  for(const e of g.entities) {
    if(e.hp<=0)continue;
    e.cd=Math.max(0,e.cd-dt);
    if(e.kind==='building') {
      applyBuildingRepair(g,e,dt);
      if(e.progress<1) {e.buildTimer=(e.buildTimer||0)+dt*(e.type==='generator'?1:powerRate(g,e.team));e.progress=Math.min(1,e.buildTimer/BUILDINGS[e.type].build);continue;}
      if(e.includedHarvesterPending)productionSystem.releaseIncludedHarvester(g,e);
      if(e.queue.length && productionSystem.advanceQueue(g,e,dt)===false)continue;
      if((e.type==='turret'||e.type==='bunker')&&(e.type==='bunker'||!powerOf(g,e.team).low)&&e.cd<=0){const def=BUILDINGS[e.type];const targets=g.entities.filter(a=>hostile(g,e.team,a.team)&&a.hp>0&&dist(a,e)<def.range+ a.r);const target=nearest(targets,e);if(target){e.turretAngle=Math.atan2(target.y-e.y,target.x-e.x);shoot(g,e,target,def);}}
      continue;
    }
    if(e.type==='harvester'){actHarvester(g,e,dt);continue;}
    if(e.type==='mcv'){if(e.order?.type==='move'||e.order?.type==='attackmove'){if(moveToward(e,e.order,dt,4))e.order=null;}continue;}
    const def=UNITS[e.type];
    // Presentation only: an infantry weapon follows the march heading when no
    // opponent is being engaged. Never reuse a stale last-shot turret angle.
    if(e.type==='ranger'||e.type==='rocket'||e.type==='shock')e.weaponAimActive=false;
    // A shot reveals its source temporarily. Give defensive pursuit a bounded
    // lifetime, rather than granting the CPU knowledge of an invisible shooter.
    if(e.order?.reaction&&g.elapsed>e.order.reactUntil&&!canSee(g,e.team,getEntity(g,e.order.targetId)||e)){
      e.order=null;e.nav=null;
    }
    const order=e.order;
    // MOVE never stops for combat. The weapon can fire at visible enemies along
    // the route, but the original move destination always takes precedence.
    if(order?.type==='move'){
      e.guardAnchor=null;e.autoTargetId=null;
      if(moveToward(e,order,dt,4))e.order=null;
      const inRange=g.entities.filter(o=>hostile(g,e.team,o.team)&&o.hp>0&&o.progress>=.25&&
        dist(o,e)<=def.range+o.r&&canSee(g,e.team,o));
      const target=nearest(inRange,e);
      if(target){e.turretAngle=Math.atan2(target.y-e.y,target.x-e.x);e.weaponAimActive=true;if(e.cd<=0)shoot(g,e,target,def);}
      continue;
    }
    // Ordinary idle units hold/defend their post. When an enemy is sighted they
    // automatically advance into weapon range, shoot and return to their post.
    // Harvesters and MCVs are intentionally excluded above.
    if(!order){
      if(!e.guardAnchor)e.guardAnchor={x:e.x,y:e.y};
      const target=autoDefenseTarget(g,e,def);
      const leash=e.type==='scout'||e.type==='siege'?475:385;
      // A target cannot kite an idle unit indefinitely into the enemy base.
      if(target&&dist(e,e.guardAnchor)<=leash){
        e.autoTargetId=target.id;
        e.turretAngle=Math.atan2(target.y-e.y,target.x-e.x);
        e.weaponAimActive=true;
        const stop=def.range+target.r-8;
        if(dist(e,target)>stop){
          // Move toward discovered targets only, never across hidden terrain
          // for unseen contacts. The water/bridge pathfinder still applies.
          moveToward(e,target,dt,stop);
        }else if(e.cd<=0)shoot(g,e,target,def);
      }else{
        e.autoTargetId=null;
        if(dist(e,e.guardAnchor)>8)moveToward(e,e.guardAnchor,dt,5);
        else e.guardAnchor=null;
      }
      continue;
    }
    e.guardAnchor=null;e.autoTargetId=null;
    let target=order.type==='attack'?getEntity(g,order.targetId):null;
    // CPU home-defense assignments cannot track a moving target after sight
    // is lost. An ordinary human attack order is left untouched.
    if(target&&(e.team>0||headless&&g.trainingAI&&g.symmetricEvaluation)&&g.unitSeparationEnabled!==false&&
       g.aiState[e.team]?.defenseAssignments?.[e.id]===target.id&&
       !canSee(g,e.team,target))target=null;
    // A designated economic detachment never follows the live position of a fogged worker.
    if(target&&g.aiState[e.team]?.economicRaidDeadline&&
       g.aiState[e.team]?.economicRaidTargets?.[e.id]===target.id&&
       (!canSee(g,e.team,target)||g.elapsed>g.aiState[e.team].economicRaidDeadline))target=null;
    if(order.reconIntercept){
      const m=g.aiState[e.team]?.reconRaid;
      if(!target||m?.id!==e.id||m.targetId!==target.id||g.elapsed>m.until||!canSee(g,e.team,target)){
        e.order=null;e.nav=null;continue;
      }
    }
    if(target&&isAlly(g,e.team,target.team))target=null;
    if(target&&(e.team>0||g.trainingAI)&&HighCommandDoctrine.operational(g,policyFor(g,e.team))&&!canSee(g,e.team,target)&&!(order.reaction&&g.elapsed<=order.reactUntil))target=null;
    if(order.type==='attack'&&!target){e.order=null;}
    if(!target){
      // Attack-move pauses for spotted hostiles, then resumes the destination.
      const searchRadius=Math.max(unitSight(e)+45,def.range+190);
      target=nearest(g.entities.filter(o=>hostile(g,e.team,o.team)&&o.hp>0&&o.progress>=.25&&
        dist(o,e)<searchRadius+o.r&&canSee(g,e.team,o)),e);
    }
    if(target){
      e.turretAngle=Math.atan2(target.y-e.y,target.x-e.x);
      e.weaponAimActive=true;
      const d=dist(e,target),stop=def.range+target.r-8;
      if(d>stop){
        if(order.type==='attack'||order.type==='attackmove'){
          // Moving workers can outrun the cached stand-off destination by a
          // few pixels indefinitely. A committed raid approaches farther
          // inside range; actual shot distance, speed and cooldown stay fixed.
          const intercept=order.reconIntercept||order.economicIntercept&&target.type==='harvester'&&
            g.aiState[e.team]?.economicRaidTargets?.[e.id]===target.id&&g.elapsed<=g.aiState[e.team].economicRaidDeadline;
          moveToward(e,target,dt,intercept?Math.max(1,stop-40):stop);
        }
      }else if(e.cd<=0)shoot(g,e,target,def);
    } else if(order.type==='attackmove') {
      if(moveToward(e,order,dt,4))e.order=null;
    }
  }
  // v2.4.23: tiny solid centers replace hull-wide traffic without post-hoc pushing.
  // Legacy separation flag remains only for frozen pre-2.4.14 golden replay.
  combatAlerts.prune(g);
  const dead=g.entities.filter(e=>e.hp<=0);
  for(const e of dead)coalitionDiagnostics.death(g,e);
  // In the experimental headless intelligence policy, casualties observed by
  // a faction (or caused by its own/allied shot) can retire remembered IDs.
  // Other deaths are not disclosed; the normal aging model still applies.
  if(headless&&g.trainingAI&&dead.length)for(let t=0;t<g.players.length;t++){
    if(!OpponentModel.confirmedMemory(g.trainingProfiles?.[t]))continue;
    for(const e of dead){
      if(!hostile(g,t,e.team)||!g.aiState[t].intel?.contacts?.[e.id])continue;
      const shooter=e.lastHit?.attackerId==null?null:getEntity(g,e.lastHit.attackerId);
      if((shooter&&isAlly(g,t,shooter.team))||canSee(g,t,e))OpponentModel.confirmDestroyed(g.aiState[t],e.id);
    }
  }
  coalitionDiagnostics.sample(g,dt);
  if(!g.legacyEconomy&&g.unitSeparationEnabled!==false)productionLanePlanner.sample(g,dt);
  g.entities=g.entities.filter(e=>e.hp>0);
  recordStatsSnapshot(g);
  if(dead.length){for(const e of dead){g.shots.push({id:uid++,x:e.x,y:e.y,tx:e.x,ty:e.y,team:e.team,weapon:'explosion',size:e.kind==='building'?'large':'small',ttl:.45});if(e.type==='tech')revokeTechJobs(g,e.team);}}
  // A CPU can surrender only after a sustained collapse, never just because
  // an attack group briefly died. Harvesters/MCVs do not count as a combat army.
  if(g.mode==='solo')for(let t=headless&&g.trainingAI&&g.symmetricEvaluation?0:1;t<g.players.length;t++){
    if(g.eliminatedTeams[t])continue;
    const buildings=g.entities.filter(e=>e.team===t&&e.kind==='building'&&e.hp>0);
    const combat=g.entities.some(e=>e.team===t&&e.kind==='unit'&&e.hp>0&&(UNITS[e.type]?.damage||0)>0);
    const hopeless=g.elapsed>=110&&buildings.length>0&&buildings.length<=2&&!combat;
    g.surrenderTimers[t]=hopeless?(g.surrenderTimers[t]||0)+dt:0;
    if(g.surrenderTimers[t]>=18){
      g.entities=g.entities.filter(e=>e.team!==t);
      g.buildJobs[t]=null;
      g.eliminationReasons[t]='surrendered';
    }
  }
  // Notify exactly once when a CPU loses its final building or surrenders.
  const aliveTeams=g.players.map((_,t)=>t).filter(t=>g.entities.some(e=>e.kind==='building'&&e.team===t&&e.hp>0));
  for(let t=g.trainingAI&&!g.legacyEconomy&&g.unitSeparationEnabled!==false?0:1;t<g.players.length;t++){
    if(aliveTeams.includes(t)||g.eliminatedTeams[t])continue;
    g.eliminatedTeams[t]=true;
    const reason=g.eliminationReasons[t]||'defeated';
    g.eliminationReasons[t]=reason;
    // Stragglers are removed so an eliminated faction can never keep fighting.
    g.entities=g.entities.filter(e=>e.team!==t);
    g.buildJobs[t]=null;
    broadcast(g,{type:'factionEliminated',team:t,reason});
  }
  // In solo mode the human commander is defeated as soon as THEIR LAST BUILDING
  // is lost—even in a 2v2, or while other CPU factions keep fighting.
  if(g.mode==='solo'&&!g.trainingAI&&!aliveTeams.includes(0)){
    g.ended=true;g.winningAlliance=null;g.winner=-1;
    broadcast(g,{type:'gameover',winner:-1,winningAlliance:null,loserTeam:0,reason:'playerEliminated',stats:finalMatchReport(g)});
    return;
  }
  const aliveAlliances=new Set(aliveTeams.map(t=>g.alliances[t]));
  if(aliveAlliances.size<=1){
    g.ended=true;g.winningAlliance=aliveAlliances.size?[...aliveAlliances][0]:null;
    g.winner=aliveTeams[0]??-1;
    broadcast(g,{type:'gameover',winner:g.winner,winningAlliance:g.winningAlliance,stats:finalMatchReport(g)});
  }
  if(g.mode==='solo'&&!g.ended){for(let t=(g.trainingAI?0:1);t<g.players.length;t++)if(aliveTeams.includes(t))updateAI(g,t,dt);}
  if(!g.legacyEconomy&&g.unitSeparationEnabled!==false&&!g.ended)productionLanePlanner.sampleAfterDecisions(g,dt);
}
const { AI_PROFILES, AI_DOCTRINE } = AIPolicy.create();
const NORMAL_OPENING_POLICY={...AI_PROFILES.normal,openingExposureDistance:3000,exposedOpeningHold:95,exposedOpeningGuards:5};
function policyFor(g,t){
  const override=headless&&g.trainingProfiles?.[t];
  const base=override||AI_PROFILES[g.difficulty]||AI_PROFILES.normal;
  if(base.sharedIntelligence&&(g.legacyEconomy||g.unitSeparationEnabled===false||base.tacticalRevision!=null&&![56,57,58,59,60,61,68,6101].includes(base.tacticalRevision))){
    const {sharedIntelligence,adaptiveFFA,adaptiveOffense,adaptiveExpansion,adaptiveWarfare,earlyExpansionAfter,workerLimit,industryLimit,defenseLimit,paidBuffer,sustainedPushMinArmy,sustainedPushDelay,sustainedPushRatio,sustainedPushBatch,expansionAfter,...historical}=base;
    return historical;
  }
  // Normal uses a protected paid opening on exposed public spawn layouts.
  // Explicit training and historical profiles retain their exact coefficients.
  return !override&&g.difficulty==='normal'&&!g.legacyEconomy&&g.unitSeparationEnabled!==false&&base.tacticalRevision==null?NORMAL_OPENING_POLICY:base;
}
// Opponent modeling: only currently seen enemy entities are ingested. Old reports
// are frozen and fade out after the memory horizon; no omniscient entity reads.
// A scout or ally must *see* a target before it contributes to the production plan.
const opponentModel=new OpponentModel({hostile,canSee,TRAINING,UNITS,hasActive,unlocked});
const strategicBudgetPlanner=new StrategicBudgetPlanner({powerOf,hostile,canSee,aiLivingArmy,dist,UNITS,BUILDINGS});
function aiObserveOpponent(g,t,policy){return opponentModel.observe(g,t,policy);}
// Convert imperfect enemy intelligence into desired unit proportions. Both sides
// of the rock-paper-scissors model use exactly the same combatEffectiveness().
// When nothing has been observed, retain a robust general-purpose composition.
function aiDesiredMix(intel,policy,hasTech){return opponentModel.desiredMix(intel,policy,hasTech);}
// Choose the largest *composition deficit* across owned and already-queued units.
// Avoid adding a unit if its technology or budget is unavailable. Never use
// hidden entities to determine a counter, and do not grant CPU free production.
function aiChooseProduction(g,t,building,intel,policy,owned){return opponentModel.chooseProduction(g,t,building,intel,policy,owned);}
function aiLivingArmy(g,t){return g.entities.filter(e=>e.team===t&&e.hp>0&&e.kind==='unit'&&UNITS[e.type]?.damage>0);}
function aiPointOnLand(x,y,r=23){
  x=clamp(x,65,W-65);y=clamp(y,65,H-65);
  if(!unitTouchesWater(x,y,r))return {x,y};
  for(let k=1;k<=12;k++)for(let j=0;j<16;j++){
    const a=j*Math.PI/8,px=clamp(x+Math.cos(a)*k*36,65,W-65),py=clamp(y+Math.sin(a)*k*36,65,H-65);
    if(!unitTouchesWater(px,py,r))return {x:px,y:py};
  }
  return {x,y};
}
function aiSetOrder(u,type,point){
  // Avoid repeated route recalculation and lost attack-move progress.
  if(u.order?.type===type&&dist(u.order,point)<34)return;
  u.order={type,x:point.x,y:point.y};u.nav=null;
}
function aiPhase(s,phase,now){
 if(s.phase!==phase){if(!s.phaseTransitions)s.phaseTransitions={};statCount(s.phaseTransitions,phase);
   if(phase==='advance'&&s.firstAssaultAt==null)s.firstAssaultAt=Math.round(now);}
 s.phase=phase;s.phaseSince=now;
}
function aiTargetBaseLegacy(g,t,home,policy=policyFor(g,t)){
  const s=g.aiState[t],now=g.elapsed;
  const preferHuman=g.unitSeparationEnabled===false&&g.mode==='solo'&&!g.trainingAI&&t!==0&&hostile(g,t,0);
  const humanBonus=preferHuman?(policy.pressureTarget??.65)*650:0;
  // Only actual line-of-sight contacts or previously SCOUTED positions can be
  // selected as confirmed targets. Starting spawns are public map knowledge,
  // not access to hidden buildings or their remaining hit points.
  const visible=g.entities.filter(e=>e.kind==='building'&&e.hp>0&&
     hostile(g,t,e.team)&&canSee(g,t,e));
  const defenseNear=p=>g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&
     canSee(g,t,e)&&dist(e,p)<350&&
     ((e.kind==='building'&&BUILDINGS[e.type]?.damage>0)||
      (e.kind==='unit'&&UNITS[e.type]?.damage>0))).reduce((sum,e)=>sum+aiFightingPower(e),0);
  const value={refinery:10,factory:9,barracks:9,generator:8,advanced:7,
    tech:7,radar:5,hq:6,bunker:2,turret:2};
  if(visible.length){
    visible.sort((a,b)=>{
      const score=e=>(value[e.type]||4)*92-dist(e,home)*.07-
        defenseNear(e)*(policy.targetAccuracy||.7)*6+(e.team===0?humanBonus:0);
      return score(b)-score(a);
    });
    const e=visible[0];return {x:e.x,y:e.y,team:e.team,id:e.id};
  }
  // Memory is a last-known coordinate with an expiry, NOT a live entity lookup.
  const contacts=Object.values(s.intel?.contacts||{}).filter(c=>c.kind==='building'&&
    hostile(g,t,c.team)&&now-c.lastSeen<Math.min(policy.memorySeconds||90,100));
  if(contacts.length){
    contacts.sort((a,b)=>(value[b.type]||4)*90-dist(b,home)*.07+(b.team===0?humanBonus:0)-
      ((value[a.type]||4)*90-dist(a,home)*.07+(a.team===0?humanBonus:0)));
    const c=contacts[0];return {x:c.x,y:c.y,team:c.team,id:null};
  }
  s.scoutedSpawns=s.scoutedSpawns||{};
  for(let enemy=0;enemy<g.spawns.length;enemy++){
    if(!hostile(g,t,enemy)||s.scoutedSpawns[enemy])continue;
    const [x,y]=g.spawns[enemy];
    if(g.entities.some(u=>isAlly(g,t,u.team)&&u.hp>0&&dist(u,{x,y})<280))
      s.scoutedSpawns[enemy]=true;
  }
  // After searching the human's starting base, patrol the *public* ore
  // expansion routes rather than assuming an unseen building's location.
  // This keeps real pressure on an expanding player without perfect vision.
  if(preferHuman&&s.scoutedSpawns[0]){
    const [hx,hy]=g.spawns[0];
    const routes=g.ore.filter(o=>dist(o,{x:hx,y:hy})<1700);
    if(routes.length){const k=(Math.floor(now/68)+(s.waveIndex||0))%routes.length;
      const o=routes[k];return {x:o.x,y:o.y,team:0,id:null};}
  }
  const spawns=g.spawns.map(([x,y],team)=>({x,y,team})).filter(e=>
    hostile(g,t,e.team)&&!s.scoutedSpawns[e.team]);
  spawns.sort((a,b)=>(dist(a,home)-(a.team===0?humanBonus*3:0))-
                     (dist(b,home)-(b.team===0?humanBonus*3:0)));
  if(spawns.length)return {...spawns[0],id:null};
  // All enemy starting positions were investigated: patrol predictable ore
  // expansion routes without peeking at any unseen enemy entity.
  const hostileOre=g.ore.filter(o=>o.amount>0&&
    g.spawns.some(([x,y],enemy)=>hostile(g,t,enemy)&&dist(o,{x,y})<800));
  if(!hostileOre.length)return null;
  const tick=Math.floor(now/55)+(s.waveIndex||0);
  const deposit=hostileOre[tick%hostileOre.length];
  return {x:deposit.x,y:deposit.y,team:null,id:null};
}
const strategicTargetPlanner=new StrategicTargetPlanner({dist,hostile,isAlly,canSee,BUILDINGS,UNITS,
  aiFightingPower:e=>aiFightingPower(e)});
function aiTargetBase(g,t,home,policy=policyFor(g,t)){
  if(g.unitSeparationEnabled===false)return aiTargetBaseLegacy(g,t,home,policy);
  return strategicTargetPlanner.select(g,t,home,policy);
}
// Counterattack-resistant tactics: preserve fighting power instead of treating
// every raid as an all-in. Observed enemies only; never inspect hidden contacts.
function aiFightingPower(e){
  const d=e.kind==='building'?BUILDINGS[e.type]:UNITS[e.type];
  if(!d||!d.damage||e.hp<=0)return 0;
  const health=Math.max(.12,Math.min(1,e.hp/Math.max(1,e.maxHp||d.hp)));
  const range=Math.max(0,d.range||0);
  const sustain=e.kind==='building'?1.08:Math.min(1.38,.67+Math.sqrt((e.maxHp||d.hp)/600)*.44);
  return (d.damage/Math.max(.25,d.cooldown||1))*(.75+Math.min(range,400)/650)*sustain*Math.sqrt(health);
}
function aiEngagementRisk(g,t,active){
  if(!active.length)return {friendly:0,enemy:0,ratio:99,enemyCount:0};
  const center={x:active.reduce((a,u)=>a+u.x,0)/active.length,
                y:active.reduce((a,u)=>a+u.y,0)/active.length};
  const frontline=active.filter(u=>dist(u,center)<740);
  const nearbyAllies=g.entities.filter(e=>e.hp>0&&e.team!==t&&isAlly(g,t,e.team)&&
    e.kind==='unit'&&UNITS[e.type]?.damage>0&&dist(e,center)<690);
  const friendly=frontline.reduce((a,u)=>a+aiFightingPower(u),0)+
    nearbyAllies.reduce((a,u)=>a+aiFightingPower(u),0)*.83;
  const seen=g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&
    dist(e,center)<650+(e.r||0)&&canSee(g,t,e)&&
    (e.kind==='unit'?UNITS[e.type]?.damage>0:BUILDINGS[e.type]?.damage>0));
  const enemy=seen.reduce((a,e)=>a+aiFightingPower(e),0);
  return {friendly,enemy,ratio:enemy>0?friendly/enemy:99,enemyCount:seen.length};
}
function aiReserveSize(armySize,policy){
  const share=policy.reserveShare??.3;
  const count=Math.ceil(armySize*share);
  const min=Math.min(armySize,Math.max(policy.defenders||1,armySize>=10?(policy.localGuard||3):1));
  return Math.min(armySize,Math.max(min,Math.min(policy.guardCap||9,count)));
}
// Separate permanent base guards from staging troops and the launched army.
// The roles survive individual tactical ticks; production graduates into staging,
// never into the garrison unless a defender has actually been lost or recalled.
function aiAssignRoles(g,t,army,home,policy,threatened){
  const s=g.aiState[t];
  const alive=new Map(army.map(u=>[u.id,u]));
  const attacks=new Set((s.attackIds||[]).filter(id=>alive.has(id)));
  const regroup=new Set((s.regroupIds||[]).filter(id=>alive.has(id)&&!attacks.has(id)));
  const oldGuards=new Set((s.guardIds||[]).filter(id=>alive.has(id)&&!attacks.has(id)&&!regroup.has(id)));
  const reserveTarget=aiReserveSize(army.length,policy)+(threatened?2:0);
  const rushGuards=g.unitSeparationEnabled!==false&&threatened&&s.rushThreatCount>=6?
    Math.min(army.length,Math.ceil(s.rushThreatCount*.85)+2):0;
  // With a small army keep at least some units available for scouting / offense.
  const wanted=Math.min(army.length,Math.max(policy.localGuard||2,Math.min(reserveTarget,
    Math.max(1,army.length-Math.min(3,policy.minimum||3)))));
  let disciplinedWanted=aiRecovery.guardCount(g,t,army.length,wanted,threatened);
  disciplinedWanted=Math.max(disciplinedWanted,rushGuards);
  // Live AI must not immobilize half its army as permanent static guards.
  // Alerted bases keep their full legal garrison; quiet bases can stage attacks.
  if(g.unitSeparationEnabled!==false&&!threatened&&army.length>=7)
    disciplinedWanted=Math.min(disciplinedWanted,Math.max(2,Math.ceil(army.length*.25)));
  if(!g.legacyEconomy&&g.unitSeparationEnabled!==false&&s.openingGuardTarget>0)
    disciplinedWanted=Math.max(disciplinedWanted,Math.min(army.length,s.openingGuardTarget));
  let guards=[...oldGuards].map(id=>alive.get(id)).sort((a,b)=>dist(a,home)-dist(b,home));
  if(guards.length>disciplinedWanted)guards=guards.slice(0,disciplinedWanted);
  const guardIds=new Set(guards.map(u=>u.id));
  const candidates=army.filter(u=>!attacks.has(u.id)&&!regroup.has(u.id)&&!guardIds.has(u.id))
    .sort((a,b)=>dist(a,home)-dist(b,home));
  for(const u of candidates){if(guardIds.size>=disciplinedWanted)break;guardIds.add(u.id);}
  // Emergency recall only when we have insufficient uncommitted defenders.
  if(threatened&&guardIds.size<disciplinedWanted){
    const backup=army.filter(u=>attacks.has(u.id)).sort((a,b)=>dist(a,home)-dist(b,home));
    for(const u of backup){if(guardIds.size>=disciplinedWanted)break;if(dist(u,home)>1550)continue;
      guardIds.add(u.id);attacks.delete(u.id);
    }
  }
  s.attackIds=[...attacks];s.guardIds=[...guardIds];s.regroupIds=[...regroup];
  return {guards:army.filter(u=>guardIds.has(u.id)),
    reserves:army.filter(u=>!guardIds.has(u.id)&&!attacks.has(u.id)&&!regroup.has(u.id)),
    regrouping:army.filter(u=>regroup.has(u.id)),
    active:army.filter(u=>attacks.has(u.id))};
}
// Track real changes in our committed group's total HP and realized losses.
// Used for tactical risk decisions and AI Lab diagnostics, never for cheating.
function aiTrackBattleTrade(g,t,active,now,high=false){
  const s=g.aiState[t];
  const snapshot=new Map(active.map(u=>[u.id,u.hp]));
  let before=s.combatSnapshot;
  if(s.rapidDecisions){
    const history=s.tradeHistory||=[];
    while(history.length>1&&history[1].at<=now-1.25)history.shift();
    before=history[0];
    if(!history.length||history[history.length-1].at<now)history.push({at:now,hp:snapshot});
  }
  let lostHp=0,lostUnits=0;
  if(before&&now-before.at<=12&&before.at<now){
    for(const [id,hp] of before.hp){
      if(!snapshot.has(id)){if(!high||!g.entities.some(u=>u.id===id&&u.team===t&&u.hp>0)){lostHp+=hp;lostUnits++;}}
      else lostHp+=Math.max(0,hp-snapshot.get(id));
    }
  }
  s.combatSnapshot={at:now,hp:snapshot};
  s.recentDamageTaken=Math.round(Math.max(0,lostHp));
  s.recentUnitsLost=lostUnits;
  return {lostHp,lostUnits};
}
function aiGuardStations(guards,buildings,home,now){
  const critical=buildings.filter(b=>b.progress>=1&&
    ['hq','refinery','factory','barracks'].includes(b.type));
  if(!critical.length)critical.push(home);
  // The defense really stays around the production facilities. Previously
  // everyone was moved to the forward staging point before attacks began.
  guards.forEach((u,i)=>{
    if(u.order?.reaction&&u.order.reactUntil>now)return;
    const b=critical[i%critical.length];
    const angle=(i*2.39996+u.id*.31);
    const radius=b.r+75+(i%3)*20;
    const station=aiPointOnLand(b.x+Math.cos(angle)*radius,b.y+Math.sin(angle)*radius);
    const drifting=u.order&&(['move','attackmove'].includes(u.order.type))&&
      dist(u.order,station)>105;
    if(dist(u,station)>100||drifting||u.order?.type==='attack')
      aiSetOrder(u,'move',station);
  });
}
function aiProjectedAssaultRisk(g,t,launch,target){
  const near=g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e)&&
    dist(e,target)<620&&((e.kind==='building'&&BUILDINGS[e.type]?.damage>0)||
      (e.kind==='unit'&&UNITS[e.type]?.damage>0)));
  const own=launch.reduce((v,u)=>v+aiFightingPower(u),0);
  const hostilePower=near.reduce((v,e)=>v+aiFightingPower(e),0);
  return {own,hostile:hostilePower,ratio:hostilePower?own/hostilePower:99,seen:near.length};
}
function aiCombatMicro(g,t,policy,active,now){
  if(CombatIntelligence.enabled(g,policy)){
    if(!active.length)return;
    const visible=g.entities.filter(e=>e.kind==='unit'&&e.hp>0&&hostile(g,t,e.team)&&UNITS[e.type]?.damage>0&&canSee(g,t,e));
    for(const u of active){
      if(u.cd<.42||u.microUntil>now||now-(u.lastMicro||-100)<1.3||policy.sharedIntelligence&&((u.id%10)/10)>(policy.microRate??.5))continue;
      const own=UNITS[u.type];
      // Keep shots directed at the current contact: a retreat step from an
      // unrelated threat can otherwise move a ready weapon out of reach.
      const foe=visible.find(e=>e.id===u.order?.targetId);
      if(!foe)continue;
      const step=CombatIntelligence.kite(u,foe,own,UNITS[foe.type],{dist,pointOnLand:aiPointOnLand,drySegment,occupied:p=>occupied(g,p.x,p.y,u.r,u.id)});
      if(step){aiSetOrder(u,'move',step);u.lastMicro=now;u.microUntil=now+Math.min(.8,Math.max(.1,u.cd-.22));}
    }
    return;
  }
  for(const u of active){
    const coordinated=HighCommandDoctrine.operational(g,policy);
    if(coordinated?(u.cd<.35||u.microUntil>now):!['siege','rocket','shock'].includes(u.type))continue;
    if(((u.id%10)/10)>(policy.microRate??.5))continue;
    if(now-(u.lastMicro||-100)<(coordinated?1.3:4))continue;
    const our=UNITS[u.type];
    const near=g.entities.filter(e=>e.kind==='unit'&&e.hp>0&&hostile(g,t,e.team)&&
      canSee(g,t,e)&&UNITS[e.type]?.damage>0&&
      dist(e,u)<Math.min(270,UNITS[e.type].range+e.r+85)&&
      our.range>UNITS[e.type].range+40&&(!coordinated||our.speed>=UNITS[e.type].speed*.85));
    if(!near.length)continue;
    const foe=near.sort((a,b)=>dist(a,u)-dist(b,u))[0];
    const len=Math.max(1,dist(u,foe));
    const step=aiPointOnLand(u.x+(u.x-foe.x)/len*95,u.y+(u.y-foe.y)/len*95,u.r);
    if(dist(step,foe)>len+25&&(!coordinated||drySegment(u,step)&&!occupied(g,step.x,step.y,u.r,u.id))){aiSetOrder(u,'move',step);u.lastMicro=now;if(coordinated)u.microUntil=now+Math.min(.9,u.cd);}
  }
}
function aiFocusFire(g,t,policy,active,visible,center,s,now){
  if(CombatIntelligence.enabled(g,policy)||CombatIntelligence.earlyFire(g,policy)&&CombatIntelligence.hasShot(active,visible,UNITS,dist)){
    const locked=new Set(now<(s.harassLockUntil||0)?s.raidIds||[]:[]);
    const {assignments,reserved}=CombatIntelligence.allocate(active.filter(u=>!locked.has(u.id)),visible,{dist,UNITS,BUILDINGS,combatEffectiveness,now,objectiveTeam:s.targetTeam});
    for(const u of active){const id=assignments.get(u.id);if(id!=null&&(u.order?.type!=='attack'||u.order.targetId!==id)){u.order={type:'attack',targetId:id};u.nav=null;}}
    s.lastFocusTargets=reserved.size;
    return assignments.size;
  }
  const priority={turret:9,bunker:8,factory:7,barracks:7,refinery:6,tech:6,advanced:5,generator:5,radar:3,hq:2};
  const coordinated=HighCommandDoctrine.operational(g,policy);
  const nearby=visible.filter(e=>e.hp>0&&dist(e,center)<640&&
      (e.kind==='building'||(e.kind==='unit'&&(UNITS[e.type]?.damage>0||coordinated&&e.type==='harvester'&&e.team===s.targetTeam))));
  if(!nearby.length)return 0;
  const improved=g.unitSeparationEnabled!==false&&!g.legacyEconomy&&now>=Math.max(165,policy.dynamicOpeningUntil||0)&&policy.tacticalRevision!==42;
  const assignments=new Map();
  const lockedRaid=new Set(now<(s.harassLockUntil||0)?s.raidIds||[]:[]);
  const eligible=active.filter(u=>!lockedRaid.has(u.id)&&(!coordinated||!(u.microUntil>now))&&nearby.some(v=>dist(v,u)<670))
    .sort((a,b)=>coordinated?((a.cd||0)-(b.cd||0)||a.id-b.id):a.id-b.id);
  const limit=Math.max(1,Math.ceil(eligible.length*(policy.targetAccuracy||.7)));
  let issued=0;
  for(const u of eligible.slice(0,limit)){
    const weapon=UNITS[u.type];
    let best=null,bestScore=-Infinity;
    for(const e of nearby){
      const d=dist(e,u),power=weapon.damage*combatEffectiveness(u.type,e.type,e.kind);
      if(coordinated&&e.type==='harvester'&&d>weapon.range+e.r)continue;
      const assigned=assignments.get(e.id)||0;
      const lethal=Math.max(1,e.hp);
      const threat=e.kind==='unit'?UNITS[e.type].damage/Math.max(.25,UNITS[e.type].cooldown):0;
      // Local enemies able to fire back outrank distant economic structures.
      let score=(e.kind==='unit'?85+threat*2:(priority[e.type]||3)*8)+
        power*.35-d*.13+(d<weapon.range+e.r?18:0)-
        (assigned>=lethal?95:assigned/lethal*42);
      if(improved){
        const gap=Math.max(0,d-weapon.range-(e.r||0)+8);
        score+=gap===0?55: -Math.min(85,gap*.30);
        if(gap===0&&u.order?.type==='attack'&&u.order.targetId===e.id)score+=16;
        if(assigned>=lethal)score-=35;
      }
      if(coordinated){
        const gap=Math.max(0,d-weapon.range-(e.r||0)+8);
        const dangerous=e.kind==='unit'?UNITS[e.type]?.damage>0:BUILDINGS[e.type]?.damage>0;
        const timeToFire=Math.max(u.cd||0,gap/Math.max(1,weapon.speed));
        score+=(dangerous?28:0)+ (gap===0?45:-Math.min(140,90*timeToFire));
        score+=Math.min(40,power/Math.max(1,e.hp)*35);
        if(e.kind==='building'&&gap===0&&['refinery','factory','barracks'].includes(e.type))score+=22;
        if(e.type==='harvester')score-=45;
        if(assigned>=lethal)score-=100;
      }
      if(score>bestScore){best=e;bestScore=score;}
    }
    if(!best)continue;
    if(!coordinated||(u.cd||0)<.6&&dist(u,best)<=weapon.range+best.r+weapon.speed*.3)assignments.set(best.id,(assignments.get(best.id)||0)+weapon.damage*
      combatEffectiveness(u.type,best.type,best.kind));
    if(u.order?.type!=='attack'||u.order.targetId!==best.id){
      u.order={type:'attack',targetId:best.id};u.nav=null;
    }
    issued++;
  }
  s.lastFocusTargets=assignments.size;
  return issued;
}

// v2.4.6: allied CPUs plan *arrival* at the same enemy sector, not just simultaneous
// departures. All march estimates use the actual water-aware route planner.
// All difficulties share the algorithm; Hard waits less and keeps tighter timing.
function aiCoalitionApproach(from,target){
  const length=dist(from,target);
  const factor=Math.max(0,1-420/Math.max(length,1));
  return aiPointOnLand(from.x+(target.x-from.x)*factor,
    from.y+(target.y-from.y)*factor);
}
function aiCoalitionMarchETA(from,target,units){
  const path=findRoute(from,target);
  let length=0,prior=from;
  for(const p of path){length+=dist(prior,p);prior=p;}
  if(!path.length)length=dist(from,target)*1.55;
  const speeds=units.map(u=>UNITS[u.type]?.speed||110).sort((a,b)=>a-b);
  const slow=speeds.length?speeds[Math.floor((speeds.length-1)*.30)]:105;
  // Formation/collision overhead, equal for every AI difficulty.
  return Math.max(6,length/Math.max(62,slow*.86)+2);
}
function aiCoalitionEligible(g,member,now){
  const st=g.aiState[member];
  if(!st||st.phase!=='gather'||!st.staging||now<(st.homeAlertUntil||0))return [];
  const assigned=new Set([...(st.guardIds||[]),...(st.attackIds||[]),...(st.regroupIds||[]),
    ...(st.reliefIds||[]),...(st.counterRaidIds||[]),st.recon?.id]);
  return aiLivingArmy(g,member).filter(u=>!assigned.has(u.id)&&dist(u,st.staging)<290&&
    !(u.order?.reaction&&u.order.reactUntil>now));
}
function aiCoalitionObjective(g,t,home,policy){
  // Historical AI replay keeps its original leader-picked objective.
  if(g.unitSeparationEnabled===false){
    const enemy=aiTargetBase(g,t,home,policy);
    return enemy?{x:enemy.x,y:enemy.y,team:enemy.team,id:enemy.id??null}:null;
  }
  // Balance the shared march distance of *both* allied CPUs; historically the
  // coordinator always preferred its own nearest enemy, making both CPUs
  // focus the human's base. All spawn coordinates are public map knowledge.
  const allies=g.players.map((_,id)=>id).filter(id=>(id>0||headless&&g.trainingAI&&g.symmetricEvaluation)&&isAlly(g,t,id)&&
    g.entities.some(e=>e.hp>0&&e.team===id&&e.kind==='building'));
  const options=g.spawns.map(([x,y],team)=>({team,x,y,id:null}))
    .filter(o=>hostile(g,t,o.team)&&!g.eliminatedTeams?.[o.team]);
  if(!options.length)return null;
  const selectedByAlly=allies.map(id=>{
    const source=g.entities.find(e=>e.team===id&&e.kind==='building'&&e.hp>0&&e.type==='hq')||
      g.entities.find(e=>e.team===id&&e.kind==='building'&&e.hp>0);
    return {id,source,target:source?aiTargetBase(g,id,source,policy):null};
  });
  for(const option of options){
    const specific=selectedByAlly.map(a=>a.target).filter(p=>p&&p.team===option.team&&p.id!=null);
    if(specific.length){option.x=specific[0].x;option.y=specific[0].y;option.id=specific[0].id;}
  }
  const pressure=team=>allies.reduce((total,id)=>{
    const state=g.aiState[id];
    const launched=(state.waveTargetCounts||{})[team]||0;
    return total+Math.min(6,launched)*85;
  },0);
  const baseScore=option=>{
    const average=selectedByAlly.reduce((sum,a)=>sum+(a.source?dist(a.source,option):0),0)/
      Math.max(1,selectedByAlly.length);
    const known=selectedByAlly.some(a=>a.target?.team===option.team&&a.target.id!=null);
    const examined=selectedByAlly.every(a=>g.aiState[a.id]?.scoutedSpawns?.[option.team]);
    return average*.12+pressure(option.team)-(known?120:0)+(examined&&!known?340:0);
  };
  options.sort((a,b)=>baseScore(a)-baseScore(b)||a.team-b.team);
  return options[0];
}
function aiCoalitionSchedule(g,t,policy,home,staging){
  if(g.mode!=='solo')return null;
  const now=g.elapsed,alliance=g.alliances[t];
  const allies=g.players.map((_,i)=>i).filter(i=>(i>0||headless&&g.trainingAI&&g.symmetricEvaluation)&&g.alliances[i]===alliance&&
    g.entities.some(e=>e.team===i&&e.kind==='building'&&e.hp>0));
  if(allies.length<2)return null;
  const store=g.coalitionOps||(g.coalitionOps=Object.create(null));
  let plan=store[alliance];
  if(plan&&(now>plan.expires||g.eliminatedTeams?.[plan.target.team]||!hostile(g,t,plan.target.team))){
    plan=null;delete store[alliance];
  }
  if(plan){
    // A departure slot is no longer a coordinated operation once its ETA is
    // badly missed. This previously launched e.g. 32 troops at T=576 for an
    // assault with an already-past T=567 arrival estimate.
    const plannedDeparture=plan.launchAt?.[t];
    if(plannedDeparture!=null&&plan.launched[t]==null&&now>plannedDeparture+7){
      const alreadyLaunched=Object.keys(plan.launched).length>0;
      if(alreadyLaunched){
        plan.missed ||= Object.create(null);
        if(plan.missed[t]==null){
          plan.missed[t]=now;
          trackMatchEvent(g,'coalitionLateMiss',t,{planId:plan.id,
            intendedDeparture:Math.round(plannedDeparture),actualTime:Math.round(now)});
        }
        // The laggard can reinforce its ally, but must not claim a shared
        // rendezvous and immediately time out on an expired schedule.
        return {hold:false,plan:null,lateJoin:true};
      }
      // Nobody has departed: move the whole shared timetable forward using
      // currently available squads, rather than letting slots decay silently.
      const participants=(plan.members||[]).map(id=>{
        const units=aiCoalitionEligible(g,id,now);
        return {id,units};
      }).filter(p=>p.units.length>=aiRecovery.assaultMinimum(g,p.id,policy));
      if(participants.length<2){
        delete store[alliance];return {hold:false};
      }
      const trip=participants.map(p=>{
        const from=g.aiState[p.id].staging;
        return {...p,approach:aiCoalitionApproach(from,plan.target),
          eta:aiCoalitionMarchETA(from,aiCoalitionApproach(from,plan.target),p.units)};
      });
      plan.arrival=now+Math.max(...trip.map(p=>p.eta))+5;
      plan.expires=plan.arrival+17;
      for(const p of trip){
        plan.approachAt[p.id]=p.approach;
        plan.travelETA[p.id]=Math.round(p.eta*10)/10;
        plan.launchAt[p.id]=plan.arrival-p.eta;
      }
      g.aiState[t].coalitionReschedules=(g.aiState[t].coalitionReschedules||0)+1;
      trackMatchEvent(g,'coalitionRescheduled',t,{planId:plan.id,
        revisedArrivalAt:Math.round(plan.arrival),members:trip.map(p=>p.id)});
    }
    if(!Object.prototype.hasOwnProperty.call(plan.launchAt,t)){
      // A late recruit joins the *existing* operation immediately instead of
      // being stuck at home until its allies return from the battle.
      const joining=aiCoalitionEligible(g,t,now);
      if(st.phase==='gather'&&joining.length>=aiRecovery.assaultMinimum(g,t,policy)&&
         Object.keys(plan.launched).length>0){
        const source={x:joining.reduce((n,u)=>n+u.x,0)/joining.length,
          y:joining.reduce((n,u)=>n+u.y,0)/joining.length};
        const approach=aiCoalitionApproach(source,plan.target);
        const eta=aiCoalitionMarchETA(source,approach,joining);
        if(now>plan.arrival+3){
          trackMatchEvent(g,'coalitionLateMiss',t,{planId:plan.id,
            intendedDeparture:Math.round(plan.arrival-eta),actualTime:Math.round(now)});
          return {hold:false,lateJoin:true};
        }
        plan.members.push(t);
        plan.approachAt[t]=approach;
        plan.launchAt[t]=Math.max(now,plan.arrival-eta);
        plan.travelETA[t]=Math.round(eta*10)/10;
        trackMatchEvent(g,'coalitionLateJoin',t,{planId:plan.id,units:joining.length,
          plannedDeparture:Math.round(plan.launchAt[t])});
      }else return {hold:true};
    }
    if(plan.launched[t]!=null)return {hold:true,plan};
    if(now<plan.launchAt[t])return {hold:true,plan};
    return {hold:false,plan};
  }
  // An allied army already in the field is the active task force. Do not
  // strand a later recovery group for another full planning window: it can
  // reinforce the campaign as a distinct squad while keeping its own guards.
  if(allies.some(id=>id!==t&&['advance','assault'].includes(g.aiState[id]?.phase)&&
    (g.aiState[id]?.attackIds||[]).length>=3))return null;
  const ready=allies.map(id=>({id,units:aiCoalitionEligible(g,id,now)})).filter(item=>
    item.units.length>=aiRecovery.assaultMinimum(g,item.id,policy));
  const key=alliance+'Pending';
  if(!ready.length){delete store[key];return {hold:true};}
  if(store[key]===undefined)store[key]=now;
  const waited=now-store[key];
  const maxWait=g.difficulty==='hard'?16:g.difficulty==='normal'?22:27;
  if(ready.length<2){
    if(waited<maxWait)return {hold:true};
    // One CPU may have been destroyed or pinned down: never deadlock the
    // surviving army indefinitely while waiting for a partner.
    // Keep the expired deadline until the ready roster changes or a plan
    // is formed. A rejected local assault must not restart this wait.
    return null;
  }
  if(ready.length<allies.length&&waited<Math.min(maxWait,5))return {hold:true};
  const objective=aiCoalitionObjective(g,t,home,policy);
  if(!objective){delete store[key];return null;}
  const participants=ready.map(item=>({
    id:item.id,units:item.units,staging:g.aiState[item.id].staging,
    approach:aiCoalitionApproach(g.aiState[item.id].staging,objective),
    eta:0
  }));
  for(const p of participants)p.eta=aiCoalitionMarchETA(p.staging,p.approach,p.units);
  // A team must not charge a scouted fortress with a plainly inferior force.
  // This uses discovered enemy defenses only, never omniscient combat strength.
  const combined=participants.flatMap(item=>item.units);
  const risk=aiProjectedAssaultRisk(g,t,combined,objective);
  if(risk.seen>0&&risk.ratio<(policy.assaultMargin||.9)*.78&&waited<maxWait+10)
    return {hold:true};
  const slowest=Math.max(...participants.map(item=>item.eta));
  const arrival=now+slowest+5;
  plan={id:Math.floor(now*10)+'-'+alliance,alliance,target:objective,
    created:now,arrival,expires:arrival+17,
    members:participants.map(item=>item.id),launchAt:Object.create(null),
    approachAt:Object.create(null),travelETA:Object.create(null),launched:Object.create(null)};
  for(const item of participants){
    plan.travelETA[item.id]=Math.round(item.eta*10)/10;
    plan.approachAt[item.id]=item.approach;
    plan.launchAt[item.id]=arrival-item.eta;
  }
  store[alliance]=plan;delete store[key];
  trackMatchEvent(g,'coalitionPlan',t,{members:[...plan.members],targetTeam:objective.team,
    x:Math.round(objective.x),y:Math.round(objective.y),arrivalAt:Math.round(arrival),
    eta: {...plan.travelETA}});
  if(!Object.prototype.hasOwnProperty.call(plan.launchAt,t))return {hold:true};
  return now>=plan.launchAt[t]?{hold:false,plan}:{hold:true,plan};
}

const breakthroughDoctrine=new BreakthroughDoctrine({dist,hostile,canSee,UNITS,BUILDINGS,
  combatEffectiveness,trackMatchEvent});
const defenseDoctrine=new DefenseDoctrine({dist,hostile,canSee,UNITS,BUILDINGS,
  combatEffectiveness,trackMatchEvent});
const infantryFloodDoctrine=new InfantryFloodDoctrine();
const counterPressureDoctrine=new CounterPressureDoctrine({dist,hostile});
const economicRaidPlanner=new EconomicRaidPlanner({dist,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent});
const tacticalController=new TacticalController({economicRaidPlanner,breakthroughDoctrine,defenseDoctrine,infantryFloodDoctrine,counterPressureDoctrine,formations,coalitionDiagnostics,W,H,dist,hostile,canSee,BUILDINGS,UNITS,trackMatchEvent,aiLivingArmy,aiPhase,aiTargetBase,aiPointOnLand,aiAssignRoles,aiGuardStations,aiSetOrder,aiTrackBattleTrade,aiEngagementRisk,aiFightingPower,aiCoalitionSchedule,aiProjectedAssaultRisk,aiFocusFire,aiCombatMicro,isAlly,combatEffectiveness,aiRecovery,allianceRelief});
function aiTactics(g,t,policy){return tacticalController.update(g,t,policy);}

// Reserve credits for the NEXT strategic purchase before queuing more troops.
// This is a real budget (not extra income). The same function is used by all
// difficulty settings; policy only affects the size of a modest safety buffer.
function aiStrategicBudget(g,t,owned,policy){return strategicBudgetPlanner.evaluate(g,t,owned,policy);}

function updateAI(g,t,dt){
  const previous=aiVisibilityCache;
  aiVisibilityCache=refreshAIVisibility(g,t);
  try{return decideAI(g,t,dt);}finally{aiVisibilityCache=previous;}
}
function decideAI(g,t,dt){
  const state=g.aiState[t],difficulty=g.difficulty;
  const policy=policyFor(g,t);
  const rapid=DecisionPacing.rapid(g,policy);
  const queueDepth=DecisionPacing.queueDepth(g,policy);
  const continuity=ContinuousProductionPlanner.enabled(g,policy);
  const highCommand=HighCommandDoctrine.operational(g,policy);
  const revisedCommand=HighCommandDoctrine.revised(g,policy);
  const forecastEnabled=StrategicInvestmentPlanner.enabled(g,policy);
  const incomeForecast=forecastEnabled?StrategicInvestmentPlanner.sample(state,g.elapsed,g.matchStats[t].oreDelivered):null;
  const strategic=highCommand&&incomeForecast?.ready;
  // The initial legacy delay must not leak into a live Hard opening. Respect
  // explicitly scheduled waits in historical/headless test scenarios.
  if(rapid&&g.elapsed<=dt+1e-8&&state.think===4)state.think=0;
  state.rapidDecisions=rapid;
  if(g.unitSeparationEnabled!==false)aiRecovery.evaluate(g,t);
  state.think-=dt;
  state.decide=(state.decide||0)-dt;
  if(state.think<=0){
    state.think=DecisionPacing.economyDelay(g,policy,Math.random);
    // The new recovery scheduler uses only enemies seen by this alliance;
    // it must not treat a fogged opponent as a known ore-field danger.
    const observedOreThreat=(game,team,x,y)=>game.entities.some(e=>e.hp>0&&
      hostile(game,team,e.team)&&canSee(game,team,e)&&
      (e.kind==='unit' ? (UNITS[e.type]?.range||0)>0 : (BUILDINGS[e.type]?.range||0)>0)&&
      Math.hypot(e.x-x,e.y-y)<(e.kind==='unit'?UNITS[e.type].range+e.r+105:BUILDINGS[e.type].range+95));
    const recovery=aiRecovery.recover(g,t,{homeTerritory:(team,x,y)=>homeTerritory(team,x,y,g),harvesterThreat:observedOreThreat,
      release:u=>harvestFields.release(u),allowLoadedRecovery:!g.legacyEconomy&&policy.tacticalRevision==null});
    if(recovery)trackMatchEvent(g,'economyRecovery',t,recovery);
    const observed=aiObserveOpponent(g,t,policy);
    let owned=g.entities.filter(e=>e.team===t&&e.kind==='building'&&e.hp>0);
    const count=typ=>owned.filter(e=>e.type===typ).length;
    const built=typ=>owned.filter(e=>e.type===typ&&e.progress>=1).length;
    let buildIntent=null,queueGoal=null,queueChoice=null,commandDecision=null,commandProposals=null;
    const forecast=strategic?{...incomeForecast,demand:StrategicInvestmentPlanner.demand(owned,UNITS)}:null;
    function build(typ,ox,oy){
      if(g.buildJobs[t]&&g.buildJobs[t].type!==typ)return false;
      if(revisedCommand&&!g.buildJobs[t]&&g.elapsed<(state.blockedBuilds?.[typ]||0))return false;
       if(!g.buildJobs[t]&&unlocked(g,t,BUILDINGS[typ])&&hasHQ(g,t))buildIntent={kind:'building',type:typ,cost:BUILDINGS[typ].cost,critical:(!count(typ)&&['barracks','factory','generator','refinery'].includes(typ))||typ==='refinery'&&g.elapsed<165||typ==='generator'&&powerOf(g,t).low};
       if(!g.buildJobs[t]&&g.credits[t]<BUILDINGS[typ].cost)return false;
       if(!g.buildJobs[t]){command(g,t,{action:'prepareBuild',unitType:typ});
         if(strategic&&g.buildJobs[t]?.type===typ)StrategicInvestmentPlanner.paid(state,g.elapsed,'building',typ);
         return true;}
       if(!g.buildJobs[t].ready)return true;
       const b=owned.find(e=>e.type==='hq')||owned[0];if(!b)return false;
      if(g.unitSeparationEnabled!==false&&(typ==='bunker'||typ==='turret')){
        const approach=rushIntel.center||(CombatIntelligence.enabled(g,policy)?assessment?.imminent[0]||assessment?.threats[0]:null)||nearbyHostileStart;
        const site=defensePerimeter.choose({g,t,type:typ,owned,hq:b,approach,expanded:highCommand,coverageAware:CombatIntelligence.enabled(g,policy),
          valid:(x,y)=>x>70&&x<W-70&&y>70&&y<H-70&&
            !occupied(g,x,y,BUILDINGS[typ].r)&&!nearOre(g,x,y,BUILDINGS[typ].r)&&
            hasConstructionReach(g,t,x,y)});
        if(site){command(g,t,{action:'placeBuild',x:site.x,y:site.y});return true;}
        // A prepared defense stays ready until an actual perimeter slot is free.
        // It must not silently fall back to a useless site in the base core.
        if(!revisedCommand)return false;
        for(const asset of owned.filter(e=>['refinery','factory','barracks','hq'].includes(e.type)&&e!==b)){
          const alternate=defensePerimeter.choose({g,t,type:typ,owned,hq:asset,approach,expanded:true,coverageAware:CombatIntelligence.enabled(g,policy),
            valid:(x,y)=>x>70&&x<W-70&&y>70&&y<H-70&&!occupied(g,x,y,BUILDINGS[typ].r)&&!nearOre(g,x,y,BUILDINGS[typ].r)&&hasConstructionReach(g,t,x,y)});
          if(alternate){command(g,t,{action:'placeBuild',x:alternate.x,y:alternate.y});return true;}
        }
        return false;
      }
      if(!g.legacyEconomy&&g.unitSeparationEnabled!==false&&typ==='refinery'&&g.elapsed<105){
        const localOre=g.ore.filter(o=>homeTerritory(t,o.x,o.y,g)&&!onWater(o.x,o.y));
        const site=openingDefense.refinerySite(b,localOre,(x,y)=>x>70&&x<W-70&&y>70&&y<H-70&&
          homeTerritory(t,x,y,g)&&!occupied(g,x,y,BUILDINGS.refinery.r)&&!nearOre(g,x,y,BUILDINGS.refinery.r)&&hasConstructionReach(g,t,x,y),nearbyHostileStart);
        if(site){command(g,t,{action:'placeBuild',x:site.x,y:site.y});return true;}
      }
      if(highCommand&&typ==='refinery'){
        const depots=owned.filter(e=>e.type==='refinery'&&e.progress>=1);
        const fields=g.ore.filter(o=>o.amount>100&&homeTerritory(t,o.x,o.y,g)&&!onWater(o.x,o.y)&&!observedOreThreat(g,t,o.x,o.y));
        const candidates=[];
        for(const ore of fields)for(const radius of [160,225,300])for(let i=0;i<12;i++){
          const x=ore.x+Math.cos(i*Math.PI/6)*radius,y=ore.y+Math.sin(i*Math.PI/6)*radius,r=BUILDINGS.refinery.r;
          if(!homeTerritory(t,x,y,g)||x<=70||x>=W-70||y<=70||y>=H-70||occupied(g,x,y,r)||nearOre(g,x,y,r)||!hasConstructionReach(g,t,x,y)||observedOreThreat(g,t,x,y))continue;
          const savings=fields.reduce((n,o)=>n+Math.min(8000,o.amount)*Math.max(0,Math.min(...depots.map(d=>dist(d,o)))-Math.hypot(o.x-x,o.y-y)),0);
          candidates.push({x,y,score:savings});
        }
        candidates.sort((a,b)=>b.score-a.score);
        const site=candidates[0];if(site){command(g,t,{action:'placeBuild',x:site.x,y:site.y});return true;}
      }
      const offsets=[[0,0],[-32,0],[32,0],[0,-35],[0,35],[-60,-60],[60,60],[-75,70],[75,-70]];
      for(const [dx,dy] of offsets){const x=b.x+ox+dx,y=b.y+oy+dy,r=BUILDINGS[typ].r;
        if(x>70&&x<W-70&&y>70&&y<H-70&&!occupied(g,x,y,r)&&!nearOre(g,x,y,r)&&hasConstructionReach(g,t,x,y)){
          command(g,t,{action:'placeBuild',x,y});return true;
        }
      }
      // Fallback: seek the nearest free buildable slot when the preferred position is blocked.
      for(let radius=140;radius<345;radius+=55)for(let k=0;k<24;k++){
        const a=k*Math.PI/12;const x=b.x+Math.cos(a)*radius,y=b.y+Math.sin(a)*radius,r=BUILDINGS[typ].r;
        if(x>70&&x<W-70&&y>70&&y<H-70&&!occupied(g,x,y,r)&&!nearOre(g,x,y,r)&&hasConstructionReach(g,t,x,y)){
          command(g,t,{action:'placeBuild',x,y});return true;
        }
      }
      return false;
    }
    // Incoming infantry swarms may justify a paid Bunker *before* optional
    // industry. The threat consists exclusively of currently visible enemies.
    const assessment=g.unitSeparationEnabled!==false?defenseDoctrine.assess(g,t,owned,policy):null;
    const rushIntel=assessment?.rush||{count:0,center:null};
    // An earlier legal sighting can keep counter-production on alert briefly
    // after infantry leaves vision; it never supplies a hidden target position.
    const recentFlood=g.unitSeparationEnabled!==false&&
      g.elapsed<(state.infantryFloodUntil||0);
    const counterInfantry=Math.max(rushIntel.count,
      recentFlood?Math.min(state.recentInfantryCount||0,16):0);
    const rushHQ=owned.find(b=>b.type==='hq')||owned[0];
    // Spawn locations are public to all sides. A neighboring hostile opening
    // is riskier even before we can see any enemy; no hidden troop is assumed.
    const nearbyHostileStart=rushHQ?g.spawns.map(([x,y],team)=>({x,y,team}))
      .filter(p=>hostile(g,t,p.team))
      .sort((a,b)=>dist(a,rushHQ)-dist(b,rushHQ))[0]:null;
    const openingExposure=g.unitSeparationEnabled!==false&&g.elapsed<82&&
      nearbyHostileStart&&dist(nearbyHostileStart,rushHQ)<1550;
    const rushHeading=rushHQ&&(rushIntel.center||nearbyHostileStart)?
      Math.atan2((rushIntel.center||nearbyHostileStart).y-rushHQ.y,
        (rushIntel.center||nearbyHostileStart).x-rushHQ.x):0;
    const rushOffset={x:Math.round(Math.cos(rushHeading)*160),
                      y:Math.round(Math.sin(rushHeading)*160)};
    // Deliberate build order: income and power before heavy industry.
    let opening=assessment?openingDefense.evaluate(g,t,owned,policy,assessment):null;
    // Do not let a stale distant infantry contact halt an adequately guarded
    // economy. Fresh damage or any imminent attacker preserves the screen.
    if(revisedCommand&&opening?.screen&&!opening.holdEconomy&&!assessment.imminent.length&&!assessment.recentHit&&
       owned.filter(b=>b.type==='bunker'&&b.progress>=1).length>=2&&
       g.entities.filter(e=>e.team===t&&e.kind==='unit'&&UNITS[e.type]?.damage>0&&e.hp>0&&dist(e,rushHQ)<800).length>=6)opening=null;
    state.openingGuardTarget=!g.legacyEconomy&&assessment&&policy.dynamicOpeningUntil&&g.elapsed<policy.dynamicOpeningUntil&&
      nearbyHostileStart&&dist(nearbyHostileStart,rushHQ)<(policy.openingExposureDistance||1550)?
      Math.min(policy.dynamicOpeningGuard,Math.max(policy.exposedOpeningGuards||4,opening?.target||0)):0;
    const productionIntel=strategic?OpponentModel.focused(state.intel,state.targetTeam,!!assessment?.imminent.length||assessment?.recentHit):observed;
    const expansionStart=continuity&&g.matchStats[t].oreDelivered>=8000?(policy.earlyExpansionAfter??180):(policy.expansionAfter||260);
    const safeOre=policy.adaptiveExpansion&&g.elapsed>=expansionStart||strategic?g.ore.filter(o=>
      homeTerritory(t,o.x,o.y,g)&&!onWater(o.x,o.y)&&!observedOreThreat(g,t,o.x,o.y)):[];
    if(forecast){forecast.remainingOre=safeOre.reduce((n,o)=>n+Math.max(0,o.amount),0);if(forecast.remainingOre===0)forecast.rate=0;}
    let expansionPlan=policy.adaptiveExpansion&&g.elapsed>=expansionStart?
      expansionPlanner.evaluate(g,t,owned,continuity?{...policy,expansionAfter:expansionStart}:policy,assessment,powerOf(g,t),safeOre,forecast):null;
    let expansionFunded=false;
    let technologyPlan=expansionPlan&&!highCommand?null:technologyPlanner.evaluate(g,t,owned,policy,assessment,productionIntel,powerOf(g,t),forecast);
    let armorPlan=(technologyPlan||expansionPlan)&&!highCommand?null:combinedArms.evaluate(g,t,owned,policy,assessment);
    const liveWorkers=g.entities.filter(e=>e.team===t&&e.type==='harvester'&&e.hp>0).length;
    const localFighters=g.entities.filter(e=>e.team===t&&e.kind==='unit'&&e.hp>0&&UNITS[e.type]?.damage>0&&rushHQ&&dist(e,rushHQ)<1000).length;
    const immediateDanger=(assessment?.imminent.length||0)>Math.max(3,localFighters);
    if(highCommand){
      // Live optional proposals must respect the same placement eligibility as
      // the actual paid build command. Preserve old explicit evaluation revisions.
      const feasible=p=>policy.tacticalRevision==null?StrategicInvestmentPlanner.feasiblePlacement(state,g.elapsed,p):p;
      const choices={expansion:feasible(expansionPlan),technology:feasible(technologyPlan),armor:armorPlan,workers:liveWorkers,criticalThreat:immediateDanger};
      const plans=strategic?StrategicInvestmentPlanner.choose(state,g.elapsed,{...choices,credits:g.credits[t],forecast,demand:forecast.demand,retryAbandoned:StrategicInvestmentPlanner.retryAbandoned(policy)}):StrategicCommand.investments(choices);
      commandProposals={economy:expansionPlan,technology:technologyPlan,armor:armorPlan};
      commandDecision=plans;
      expansionPlan=plans.expansion;technologyPlan=plans.technology;armorPlan=plans.armor;
    }
    const defensePlan=highCommand&&assessment?(HighCommandDoctrine.defense(g,t,owned,assessment,powerOf(g,t),liveWorkers,localFighters,BUILDINGS,policy.defenseLimit??5)||
      (CombatIntelligence.enabled(g,policy)&&g.elapsed>=200&&!g.buildJobs[t]?CombatIntelligence.perimeterNeed(owned,assessment,powerOf(g,t),liveWorkers,localFighters,BUILDINGS,dist,policy.defenseLimit??7):null)):null;
    const restoreWorkforce=assessment&&!opening?.holdEconomy&&!powerOf(g,t).low&&(count('factory')||count('refinery')<2)&&openingDefense.restoreWorkforce(g,t,owned,assessment);
    if(opening?.holdEconomy){build(opening.build,rushOffset.x,rushOffset.y);}
    const bootstrapping=opening?.holdEconomy||(!g.legacyEconomy&&hasHQ(g,t)&&aiRecovery.ensureInfrastructure(g,t,{owned,build,command,BUILDINGS,UNITS}));
    if(!bootstrapping){
    if(g.buildJobs[t]){
      const job=g.buildJobs[t];build(job.type,-155,180);owned=g.entities.filter(e=>e.team===t&&e.kind==='building'&&e.hp>0);
      if(revisedCommand&&g.buildJobs[t]===job&&job.ready){
        state.readyBuildBlockedSince??=g.elapsed;
        if(g.elapsed-state.readyBuildBlockedSince>=8){
          state.blockedBuilds||={};state.blockedBuilds[job.type]=g.elapsed+25;
          command(g,t,{action:'cancelBuild'});state.readyBuildBlockedSince=null;
          trackMatchEvent(g,'buildPlacementRecovery',t,{type:job.type});
        }
      }else state.readyBuildBlockedSince=null;
    }else state.readyBuildBlockedSince=null;
    if(!hasHQ(g,t)){
      const mcv=g.entities.find(e=>e.team===t&&e.type==='mcv');
      if(mcv){
        command(g,t,{action:'deploy',unitId:mcv.id});
        if(g.entities.includes(mcv)&&mcv.order?.type!=='move'){
          for(let k=0;k<30;k++){
            const x=clamp(mcv.x+rand(-400,400),150,W-150),y=clamp(mcv.y+rand(-400,400),150,H-150);
            if(!occupied(g,x,y,BUILDINGS.hq.r,mcv.id)&&!nearOre(g,x,y,BUILDINGS.hq.r)){
              mcv.order={type:'move',x,y};break;
            }
          }
        }
      }
      else if(count('factory')){const f=owned.find(e=>e.type==='factory'&&e.progress>=1);if(f&&!owned.some(b=>b.queue?.some(q=>q.type==='mcv')))command(g,t,{action:'train',buildingId:f.id,unitType:'mcv',count:1});}
    }
    else if(restoreWorkforce){
      if(!count('factory')&&count('refinery')<2){
        const power=powerOf(g,t);
        // A second depot must not trigger the 70% low-power production penalty.
        if(power.supply-power.load<BUILDINGS.refinery.powerUse)build('generator',-175,-245);
        else build('refinery',-80,-305);
      }
    }
    else if(opening?.screen&&!powerOf(g,t).low){
      if(opening.build&&count(opening.build)<(opening.desiredBuildings||1))build(opening.build,opening.build==='barracks'?30:rushOffset.x,opening.build==='barracks'?300:rushOffset.y);
    }
    else if(powerOf(g,t).low&&g.credits[t]>=BUILDINGS.generator.cost)build('generator',-250,205);
    else if(!count('barracks'))build('barracks',30,300);
    else if(!count('generator'))build('generator',-175,-245);
    else if(openingExposure&&built('barracks')&&built('generator')&&
            count('bunker')===0&&g.credits[t]>=BUILDINGS.bunker.cost+85)
      build('bunker',rushOffset.x,rushOffset.y);
    else if(counterInfantry>=6&&built('barracks')&&count('bunker')<2&&
            g.credits[t]>=BUILDINGS.bunker.cost+75)
      build('bunker',rushOffset.x,rushOffset.y);
    else if(!count('factory')&&built('generator'))build('factory',-270,25);
    else if(g.elapsed>70&&(g.elapsed-(state.lastHomeThreat||-1000)<55||
              g.elapsed-(state.lastRouted||-1000)<36)&&count('bunker')<2&&
              g.credits[t]>=BUILDINGS.bunker.cost+150)build('bunker',-210,275);
    else if(expansionPlan&&!powerOf(g,t).low){
      if(expansionPlan.kind==='building'&&!g.buildJobs[t]){
        const offsets={refinery:[-80,-305],generator:[-175,-245],factory:[200,-70],barracks:[135,250]};
        const before=g.credits[t];build(expansionPlan.type,...offsets[expansionPlan.type]);
        expansionFunded=g.credits[t]<before;
      }else if(expansionPlan.kind==='unit'){
        const before=g.credits[t];
        command(g,t,{action:'train',buildingId:expansionPlan.producer,unitType:'harvester',count:1});
        expansionFunded=g.credits[t]<before;
      }
      if(expansionFunded){
        if(strategic&&expansionPlan.kind==='unit')StrategicInvestmentPlanner.paid(state,g.elapsed,'unit',expansionPlan.type);
        trackMatchEvent(g,'economicExpansion',t,{type:expansionPlan.type,workers:expansionPlan.workers,target:expansionPlan.target});
      }
    }
    else if(technologyPlan&&!powerOf(g,t).low){
      if(technologyPlan.kind==='building'&&!g.buildJobs[t]){
        const offsets={radar:[-225,-220],tech:[-250,220],generator:[-175,-245],advanced:[-190,-260]};
        build(technologyPlan.type,...offsets[technologyPlan.type]);
      }
    }
    else if(armorPlan&&!powerOf(g,t).low){ /* save actual income for the next vehicle */ }
    else if(defensePlan&&g.credits[t]>=BUILDINGS[defensePlan].cost+UNITS.ranger.cost)build(defensePlan,rushOffset.x,rushOffset.y);
    else if(strategic){
      if(count('bunker')<2&&g.credits[t]>550)build('bunker',-210,275);
      else if(powerOf(g,t).low)build('generator',-250,205);
      // Optional industry and tech must come from the unified proposals above.
    }
    else if(!recentFlood&&count('refinery')<2&&g.elapsed>110&&g.credits[t]>=BUILDINGS.refinery.cost)build('refinery',-80,-305);
    else if(count('bunker')<2&&g.elapsed>80&&g.credits[t]>550)build('bunker',-210,275);
    else if(!recentFlood&&!count('radar')&&g.elapsed>100&&built('generator')&&g.credits[t]>=BUILDINGS.radar.cost)build('radar',-225,-220);
    else if(!recentFlood&&!count('tech')&&g.elapsed>165&&built('radar')&&g.credits[t]>=BUILDINGS.tech.cost)build('tech',-250,220);
    else if(!recentFlood&&count('tech')&&built('tech')&&!count('advanced')&&g.credits[t]>=BUILDINGS.advanced.cost)build('advanced',-190,-260);
    else if(!recentFlood&&count('turret')<1&&g.elapsed>150&&g.credits[t]>=BUILDINGS.turret.cost+250)build('turret',-210,275);
    else if(!recentFlood&&count('factory')<2&&g.elapsed>195&&count('refinery')>=2&&g.credits[t]>=BUILDINGS.factory.cost+250)build('factory',200,-70);
    // Additional Barracks now improve the shared infantry lane. Build a
    // second one when income supports it, not ahead of critical first industry.
    else if(!recentFlood&&count('barracks')<2&&built('factory')&&built('generator')&&
            g.elapsed>115&&g.credits[t]>=BUILDINGS.barracks.cost+UNITS.tank.cost+2*UNITS.ranger.cost&&
            count('refinery')>=2)build('barracks',135,250);
    else if(powerOf(g,t).low&&g.credits[t]>=BUILDINGS.generator.cost)build('generator',-250,205);
    if(g.entities.filter(e=>e.team===t&&e.type==='harvester').length===0 && g.credits[t]<UNITS.harvester.cost){
      const excess=owned.find(e=>e.type==='turret'||(e.type==='generator'&&!powerOf(g,t).low));
      if(excess)command(g,t,{action:'sell',buildingId:excess.id});
    }
    // Investment budget is recalculated after construction spending. An AI that
    // fills every lane whenever it has 160 credits cannot afford a tech upgrade.
    const budget=aiStrategicBudget(g,t,owned,policy);
    if(opening?.screen&&!powerOf(g,t).low){
      budget.reserve=opening.build&&count(opening.build)<(opening.desiredBuildings||1)&&g.buildJobs[t]?.type!==opening.build?BUILDINGS[opening.build].cost:0;
      budget.openingMobilization=true;
    }
    if(expansionPlan&&!expansionFunded)budget.reserve=Math.max(budget.reserve,expansionPlan.cost);
    // Established command uses the selected unpaid commitment, not an unrelated
    // legacy wish list. Opening and real restart reserves remain unchanged.
    if(strategic&&!restoreWorkforce&&!opening?.holdEconomy){
      budget.reserve=immediateDanger?0:Math.max(state.investment?.cost||0,(!g.buildJobs[t]&&buildIntent?.critical)?buildIntent.cost:0);
      if(state.investment&&!immediateDanger&&g.credits[t]<state.investment.cost+200)
        for(const b of owned)if(b.hp/b.maxHp>.5&&!assessment.imminent.some(e=>dist(e,b)<500))b.repairing=false;
    }
    state.budget=budget;
    const repairable=owned.filter(b=>b.progress>=1&&b.hp/b.maxHp<(policy.repairBelow||.65))
      .sort((a,b)=>(a.hp/a.maxHp)-(b.hp/b.maxHp));
    const rebuildingScreen=!g.legacyEconomy&&g.elapsed<165&&
      budget.harvesters<2&&budget.openingFighters<Math.max(4,policy.localGuard||3)&&!budget.nearThreat;
    if(rebuildingScreen||restoreWorkforce){for(const b of owned)b.repairing=false;}
    else for(const b of repairable.slice(0,2)){
      if(!b.repairing&&g.credits[t]>Math.max(budget.reserve,technologyPlan?.cost||0)+200)b.repairing=true;
    }
    const desiredHarvesters=g.elapsed>310&&count('refinery')>=2?5:g.elapsed>175&&count('refinery')>=2?4:3;
    let totalHarvesters=budget.harvesters;
    // Live paid workers use the same factory lane as combat vehicles.
    // Frozen headless scenarios retain the original production rules.
    const workerBuildings=g.unitSeparationEnabled===false?
      owned.filter(b=>b.type==='hq'||b.type==='refinery'):
      (rapid||continuity)?productionLanePlanner.lanes(owned).filter(l=>l.type==='factory').map(l=>l.building):owned.filter(b=>b.type==='factory');
    for(const b of workerBuildings){
      if(expansionPlan||b.progress<1||b.queue.length>=queueDepth||totalHarvesters>=desiredHarvesters||strategic&&totalHarvesters>=2)continue;
      if(opening?.screen&&!restoreWorkforce&&totalHarvesters>=1)continue;
      // Keep at least two workers, but don't spend the last 500 credits on a
      // third Harvester while visible attackers need an immediate counter.
      if((budget.activePressure||budget.openingMobilization||armorPlan||technologyPlan)&&totalHarvesters>=2)continue;
      const emergency=totalHarvesters<2;
      const floor=restoreWorkforce&&emergency?0:emergency?Math.min(budget.reserve,120):budget.reserve;
      if(g.credits[t]>=UNITS.harvester.cost+floor){
        const before=g.credits[t];
        command(g,t,{action:'train',buildingId:b.id,unitType:'harvester',count:1});
        if(g.credits[t]<before)totalHarvesters++;
      }
    }
    let fighters=g.entities.filter(u=>u.team===t&&u.hp>0&&u.kind==='unit'&&UNITS[u.type]?.damage>0).length+
      owned.reduce((n,b)=>n+(b.queue||[]).filter(q=>UNITS[q.type]?.damage>0).length,0);
    // During recovery, replenish the standing guard before resuming luxury tech.
    const recovering=(state.phase==='regroup'||g.elapsed-(state.lastRouted||-1000)<24);
    const minimumGarrison=Math.max(policy.localGuard||3,
      Math.ceil(policy.minimum*.85*(policy.garrisonFactor??1)),
      recovering?Math.ceil(policy.assemble*.9):0);
    // Fix confirmed by v2.4.6 match diagnostics: production used Barracks credits
    // before War Factories had a chance to pay for armor. The resulting army
    // contained 118 combat recruits but only two tanks across three CPUs.
    // Reserve *ordinary credits*, not a free armored-unit allowance, to finance
    // a balanced fighting force. Factory queues are scheduled first.
    const factories=owned.filter(b=>b.type==='factory'&&b.progress>=1&&
      b.queue.length<queueDepth&&unlocked(g,t,UNITS.tank));
    const queuedArmor=()=>owned.reduce((n,b)=>n+(b.queue||[]).filter(q=>
      (g.unitSeparationEnabled===false?q.type==='tank':['tank','siege'].includes(q.type))).length,0);
    const aliveArmor=()=>g.entities.filter(u=>u.team===t&&u.kind==='unit'&&u.hp>0&&
      (g.unitSeparationEnabled===false?u.type==='tank':['tank','siege'].includes(u.type))).length;
    const countUnitAndQueue=type=>g.entities.filter(u=>u.team===t&&u.kind==='unit'&&u.hp>0&&u.type===type).length+
      owned.reduce((n,b)=>n+(b.queue||[]).filter(q=>q.type===type).length,0);
    // Account for future infantry/tanks that are already paid for in queues.
    const desiredArmor=Math.max(2,Math.ceil(fighters*(difficulty==='hard'?.25:difficulty==='normal'?.19:.14)));
    const shouldFundArmor=()=>factories.length>0&&g.elapsed>58&&
      aliveArmor()+queuedArmor()<desiredArmor;
    const tankFloor=Math.min(120,budget.reserve);
    const tankPurchase=UNITS.tank.cost+tankFloor;
    const continuousProduction=rapid||continuity||(policy.adaptiveExpansion&&![42,43,44].includes(policy.tacticalRevision)&&!g.legacyEconomy&&g.unitSeparationEnabled!==false&&g.elapsed>=(policy.expansionAfter||260));
    let vehicleFunded=false,technologyFunded=Boolean(continuousProduction&&technologyPlan?.kind==='building'&&g.buildJobs[t]?.type===technologyPlan.type);
    const order=continuousProduction?productionLanePlanner.order(owned,armorPlan||((rapid||continuity)&&expansionPlan?.kind==='unit')?'factory':technologyPlan?.producer):[...owned].sort((a,b)=>((b.type==='factory'?1:0)-(a.type==='factory'?1:0))*(armorPlan||technologyPlan?.producer==='factory'?-1:1));
    const establishedContinuity=continuity&&(g.elapsed>=165||built('factory'));
    if(establishedContinuity){
      const emergency=highCommand?immediateDanger:budget.nearThreat&&budget.homeFighters<Math.max(policy.localGuard||3,counterInfantry*.6);
      queueGoal=StrategicCommand.funding({buildIntent,hasBuildJob:!!g.buildJobs[t],technology:technologyPlan,expansion:expansionPlan,expansionFunded,armor:armorPlan,
        highCommand,workers:liveWorkers,immediateDanger,emergency,restoreWorkforce,workerCount:totalHarvesters,
        factoryBuilt:built('factory'),workerCost:UNITS.harvester.cost,tankCost:UNITS.tank.cost,
        armorFallback:()=>!strategic&&shouldFundArmor()&&!budget.activePressure&&!budget.homeExposed&&productionLanePlanner.lanes(owned).some(l=>l.type==='factory'&&!l.depth)});
      queueChoice=b=>{
        if(b.type==='factory'&&(!highCommand||immediateDanger)&&counterInfantry>=6&&countUnitAndQueue('scout')<Math.max(2,Math.ceil(counterInfantry*.45))&&g.credits[t]>=UNITS.scout.cost)return 'scout';
        if(b.type==='barracks'&&productionIntel.modern&&((productionIntel.siege||0)>=.8||(productionIntel.armor||0)>=1.8)&&countUnitAndQueue('rocket')<Math.ceil(Math.max(1,fighters)*.50)&&g.credits[t]>=UNITS.rocket.cost)return 'rocket';
        if(b.type==='barracks'&&(!highCommand||immediateDanger)&&(budget.activePressure||budget.homeExposed||opening?.screen)&&countUnitAndQueue('ranger')<Math.max(7,Math.ceil(counterInfantry*.9))&&(observed.armor||0)<1.8)return 'ranger';
        return aiChooseProduction(g,t,b,productionIntel,policy,owned);
      };
    }
    if(!establishedContinuity)for(const b of order){
      if(!['factory','barracks'].includes(b.type)&&!g.legacyEconomy)continue;
      if(b.progress<1||b.queue.length>=queueDepth)continue;
      if(continuousProduction&&owned.filter(f=>f.type===b.type).reduce((n,f)=>n+f.queue.length,0)>=queueDepth)continue;
      // Never disarm the base just to save for tech: maintain a minimum garrison.
      // Emergency production still uses real credits and retains a small reserve.
      const queuedFighters=owned.reduce((n,f)=>n+(f.queue||[]).filter(q=>UNITS[q.type]?.damage>0).length,0);
      if(restoreWorkforce&&totalHarvesters<2&&!['refinery','generator'].includes(g.buildJobs[t]?.type))continue;
      if(opening?.screen&&opening.build&&count(opening.build)<(opening.desiredBuildings||1)&&g.buildJobs[t]?.type!==opening.build&&g.credits[t]<BUILDINGS[opening.build].cost+UNITS.ranger.cost)continue;
      const emergency=fighters<minimumGarrison ||
        (budget.defenseEmergency&&budget.homeFighters+queuedFighters<(policy.localGuard||3)+2);
      // Fund a single advanced purchase through the same authoritative commands.
      // Immediate defensive replenishment is never held behind a luxury reserve.
      if(technologyPlan&&!technologyFunded&&!emergency){
        if(technologyPlan.kind==='unit'&&b.type===technologyPlan.producer&&g.credits[t]>=technologyPlan.cost){
          const before=g.credits[t];
          command(g,t,{action:'train',buildingId:b.id,unitType:technologyPlan.type,count:1});
          if(g.credits[t]<before){technologyFunded=true;fighters++;}
        }
        // A genuine reservation may delay production, but surplus above it
        // can keep an empty lane running while the planned purchase waits.
        if(!continuousProduction||technologyFunded||b.queue.length||g.credits[t]<technologyPlan.cost+UNITS.ranger.cost)continue;
      }
      // A paid armored job gets first claim on income even during remembered
      // pressure, provided the actual local screen can sustain the purchase.
      // Do not refill the infantry lane or buy a cheaper buggy with its fund.
      if(armorPlan&&!vehicleFunded){
        if(b.type==='factory'){
          if(g.credits[t]>=armorPlan.cost){
            const before=g.credits[t];
            command(g,t,{action:'train',buildingId:b.id,unitType:armorPlan.type,count:1});
            if(g.credits[t]<before){vehicleFunded=true;fighters++;}
          }
          continue;
        }
        if(b.type==='barracks'&&!emergency&&(!continuousProduction||b.queue.length||g.credits[t]<armorPlan.cost+UNITS.ranger.cost))continue;
      }
      if(expansionPlan&&!expansionFunded&&!emergency&&(!continuousProduction||b.queue.length||g.credits[t]<expansionPlan.cost+UNITS.ranger.cost))continue;
      let spendingFloor=emergency?Math.min(budget.reserve,rapid&&budget.nearThreat?0:130):budget.reserve;
      if(continuousProduction&&!emergency){
        // Do not reserve a paid construction or strategic unit a second time.
        if(g.buildJobs[t]||expansionFunded||technologyFunded||vehicleFunded)spendingFloor=Math.min(spendingFloor,rapid?0:280);
        if(rapid&&budget.goal==='reserve')spendingFloor=0;
        if(expansionPlan&&!expansionFunded)spendingFloor=Math.max(spendingFloor,expansionPlan.cost);
        if(technologyPlan&&!technologyFunded)spendingFloor=Math.max(spendingFloor,technologyPlan.cost);
        if(armorPlan&&!vehicleFunded)spendingFloor=Math.max(spendingFloor,armorPlan.cost);
      }
      // Never sit on a hypothetical tank reserve while a real Rifle flood
      // threatens home. Likewise exposed starts need early paid infantry.
      const armorPriority=shouldFundArmor()&&!emergency&&!(continuousProduction&&((expansionPlan&&!expansionFunded)||(technologyPlan&&!technologyFunded)))&&
        !budget.activePressure&&!budget.homeExposed;
      // Check the affordable infantry counter BEFORE applying the tank-credit
      // hold, otherwise an endangered factory can sit idle despite having the
      // 360 credits needed for a legal Recon Buggy.
      const emergencyScout=b.type==='factory'&&observed.modern&&
        counterInfantry>=6&&g.credits[t]>=UNITS.scout.cost+Math.min(130,budget.reserve)&&
        countUnitAndQueue('scout')<Math.max(2,Math.ceil(counterInfantry*.45));
      // Normal armor investment still wins in the absence of a visible rush.
      if(b.type==='barracks'&&armorPriority&&g.credits[t]<tankPurchase)continue;
      if(b.type==='factory'&&armorPriority&&!emergencyScout&&g.credits[t]<tankPurchase)continue;
      let unitType=aiChooseProduction(g,t,b,observed,policy,owned);
      if(b.type==='factory'&&armorPriority&&!emergencyScout){
        // A tech-enabled siege quota helps dislodge observed fortifications;
        // otherwise preserve the affordable ordinary tank reserve.
        const siegeThreat=observed.modern&&observed.fortifications>=1.5&&built('tech')&&
          countUnitAndQueue('siege')<Math.max(1,Math.ceil(fighters*.10))&&
          g.credits[t]>=UNITS.siege.cost+tankFloor;
        unitType=siegeThreat?'siege':'tank';spendingFloor=tankFloor;
      }
      if(emergencyScout){unitType='scout';spendingFloor=Math.min(130,budget.reserve);}
      if(b.type==='barracks'&&observed.modern&&
         ((observed.siege||0)>=.8||(observed.armor||0)>=1.8)&&
         countUnitAndQueue('rocket')<Math.ceil(Math.max(1,fighters)*.50)&&
         g.credits[t]>=UNITS.rocket.cost+spendingFloor){
        unitType='rocket';
      }
      // Prioritize immediate throughput over an expensive ideal mix when
      // the base is short of infantry. This is standard paid Rifle training.
      if(b.type==='barracks'&&(!highCommand||immediateDanger)&&(budget.activePressure||budget.homeExposed||opening?.screen)&&
         countUnitAndQueue('ranger')<Math.max(7,Math.ceil(counterInfantry*.9))&&
         (observed.armor||0)<1.8)unitType='ranger';
      if(emergency&&b.type==='barracks'&&(!unitType||g.credits[t]-UNITS[unitType].cost<spendingFloor))unitType='ranger';
      if((!unitType||g.credits[t]-UNITS[unitType].cost<spendingFloor)&&
         (b.type==='barracks'||b.type==='factory')){
        // Keep the lane working with a cheaper legal unit when a preference
        // cannot be afforded. Every unit still costs its normal price.
        const budgetTypes=TRAINING[b.type].filter(type=>UNITS[type]?.damage>0&&
          unlocked(g,t,UNITS[type])&&g.credits[t]-UNITS[type].cost>=spendingFloor);
        if(budgetTypes.length)unitType=budgetTypes.sort((a,b)=>UNITS[a].cost-UNITS[b].cost)[0];
      }
      if(unitType&&g.credits[t]-UNITS[unitType].cost>=spendingFloor){
        const before=g.credits[t];
        command(g,t,{action:'train',buildingId:b.id,unitType:unitType,count:1});
        if(g.credits[t]<before){
          fighters++;
          if(emergencyScout&&unitType==='scout')state.counterScoutsQueued=(state.counterScoutsQueued||0)+1;
        }
      }
    }
  } // normal investment is suspended until the first economic chain exists
    if(continuity){
      owned=g.entities.filter(e=>e.team===t&&e.kind==='building'&&e.hp>0);
      if(!queueChoice&&!g.buildJobs[t]&&buildIntent)queueGoal=buildIntent;
      // Preserve opening workforce investment while income is still one worker.
      if(!queueChoice&&!g.buildJobs[t]&&g.elapsed<165&&state.budget?.reserve>0&&!queueGoal&&owned.some(b=>b.type==='refinery')&&!owned.some(b=>b.type==='factory')){
        const type=state.budget.goal;
        if(['factory','generator','barracks','refinery'].includes(type))queueGoal={kind:'building',type,cost:BUILDINGS[type].cost,critical:true};
      }
      // A paid restart job is not an unpaid credit reservation. If the economy
      // is completely gone, preserve only the specific replacement purchase.
      if(bootstrapping&&!g.buildJobs[t]&&!queueGoal&&owned.some(b=>b.type==='refinery'&&b.progress>=1)&&!g.entities.some(u=>u.team===t&&u.type==='harvester'&&u.hp>0)&&!owned.some(b=>b.includedHarvesterPending||b.queue?.some(q=>q.type==='harvester'))){
        queueGoal={kind:'unit',type:'harvester',producer:'factory',cost:UNITS.harvester.cost,critical:true};
      }
      if(strategic){
        // If a higher priority construction or recovery command superseded the
        // choice, do not keep pretending we are still financing the old goal.
        if(state.investment&&(!queueGoal||state.investment.kind!==queueGoal.kind||state.investment.type!==queueGoal.type))StrategicInvestmentPlanner.cancel(state,g.elapsed,'superseded',StrategicInvestmentPlanner.retryAbandoned(policy));
        queueGoal=StrategicInvestmentPlanner.funding(state,queueGoal,forecast);
      }
      continuousPlanner.fill(g,t,owned,{goal:queueGoal,depth:queueChoice?(policy.paidBuffer??(highCommand?2:queueDepth)):1,bridge:!!queueGoal?.commitment,flexibleBridge:strategic&&(policy.tacticalRevision===5302||policy.tacticalRevision===5301),
        choose:queueChoice|| (b=>aiChooseProduction(g,t,b,observed,policy,owned)),
        train:(b,type)=>{const before=g.credits[t];command(g,t,{action:'train',buildingId:b.id,unitType:type,count:1});if(g.credits[t]<before){if(type==='scout'&&counterInfantry>=6)state.counterScoutsQueued=(state.counterScoutsQueued||0)+1;
          if(strategic)StrategicInvestmentPlanner.paid(state,g.elapsed,'unit',type);
        }return g.credits[t]<before;}});
      if(policy.tacticalRevision==null||policy.tacticalRevision>=50)StrategicCommand.observe(state,g.elapsed,{proposals:commandProposals,decision:commandDecision,goal:queueGoal,hold:state.queueFunding,credits:g.credits[t],forecast,focus:productionIntel!==observed?state.targetTeam:null});
    }
  }
  // All skill levels share the same army state machine.
  if(state.decide<=(rapid?1e-8:0)){
    state.decide=DecisionPacing.tacticsDelay(g,policy);
    aiTactics(g,t,policy);
  }
}
function dispatch(ws,data){
  if(!data||typeof data!=='object')return;
  if(data.type==='create'){
    leave(ws);
    const mode=data.mode==='solo'?'solo':'online',g=newRoom(mode,data.options||{});
    g.players[0]={ws};ws.game=g;ws.team=0;
    send(ws,{type:'welcome',code:g.code,team:0,mode});send(ws,publicState(g));
  }else if(data.type==='join'){
    const code=String(data.code||'').trim().toUpperCase();if(!ROOM_RE.test(code))return send(ws,{type:'error',text:'Invalid room code'});
    const g=rooms.get(code);
    if(!g||g.mode!=='online')return send(ws,{type:'error',text:'Room not found'});
    const spot=!g.players[0]||!g.players[0].ws?.open?0:(!g.players[1]||!g.players[1].ws?.open?1:-1);
    if(spot===-1)return send(ws,{type:'error',text:'Room is full'});
    leave(ws);g.players[spot]={ws};g.emptySince=null;ws.game=g;ws.team=spot;
    send(ws,{type:'welcome',code:g.code,team:spot,mode:g.mode});send(ws,publicState(g));
    broadcast(g,{type:'notice',text:'A commander joined the battlefield',team:-1});
  }else if(data.type==='command'){
    if(ws.game&&ws.game.players[ws.team]?.ws===ws)command(ws.game,ws.team,data);
  }
}
function leave(ws){const g=ws.game;if(!g)return;const t=ws.team;if(g.players[t]?.ws===ws)g.players[t]=null;ws.game=null;ws.team=null;if(!g.players.some(Boolean))g.emptySince=Date.now();else broadcast(g,{type:'notice',text:'A commander disconnected',team:-1});}


// Self-contained local transport. No network calls, accounts or backend required.
class OfflineSocket {
 static OPEN=1;
 constructor(){this.readyState=0;this.open=true;this.game=null;this.team=null;setTimeout(()=>{if(this.open){this.readyState=1;this.onopen?.();}},5);}
 send(text){if(this.readyState!==1)return;try{dispatch(this,JSON.parse(text));}catch(err){this.receive({type:'error',text:'Command could not be processed'});}}
 receive(value){if(!this.open)return;this.onmessage?.({data:JSON.stringify(value)});}
 close(){if(!this.open)return;this.open=false;this.readyState=3;leave(this);this.onclose?.();}
}
const engineAPI={rooms,createGame,publicState,command,updateGame,shoot,finalMatchReport,trackMatchEvent,applyBuildingRepair,repairCreditsPerHp,remainingRepairCost,updateAI,aiTactics,aiCoalitionSchedule,coalitionDiagnostics,aiCoalitionMarchETA,aiCoalitionApproach,aiCoalitionEligible,aiTargetBase,strategicTargetPlanner,aiFightingPower,aiEngagementRisk,aiReserveSize,aiGuardStations,aiProjectedAssaultRisk,aiCombatMicro,aiAssignRoles,aiTrackBattleTrade,aiFocusFire,AI_PROFILES,AI_DOCTRINE,aiObserveOpponent,aiDesiredMix,aiChooseProduction,combatEffectiveness,aiStrategicBudget,findOreDock,harvestFields,harvesterTraffic,aiRecovery,allianceRelief,makeEntity,UNITS,BUILDINGS,powerOf,powerRate,actHarvester,hasHQ,hasActive,canSee,autoDefenseTarget,onWater,findRoute,moveToward,homeTerritory,harvesterThreat,harvesterDangerScore,harvesterRouteRules,isAlly,hostile,setActiveMap,waterAt,unitTouchesWater,drySegment};
if(headless)return engineAPI;
window.WebSocket=OfflineSocket;
if(location.search.includes("iron_test=1")||location.protocol==="about:")window.__ironTest=engineAPI;
let simLast=performance.now();
setInterval(()=>{
 const now=performance.now(),dt=clamp((now-simLast)/1000,0,.2);simLast=now;
 for(const game of rooms.values()){
  if(!game.players.some(Boolean))continue;
  updateGame(game,dt);
  if(game.seq%2===0)broadcast(game,publicState(game));
 }
},50);
  }
}

export { OfflineEngine };
