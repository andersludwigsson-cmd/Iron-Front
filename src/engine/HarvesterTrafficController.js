/** Bounded deadlock detector for real Harvester movement; no teleporting or
 * extra resources. Only resets failed routes/reservations after a long stall.
 */
class HarvesterTrafficController {
  constructor({returnTimeout=8,fieldTimeout=13}={}){
    this.returnTimeout=returnTimeout;this.fieldTimeout=fieldTimeout;
  }
  observe(game,worker){
    const now=game.elapsed,old=worker.trafficProbe;
    if(!old){worker.trafficProbe={x:worker.x,y:worker.y,at:now,mode:worker.carry>=239?'return':'mine'};return null;}
    const mode=worker.carry>=239?'return':'mine';
    if(old.mode!==mode||Math.hypot(worker.x-old.x,worker.y-old.y)>12){
      worker.trafficProbe={x:worker.x,y:worker.y,at:now,mode};return null;
    }
    if(now-old.at<(mode==='return'?this.returnTimeout:this.fieldTimeout))return null;
    worker.trafficProbe={x:worker.x,y:worker.y,at:now,mode};
    if(mode==='return'&&worker.returnDock){
      const d=worker.returnDock;
      worker.returnDockBlacklist??={};
      worker.returnDockBlacklist[`${d.depotId}:${d.slot}`]=now+18;
      worker.returnDock=null;worker.nav=null;worker.returnDockRetryAt=now+0.7;
      return 'retry-unload';
    }
    if(mode==='mine'&&worker.harvestDock&&worker.harvestStatus!=='HARVESTING'){
      const dock=worker.harvestDock;
      worker.harvestDock=null;worker.nav=null;
      if(!worker.order?.manualOre){
        worker.harvestBlacklist??={};worker.harvestBlacklist[dock.id]=now+14;
        if(worker.order?.type==='harvest')worker.order.oreId=null;
      }
      worker.harvestRetryAt=now+1.1;
      return 'retry-field';
    }
    return null;
  }
  allowedReturn(worker,depot,slot,now){
    return (worker.returnDockBlacklist?.[`${depot.id}:${slot}`]??0)<=now;
  }
}

export { HarvesterTrafficController };
