/** Schedules the existing shared infantry and vehicle FIFO lanes, not extra production. */
class ProductionLanePlanner {
  constructor({UNITS,TRAINING,unlocked}){Object.assign(this,{UNITS,TRAINING,unlocked});}
  lanes(owned){
    return ['barracks','factory'].flatMap(type=>{
      const sites=owned.filter(b=>b.type===type&&b.hp>0&&b.progress>=1);
      if(!sites.length)return [];
      return [{type,building:sites.find(b=>b.queue.length)||sites[0],depth:sites.reduce((n,b)=>n+b.queue.length,0)}];
    });
  }
  order(owned,priority){
    // Fund the chosen strategic unit first; otherwise avoid stacking a busy
    // lane while the other lane has no paid work at all.
    return this.lanes(owned).sort((a,b)=>Number(b.type===priority)-Number(a.type===priority)||a.depth-b.depth).map(l=>l.building);
  }
  sample(g,dt){
    const teams=g.players.map(()=>[]);
    for(const e of g.entities)if(e.kind==='building'&&e.hp>0&&e.progress>=1&&['barracks','factory'].includes(e.type))teams[e.team].push(e);
    for(let t=0;t<teams.length;t++){
      if(t===0&&!g.trainingAI)continue;
      const state=g.aiState[t];if(!state)continue;
      for(const lane of this.lanes(teams[t])){
        const stats=(state.productionLanes||={})[lane.type]||={available:0,idle:0,affordableIdle:0};
        stats.available+=dt;
        if(lane.depth)continue;
        stats.idle+=dt;
        if(this.TRAINING[lane.type].some(type=>this.UNITS[type].damage>0&&this.UNITS[type].cost<=g.credits[t]&&this.unlocked(g,t,this.UNITS[type])))stats.affordableIdle+=dt;
      }
    }
  }
  sampleAfterDecisions(g,dt){
    const teams=g.players.map(()=>[]);
    for(const e of g.entities)if(e.kind==='building'&&e.hp>0&&e.progress>=1&&['barracks','factory'].includes(e.type))teams[e.team].push(e);
    for(let t=0;t<teams.length;t++){
      if(t===0&&!g.trainingAI)continue;
      const state=g.aiState[t];if(!state)continue;
      for(const lane of this.lanes(teams[t])){
        const stats=(state.productionLanes||={})[lane.type]||={available:0,idle:0,affordableIdle:0};
        stats.afterDecisionAvailable=(stats.afterDecisionAvailable||0)+dt;
        if(lane.depth)continue;
        stats.afterDecisionIdle=(stats.afterDecisionIdle||0)+dt;
        const cost=Math.min(...this.TRAINING[lane.type].filter(type=>this.UNITS[type].damage>0&&this.unlocked(g,t,this.UNITS[type])).map(type=>this.UNITS[type].cost));
        if(g.credits[t]<cost)continue;
        stats.afterDecisionAffordableIdle=(stats.afterDecisionAffordableIdle||0)+dt;
        const funding=state.queueFunding;
        const reason=funding&&g.elapsed-funding.started<(funding.limit||6)&&g.credits[t]-funding.cost<cost?'reservedIdle':'unexplainedIdle';
        stats[reason]=(stats[reason]||0)+dt;
      }
    }
  }

}

export { ProductionLanePlanner };
