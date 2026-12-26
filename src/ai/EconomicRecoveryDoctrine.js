/** Fair, observable-economic-state recovery for all CPU difficulties.
 * It reads ONLY this faction's delivered ore and existing workforce, never enemy
 * fogged entities. It changes decisions, never income, costs or production time.
 */
class EconomicRecoveryDoctrine {
  constructor({windowSeconds=42,minIncome=180}={}){
    this.windowSeconds=windowSeconds;this.minIncome=minIncome;
  }
  evaluate(game,team){
    const state=game.aiState[team];
    const delivered=game.matchStats[team].oreDelivered;
    const now=game.elapsed;
    if(!state.economyWatch){state.economyWatch={at:now,ore:delivered};}
    const watch=state.economyWatch;
    if(now-watch.at>=this.windowSeconds){
      const delta=delivered-watch.ore;
      state.economyLastWindowIncome=delta;
      state.economyStalled=now>65&&delta<this.minIncome;
      watch.at=now;watch.ore=delivered;
    }
    return {stalled:!!state.economyStalled,lastWindowIncome:state.economyLastWindowIncome??null};
  }

  /** Resolve a measured own-income stall without spawning resources or moving
   * workers. One real worker per cooldown is allowed to select a fresh physical
   * route; an exhausted/unsafe home half is reported, not magically replenished. */
  recover(game,team,{homeTerritory,harvesterThreat,release,allowLoadedRecovery=false}){
    const state=game.aiState[team],now=game.elapsed;
    if(game.unitSeparationEnabled===false||!state.economyStalled||
       now<(state.nextEconomicRecoveryAt||0))return null;
    state.nextEconomicRecoveryAt=now+13;
    const workers=game.entities.filter(e=>e.hp>0&&e.team===team&&e.type==='harvester');
    const depots=game.entities.filter(e=>e.hp>0&&e.team===team&&
      (e.type==='refinery'||(game.legacyEconomy&&e.type==='hq'))&&e.progress>=1);
    const safeOre=game.ore.some(o=>o.amount>100&&homeTerritory(team,o.x,o.y)&&
      !harvesterThreat(game,team,o.x,o.y));
    // A real payload can still be unloaded after the final ore field empties.
    // Recover only an already loaded worker and an existing observed-safe depot.
    const canUnload=allowLoadedRecovery&&workers.some(u=>u.carry>0)&&depots.some(d=>!harvesterThreat(game,team,d.x,d.y));
    if(!workers.length||!depots.length||!safeOre&&!canUnload){
      state.economyRecoveryBlocked=!safeOre?'no-safe-home-ore':!depots.length?'no-depot':'no-workers';
      return null;
    }
    const eligible=workers.filter(u=>!safeOre?canUnload&&u.carry>0:
      u.carry>=180||u.harvestStatus?.startsWith('WAITING')||u.harvestStatus==='NO SAFE ROUTE'||
      (u.trafficProbe&&now-u.trafficProbe.at>7));
    if(!eligible.length)return null;
    eligible.sort((a,b)=>(b.carry>=180?1:0)-(a.carry>=180?1:0)||
      (b.trafficProbe?now-b.trafficProbe.at:0)-(a.trafficProbe?now-a.trafficProbe.at:0)||a.id-b.id);
    const u=eligible[0],loaded=u.carry>=180||!safeOre&&canUnload&&u.carry>0;
    u.nav=null;
    if(loaded){
      u.returnDock=null;u.returnDropId=null;u.returnDockRetryAt=0;
      u.returnDockBlacklist={};
    }else{
      release(u);u.harvestPark=null;u.harvestRetryAt=0;
      if(!u.order?.manualOre){
        if(u.order?.type==='harvest')u.order.oreId=null;
        u.harvestBlacklist={};
      }
    }
    u.trafficProbe=null;
    state.economyRecoveryActions=(state.economyRecoveryActions||0)+1;
    state.economyRecoveryBlocked=null;
    return {unitId:u.id,kind:loaded?'unload-route':'ore-route'};
  }

  /** Opening/recovery: protect funds for one legal ore chain before optional purchases.
   * Called only in live economy rules, with the same paid commands as the human.
   * Returns true while no completed refinery or actual worker is available. */
  ensureInfrastructure(g,t,{owned,build,command,BUILDINGS,UNITS}) {
    const refineries=owned.filter(b=>b.type==='refinery');
    const ref=refineries.find(b=>b.progress>=1);
    const hasWorker=g.entities.some(u=>u.team===t&&u.type==='harvester'&&u.hp>0);
    if(ref&&hasWorker)return false;
    const job=g.buildJobs[t];
    // Avoid repair spending consuming the only funds for an economic restart.
    for(const b of owned)b.repairing=false;
    const factories=owned.filter(b=>b.type==='factory'&&b.hp>0);
    const factory=factories.find(b=>b.progress>=1);
    const workerQueued=owned.some(b=>b.includedHarvesterPending||b.queue?.some(q=>q.type==='harvester'));
    const needRefinery=!refineries.length||(!hasWorker&&!workerQueued&&!factories.length);
    const required=needRefinery?BUILDINGS.refinery.cost:(!hasWorker&&!workerQueued?UNITS.harvester.cost:0);
    if(job&&job.type!=='refinery'&&g.credits[t]<required)command(g,t,{action:'cancelBuild'});
    const need=g.buildJobs[t]?.type==='refinery'?0:required;
    if(g.credits[t]<need){
      const priority=['advanced','radar','turret','bunker','tech','factory','barracks','generator'];
      const expendable=owned.filter(b=>priority.includes(b.type)&&
        !(b.type==='factory'&&!needRefinery&&!hasWorker)).sort((a,b)=>priority.indexOf(a.type)-priority.indexOf(b.type));
      for(const b of expendable){
        if(g.credits[t]>=need)break;
        command(g,t,{action:'sell',buildingId:b.id});
      }
    }
    if(g.buildJobs[t]){
      build(g.buildJobs[t].type,-155,180);
      return true;
    }
    if(needRefinery){build('refinery',-155,180);return true;}
    if(ref&&factory&&!hasWorker&&!workerQueued&&g.credits[t]>=UNITS.harvester.cost){
      command(g,t,{action:'train',buildingId:factory.id,unitType:'harvester',count:1});
    }
    return true;
  }

  /** A credible small raid must leave a home defense and use actual soldiers. */
  assaultMinimum(game,team,policy){
    const alliedCPUs=game.aiState.filter((_,id)=>(id>0||game.trainingAI&&game.symmetricEvaluation)&&id!==team&&
      game.alliances[id]===game.alliances[team]&&
      game.entities.some(e=>e.team===id&&e.kind==='building'&&e.hp>0)).length;
    if(game.unitSeparationEnabled===false)return Math.max(3,policy.minimum||6);
    return alliedCPUs||game.aiState[team].economyStalled?
      Math.max(3,Math.ceil((policy.minimum||6)*.53)):Math.max(3,policy.minimum||6);
  }
  guardCount(game,team,armySize,existing,threatened){
    if(game.unitSeparationEnabled===false||threatened)return existing;
    const partnered=game.aiState.some((_,id)=>(id>0||game.trainingAI&&game.symmetricEvaluation)&&id!==team&&
      game.alliances[id]===game.alliances[team]&&
      game.entities.some(e=>e.team===id&&e.kind==='building'&&e.hp>0));
    if(!partnered&&!game.aiState[team].economyStalled)return existing;
    return Math.min(existing,Math.max(2,Math.floor(armySize*.35)));
  }
}

export { EconomicRecoveryDoctrine };
