/** Deterministic, persistent ore-dock reservations for autonomous harvesters.
 * Each ore deposit has separate, non-overlapping work spots. A blocked worker
 * retains its assigned spot; workers with no free spot wait rather than orbiting.
 * Uses real simulation entities, never DOM or renderer state.
 */
class HarvesterFieldScheduler {
  constructor({slotRadius=58,slotsPerField=8,gap=8}={}) {
    this.slotRadius=slotRadius;
    this.slotsPerField=slotsPerField;
    this.gap=gap;
  }
  slots(ore) {
    return Array.from({length:this.slotsPerField},(_,slot)=>{
      const a=2*Math.PI*slot/this.slotsPerField;
      return {id:ore.id,slot,x:ore.x+Math.cos(a)*this.slotRadius,y:ore.y+Math.sin(a)*this.slotRadius};
    });
  }
  workers(game,worker) {
    return game.entities.filter(v=>v!==worker&&v.hp>0&&v.type==='harvester'&&v.team===worker.team);
  }
  claimed(game,worker,oreId) {
    return this.workers(game,worker).filter(v=>v.order?.type==='harvest'&&v.harvestDock?.id===oreId);
  }
  occupancy(game,worker,oreId) {
    return this.claimed(game,worker,oreId).length;
  }
  free(game,worker,spot) {
    for(const other of this.workers(game,worker)) {
      const reserved=other.order?.type==='harvest'?other.harvestDock:null;
      if(reserved&&Math.hypot(spot.x-reserved.x,spot.y-reserved.y)<worker.r+other.r+this.gap)return false;
      // A miner returning with a full load still physically occupies the lane.
      if(Math.hypot(spot.x-other.x,spot.y-other.y)<worker.r+other.r+this.gap)return false;
    }
    return true;
  }
  // Existing reservations are invalidated by permanent hazards or competing
  // *claims*, never by a passing worker. Releasing on transient proximity caused
  // endless field-switching and blocked the whole CPU economy.
  claimStillValid(game,worker,spot) {
    return this.workers(game,worker).every(v=>{
      const claim=v.order?.type==='harvest'?v.harvestDock:null;
      return !claim || Math.hypot(spot.x-claim.x,spot.y-claim.y)>=worker.r+v.r+this.gap;
    });
  }
  valid(game,worker,spot,allowed) {
    return allowed(spot)&&this.free(game,worker,spot);
  }
  reserve(game,worker,ore,allowed,reachable) {
    const candidates=this.slots(ore).filter(p=>this.valid(game,worker,p,allowed))
      .sort((a,b)=>Math.hypot(worker.x-a.x,worker.y-a.y)-Math.hypot(worker.x-b.x,worker.y-b.y)||a.slot-b.slot);
    for(const spot of candidates)if(reachable(spot))return spot;
    return null;
  }
  dropSlots(depot,worker) {
    const radius=depot.r+worker.r+3.5;
    return Array.from({length:8},(_,slot)=>{
      const a=2*Math.PI*slot/8;
      return {depotId:depot.id,slot,x:depot.x+Math.cos(a)*radius,y:depot.y+Math.sin(a)*radius};
    });
  }
  reserveDrop(game,worker,depot,allowed,reachable) {
    const others=this.workers(game,worker);
    const points=this.dropSlots(depot,worker).filter(spot=>allowed(spot)&&others.every(v=>{
      const claim=v.returnDock;
      if(claim&&Math.hypot(spot.x-claim.x,spot.y-claim.y)<worker.r+v.r+this.gap)return false;
      return Math.hypot(spot.x-v.x,spot.y-v.y)>=worker.r+v.r+this.gap;
    })).sort((a,b)=>Math.hypot(worker.x-a.x,worker.y-a.y)-Math.hypot(worker.x-b.x,worker.y-b.y)||a.slot-b.slot);
    for(const place of points)if(reachable(place))return place;
    return null;
  }
  park(game,worker,ore,allowed) {
    // Waiting workers stage outside the mining ring, rather than stopping in
    // another miner's approach lane or in the middle of the deposit.
    const points=Array.from({length:12},(_,i)=>{
      const a=i*Math.PI/6;
      return {x:ore.x+Math.cos(a)*157,y:ore.y+Math.sin(a)*157,oreId:ore.id};
    });
    const claimed=this.workers(game,worker);
    return points.filter(p=>allowed(p)&&claimed.every(v=>
      (!v.harvestPark||Math.hypot(p.x-v.harvestPark.x,p.y-v.harvestPark.y)>worker.r+v.r+this.gap+10)&&
      Math.hypot(p.x-v.x,p.y-v.y)>worker.r+v.r+this.gap))
      .sort((a,b)=>Math.hypot(worker.x-a.x,worker.y-a.y)-Math.hypot(worker.x-b.x,worker.y-b.y))[0]||null;
  }
  release(worker) {
    worker.harvestDock=null;
    worker.harvestBlockedFor=0;
    worker.harvestLastDist=null;
    worker.harvestLastSpotId=null;
  }
}

export { HarvesterFieldScheduler };
