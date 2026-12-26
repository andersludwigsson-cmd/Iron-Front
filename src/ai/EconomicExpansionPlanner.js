import { AIPolicy } from "./AIPolicy.js";
import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Paid post-opening investment advice, from own economy and observed danger. */
class EconomicExpansionPlanner {
  constructor({BUILDINGS,UNITS,dist}){Object.assign(this,{BUILDINGS,UNITS,dist});}
  evaluate(g,t,owned,policy,assessment,power,safeOre,forecast=null){
    if(!policy.adaptiveExpansion||[42,43,44].includes(policy.tacticalRevision)||g.legacyEconomy||g.unitSeparationEnabled===false||g.elapsed<(policy.expansionAfter||260)||!assessment||power.low||g.buildJobs[t])return null;
    const active=type=>owned.filter(b=>b.type===type&&b.hp>0&&b.progress>=1);
    const home=active('hq')[0],depots=active('refinery'),factories=active('factory'),barracks=active('barracks');
    if(!home||!depots.length||!factories.length||!barracks.length)return null;
    const own=g.entities.filter(e=>e.team===t&&e.kind==='unit'&&e.hp>0);
    const fighters=own.filter(u=>this.UNITS[u.type]?.damage>0);
    const local=fighters.filter(u=>this.dist(u,home)<850).length;
    const incoming=(assessment.imminent||assessment.threats||[]).filter(u=>this.UNITS[u.type]?.damage>0).length;
    const continuous=AIPolicy.intelligence(g,policy,47);
    if(continuous? (fighters.length<4||local<2||incoming>local||assessment.recentHit&&incoming>0&&local<incoming+3): (fighters.length<5||local<3||incoming>Math.floor(local/2)||assessment.recentHit&&incoming>0))return null;
    const jobs=owned.flatMap(b=>b.queue||[]);
    const living=own.filter(u=>u.type==='harvester').length;
    const workers=living+jobs.filter(q=>q.type==='harvester').length+owned.filter(b=>b.includedHarvesterPending).length;
    if(living<2)return null;
    const ore=safeOre.filter(o=>o.amount>100);
    const remaining=ore.reduce((n,o)=>n+o.amount,0);
    let target=Math.min(4+2*Math.floor((g.elapsed-(policy.expansionAfter||260))/100),ore.length*3,Math.floor(remaining/1800));
    if(forecast?.ready){
      // Size the workforce from actual deliveries and estimated lane demand,
      // but never add workers to a depleted field or assume all paid jobs are income.
      const yieldPerWorker=Math.max(8,forecast.gross/Math.max(1,living));
      const desired=Math.max(4,Math.ceil(forecast.demand*1.12/yieldPerWorker));
      target=Math.min(12,desired,ore.length*3,Math.floor(remaining/1800));
      if(forecast.recent===0&&living>=4)target=Math.min(target,living);
    }
    if(policy.workerLimit!=null)target=Math.min(target,policy.workerLimit);
    const revised=HighCommandDoctrine.revised(g,policy);
    const spare=power.supply-power.load;
    const building=type=>({kind:'building',type,cost:this.BUILDINGS[type].cost,target,workers});
    const withPower=type=>spare<(this.BUILDINGS[type].powerUse||0)?building('generator'):building(type);
    const lane=type=>owned.filter(b=>b.type===type).flatMap(b=>b.queue||[]);
    const factoryJobs=lane('factory'),infantryJobs=lane('barracks');
    // When surviving workers have to travel far, a legal nearby depot may
    // restore throughput more effectively than simply purchasing more workers.
    if(revised&&living>=4&&remaining>4000&&depots.length<Math.min(4,policy.industryLimit??4)&&
       !owned.some(b=>b.type==='refinery'&&b.progress<1)&&
       ore.every(o=>depots.every(d=>this.dist(d,o)>650))&&
       ore.some(o=>owned.some(b=>this.dist(b,o)<620)))return withPower('refinery');
    if(workers<target){
      if((policy.industryLimit==null||depots.length<policy.industryLimit)&&!owned.some(b=>b.type==='refinery'&&b.progress<1)&&(workers>=depots.length*3||(factoryJobs.length>=2&&depots.length<Math.ceil(target/2))))return withPower('refinery');
      if(factoryJobs.length<Math.min(3,policy.queueDepth||3)&&workers<depots.length*3)return {kind:'unit',type:'harvester',cost:this.UNITS.harvester.cost,producer:factories[0].id,target,workers};
    }
    if(living>=4&&remaining>4000&&(!forecast?.ready||forecast.gross>=forecast.demand)){
      const limit=Math.min(policy.industryLimit??4,1+Math.floor(living/3));
      for(const [type,sites,queue] of [['factory',factories,factoryJobs],['barracks',barracks,infantryJobs]]){
        if(sites.length<limit&&(!forecast?.ready||forecast.gross>=(forecast.demand+Math.pow(.5,sites.length)*(type==='factory'?56:47))*.95)&&owned.filter(b=>b.type===type).length===sites.length&&queue.length>=(continuous?2:Math.max(3,sites.length+2)))return withPower(type);
      }
    }
    return null;
  }
}

export { EconomicExpansionPlanner };
