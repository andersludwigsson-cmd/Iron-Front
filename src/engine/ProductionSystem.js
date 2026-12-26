/** Per-lane unit training queues and spawn clearance; one shared rule for CPU and player. */
class ProductionSystem {
  constructor(context) { this.c=context; }

  train(g,t,msgIn) {
    const {UNITS,TRAINING,asType,getEntity,unlocked,send,clamp}=this.c;
    const typ=msgIn.unitType,b=getEntity(g,Number(msgIn.buildingId));
    // Only the frozen historical replay allows paid HQ/Refinery workers.
    const historicalHarvester=g.legacyEconomy&&g.unitSeparationEnabled===false&&typ==='harvester'&&
      (b?.type==='hq'||b?.type==='refinery');
    const allowed=historicalHarvester||
      (TRAINING[b?.type]?.includes(typ)&&!(g.legacyEconomy&&g.unitSeparationEnabled===false&&typ==='harvester'));
    if(!b||b.hp<=0||b.team!==t||b.kind!=='building'||b.progress<1||!asType(typ,UNITS)||
      !allowed)return;
    if(!unlocked(g,t,UNITS[typ]))return send(g.players[t]?.ws,{type:'error',text:'Requires operational Tech Center'});
    // One active job per production lane, with a FIFO queue of up to 15 jobs.
    // Barracks and War Factory have independent shared FIFO lanes.
    const category=historicalHarvester?'historical-harvester':b.type;
    const lane=g.entities.find(e=>e.team===t&&e.kind==='building'&&
      (category==='historical-harvester'?(e.type==='hq'||e.type==='refinery'):e.type===category)&&
      e.hp>0&&e.progress>=1&&e.queue.length>0)||b;
    const requested=clamp(Math.trunc(Number(msgIn.count)||1),1,5),slots=Math.max(0,15-lane.queue.length);
    const available=Math.floor(g.credits[t]/UNITS[typ].cost);
    const n=Math.min(requested,slots,available);
    if(n<=0)return send(g.players[t]?.ws,{type:'error',text:slots===0?'Production queue full (15)':'Not enough credits'});
    g.credits[t]-=n*UNITS[typ].cost;g.matchStats[t].creditsSpent+=n*UNITS[typ].cost;g.matchStats[t].creditsSpentUnits+=n*UNITS[typ].cost;
    for(let i=0;i<n;i++)lane.queue.push({type:typ,remaining:UNITS[typ].build,total:UNITS[typ].build});
    if(n<requested)send(g.players[t]?.ws,{type:'notice',team:t,text:`Added ${n} unit${n===1?'':'s'} (queue or credits limit)`});
  }

  // A single shared FIFO per category, accelerated by completed production sites.
  // Diminishing returns: 1 / 1.5 / 1.75 / 1.875x for one to four sites.
  // Historical golden-replay mode retains its original 1x timing.
  speedMultiplier(g,e) {
    if(g.unitSeparationEnabled===false||!['barracks','factory'].includes(e.type))return 1;
    const count=g.entities.filter(b=>b.kind==='building'&&b.type===e.type&&
      b.team===e.team&&b.hp>0&&b.progress>=1).length;
    return 1+(1-Math.pow(.5,Math.max(0,count-1)));
  }

  // Both paid jobs and the Refinery's bundled worker use the same safe exit.
  spawnUnit(g,e,type) {
    const {UNITS,clamp,W,H,occupied,makeEntity,statCount}=this.c;
    const def=UNITS[type];let x=e.x,y=e.y;
    for(let ring=0;ring<4;ring++){
      const radius=e.r+def.r+24+ring*32;
      for(let k=0;k<16;k++){
        const theta=(k/16)*Math.PI*2+((g.spawns[e.team]?.[0]??280)<W/2?0:Math.PI),tx=clamp(e.x+Math.cos(theta)*radius,20,W-20),ty=clamp(e.y+Math.sin(theta)*radius,20,H-20);
        if(!occupied(g,tx,ty,def.r)){x=tx;y=ty;break;}
      }
      if(x!==e.x||y!==e.y)break;
    }
    if(x===e.x&&y===e.y)return false;
    const rally=(e.type==='factory'||e.type==='barracks')?e.rally:null;
    const order=type==='harvester'?{type:'harvest'}:rally?{type:'move',x:rally.x,y:rally.y}:null;
    const un=makeEntity(type,e.team,x,y,false,{order});g.entities.push(un);g.matchStats[e.team].unitsProduced++;statCount(g.matchStats[e.team].unitsProducedByType,type);
    return true;
  }

  // A one-time entitlement purchased with the building, not a refundable queue job.
  releaseIncludedHarvester(g,e) {
    if(!e.includedHarvesterPending||e.type!=='refinery'||e.hp<=0||e.progress<1)return false;
    if(!this.spawnUnit(g,e,'harvester'))return false;
    e.includedHarvesterPending=false;
    return true;
  }

  advanceQueue(g,e,dt) {
    const {powerRate}=this.c;
    if(e.queue.length){const q=e.queue[0];q.remaining-=dt*powerRate(g,e.team)*this.speedMultiplier(g,e);if(q.remaining<=0){
      if(!this.spawnUnit(g,e,q.type)){q.remaining=0;return false;}
      e.queue.shift();
    }}
    return true;
  }
}

export { ProductionSystem };
