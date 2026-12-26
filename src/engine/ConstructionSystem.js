/** Paid construct-then-place buildings. Construction is independent of UI and rendering. */
class ConstructionSystem {
  constructor(context) { this.c=context; }

  prepareBuild(g,t,msgIn) {
    const {BUILDINGS,UNITS,asType,hasHQ,unlocked,occupied,nearOre,hasConstructionReach,makeEntity,statCount,msg,send,W,H}=this.c;
    const typ=msgIn.unitType;
    if(!asType(typ,BUILDINGS)||typ==='hq')return;
    if(!hasHQ(g,t))return send(g.players[t]?.ws,{type:'error',text:'Command Center required for construction'});
    if(g.buildJobs[t])return send(g.players[t]?.ws,{type:'error',text:'Finish or cancel current construction first'});
    const d=BUILDINGS[typ];
    if(!unlocked(g,t,d))return send(g.players[t]?.ws,{type:'error',text:'Requires '+BUILDINGS[d.requires].name});
    if(g.credits[t]<d.cost)return send(g.players[t]?.ws,{type:'error',text:'Not enough credits'});
    g.credits[t]-=d.cost;g.matchStats[t].creditsSpent+=d.cost;g.matchStats[t].creditsSpentBuildings+=d.cost;
    g.buildJobs[t]={type:typ,total:d.build,remaining:d.build,ready:false};
    msg(g,t,d.name+' under construction');
  }

  placeBuild(g,t,msgIn) {
    const {BUILDINGS,UNITS,asType,hasHQ,unlocked,occupied,nearOre,hasConstructionReach,makeEntity,statCount,msg,send,W,H}=this.c;
    const job=g.buildJobs[t],x=Number(msgIn.x),y=Number(msgIn.y);
    if(!job||!job.ready||!Number.isFinite(x)||!Number.isFinite(y))return;
    if(!hasHQ(g,t))return send(g.players[t]?.ws,{type:'error',text:'Deploy an MCV to restore construction'});
    if(!unlocked(g,t,BUILDINGS[job.type]))return send(g.players[t]?.ws,{type:'error',text:'Required technology is offline'});
    const d=BUILDINGS[job.type];
    if(x<70||x>W-70||y<70||y>H-70||occupied(g,x,y,d.r)||nearOre(g,x,y,d.r)||!hasConstructionReach(g,t,x,y))return send(g.players[t]?.ws,{type:'error',text:'Placement blocked, try another location'});
    const building=makeEntity(job.type,t,x,y,true);g.entities.push(building);
    if(job.type==='refinery'&&!g.legacyEconomy){building.includedHarvesterPending=true;this.c.releaseIncludedHarvester(g,building);}
    g.matchStats[t].buildingsBuilt++;statCount(g.matchStats[t].buildingsBuiltByType,job.type);g.buildJobs[t]=null;
    msg(g,t,d.name+' deployed');
  }

  cancelBuild(g,t,msgIn) {
    const {BUILDINGS,UNITS,asType,hasHQ,unlocked,occupied,nearOre,hasConstructionReach,makeEntity,statCount,msg,send,W,H}=this.c;
    const job=g.buildJobs[t];if(!job)return;
    g.credits[t]+=BUILDINGS[job.type].cost;g.matchStats[t].creditsSpent=Math.max(0,g.matchStats[t].creditsSpent-BUILDINGS[job.type].cost);
    g.matchStats[t].creditsSpentBuildings=Math.max(0,g.matchStats[t].creditsSpentBuildings-BUILDINGS[job.type].cost);
    g.matchStats[t].creditsRefunded+=BUILDINGS[job.type].cost;g.buildJobs[t]=null;
    msg(g,t,BUILDINGS[job.type].name+' cancelled · credits refunded');
  }

  advance(g,dt) {
    const {BUILDINGS,hasHQ,unlocked,powerRate,msg}=this.c;
  for(let t=0;t<g.players.length;t++){
    const job=g.buildJobs[t];if(!job||job.ready)continue;
    // Paused when command infrastructure is lost; recover by deploying an MCV.
    if(hasHQ(g,t)&&unlocked(g,t,BUILDINGS[job.type])){
      job.remaining=Math.max(0,job.remaining-dt*(job.type==='generator'?1:powerRate(g,t)));
      if(job.remaining<=0){job.ready=true;msg(g,t,BUILDINGS[job.type].name+' ready to place');}
    }
  }
  }
}

export { ConstructionSystem };
