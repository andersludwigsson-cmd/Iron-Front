import { AIPolicy } from "./AIPolicy.js";
/** Shared paid input scheduler: paid shared queues, one concrete funding goal, bounded waits. */
class ContinuousProductionPlanner {
  constructor({UNITS,TRAINING,unlocked,lanes}){Object.assign(this,{UNITS,TRAINING,unlocked,lanes});}
  static enabled(g,policy){return AIPolicy.intelligence(g,policy,47);}
  // A changing recommendation must not restart a savings window forever.
  funding(g,t,goal){
    const state=g.aiState[t],now=g.elapsed;
    if(!goal){state.queueFunding=null;return null;}
    if(goal.commitment){
      if(now>=goal.deadline)return state.queueFunding=null;
      const same=state.queueFunding?.commitment===goal.commitment&&state.queueFunding.started===goal.started;
      return state.queueFunding={...goal,limit:goal.deadline-goal.started,bridged:same&&state.queueFunding.bridged,bridgeCount:same?(state.queueFunding.bridgeCount||0):0};
    }
    if(now<(state.queueFundingRestUntil||0))return null;
    const started=state.queueFunding?.started??now;
    const limit=goal.holdSeconds??(goal.critical?30:6);
    if(now-started>=limit){state.queueFunding=null;state.queueFundingRestUntil=now+(goal.critical?6:12);return null;}
    return state.queueFunding={...goal,started,limit,bridged:state.queueFunding?.bridged||false};
  }
  fill(g,t,owned,{goal=null,depth=2,choose,train,bridge=false,flexibleBridge=false}){
    const state=g.aiState[t];
    const legal=lane=>this.TRAINING[lane.type].filter(type=>this.UNITS[type].damage>0&&this.unlocked(g,t,this.UNITS[type])).sort((a,b)=>this.UNITS[a].cost-this.UNITS[b].cost);
    let lanes=this.lanes.lanes(owned);
    if(goal?.kind==='building'&&g.credits[t]>=goal.cost)goal=null; // construction already had its chance
    // The strategic unit is a real FIFO order, not a fictional reserve.
    if(goal?.kind==='unit'){
      const lane=lanes.find(l=>l.type===goal.producer);
      if(!lane||lane.depth>=depth||!this.TRAINING[lane.type].includes(goal.type)||!this.unlocked(g,t,this.UNITS[goal.type]))goal=null;
      else if(lane.depth&&lanes.some(l=>l.type!==lane.type&&!l.depth)&&!goal.critical&&g.credits[t]<goal.cost+Math.min(...lanes.filter(l=>l.type!==lane.type&&!l.depth).flatMap(l=>legal(l).map(type=>this.UNITS[type].cost))))goal=null;
      else if(g.credits[t]>=goal.cost){train(lane.building,goal.type);goal=null;}
    }
    let hold=this.funding(g,t,goal);
    // A single cheap job can overlap saving for a different lane/building.
    // Never repeatedly spend the same reserved money on cheap infantry.
    if(bridge&&hold&&(flexibleBridge?(hold.bridgeCount||0)<3:!hold.bridged)&&g.credits[t]<hold.cost){
      const lane=this.lanes.lanes(owned).filter(l=>!l.depth&&l.type!==hold.producer&&legal(l).length).sort((a,b)=>flexibleBridge?((state.laneWaitingSince?.[a.type]??g.elapsed)-(state.laneWaitingSince?.[b.type]??g.elapsed)):0)[0];
      if(lane){
        const type=legal(lane)[0],cost=this.UNITS[type].cost;
        const rate=hold.forecastRate!=null?hold.forecastRate:(state.economyLastWindowIncome||0)/42;
        const remaining=hold.limit-(g.elapsed-hold.started);
        // Use a conservative share of observed income, never unearned credits.
        // Retain the original deadline, and only bridge a currently empty lane.
        // Recompute after each paid purchase using real balance and a discounted
        // forecast. A bounded third job cannot continually starve the goal.
        if(rate>15&&g.credits[t]>=cost&&(hold.cost-(g.credits[t]-cost))/(rate*(flexibleBridge?.85:hold.forecastRate!=null?1:.75))<=remaining-2&&train(lane.building,type)){
          hold.bridged=true;hold.bridgeCount=(hold.bridgeCount||0)+1;
        }
      }
    }
    const floor=hold?.cost||0;
    // Empty before buffered; where both are empty, give the longest-waiting
    // lane first access. Never buy buffer work ahead of an empty sibling.
    const waiting=state.laneWaitingSince||={};
    lanes=this.lanes.lanes(owned);
    for(const lane of lanes){if(lane.depth)delete waiting[lane.type];else waiting[lane.type]??=g.elapsed;}
    lanes.sort((a,b)=>a.depth-b.depth||(waiting[a.type]??g.elapsed)-(waiting[b.type]??g.elapsed)||Number(b.type==='factory')-Number(a.type==='factory'));
    for(const lane of lanes){
      if(lane.depth>=depth)continue;
      if(lane.depth&&this.lanes.lanes(owned).some(l=>l.type!==lane.type&&!l.depth))continue;
      const available=g.credits[t]-floor;
      const sibling=this.lanes.lanes(owned).find(l=>l.type!==lane.type&&!l.depth);
      const minimum=Math.min(...legal(lane).map(type=>this.UNITS[type].cost));
      const siblingCost=sibling?Math.min(...legal(sibling).map(type=>this.UNITS[type].cost)):0;
      const allowance=available>=minimum+siblingCost?available-siblingCost:available;
      const types=legal(lane).filter(type=>this.UNITS[type].cost<=allowance);
      if(!types.length)continue;
      const preferred=choose(lane.building);
      const type=types.includes(preferred)?preferred:types[0];
      train(lane.building,type);
    }
    // A concrete, still-unpaid investment explains only the credits actually
    // held for it. No arbitrary safety float can suppress a legal refill.
    state.queueFunding=hold;
  }
}

export { ContinuousProductionPlanner };
