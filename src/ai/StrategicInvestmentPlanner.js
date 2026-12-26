import { AIPolicy } from "./AIPolicy.js";
/** Observed own income and a single bounded, paid investment lifecycle.
 * Advisory only: never credits predicted Ore or changes the engine's rates.
 * All priorities use own state, permitted Ore eligibility and observed threats.
 */
class StrategicInvestmentPlanner {
  static enabled(g,p){return AIPolicy.intelligence(g,p,51);}
  static sample(state,now,ore){
    const samples=state.incomeSamples||=[];
    if(!samples.length||now-samples[samples.length-1].at>=2){
      samples.push({at:now,ore});
      while(samples.length>1&&now-samples[1].at>=42)samples.shift();
      const a=samples[0],b=samples.find(s=>now-s.at<=18)||a;
      const span=now-a.at;
      const gross=span>0?Math.max(0,(ore-a.ore)/span):0;
      const recent=now>b.at?Math.max(0,(ore-b.ore)/(now-b.at)):gross;
      // Ore arrives in loads, not a constant stream. Discount the forecast
      // when recent deliveries fall, rather than treating cumulative wealth as income.
      state.incomeForecast={ready:span>=18,gross,rate:.8*Math.min(gross,recent),recent,span};
    }
    return state.incomeForecast;
  }
  static demand(owned,UNITS){
    const count=type=>owned.filter(b=>b.type===type&&b.hp>0&&b.progress>=1).length;
    const multiplier=n=>n?2-Math.pow(.5,n-1):0;
    // Representative mixed roster cost per production-second. This is a
    // planning target, not a modification of the shared FIFO throughput.
    return multiplier(count('barracks'))*(.55*UNITS.ranger.cost+.45*UNITS.rocket.cost)/(.55*UNITS.ranger.build+.45*UNITS.rocket.build)+
      multiplier(count('factory'))*(.25*UNITS.scout.cost+.75*UNITS.tank.cost)/(.25*UNITS.scout.build+.75*UNITS.tank.build);
  }
  static key(source,plan){return source+':'+(plan.kind||'unit')+':'+plan.type;}
  static bump(state,table,key){const s=state.investmentStats||={paid:{},cancelled:{},selected:{}};s[table][key]=(s[table][key]||0)+1;}
  static retryAbandoned(policy){return policy?.tacticalRevision===5401||policy?.tacticalRevision===5402?true:(policy?.sharedIntelligence===true||policy?.instantCommands===true)&&policy.tacticalRevision==null?true:false;}
  // The actual placement scheduler already excludes failed sites for 25s.
  // Do not repeatedly promise an optional purchase it cannot execute.
  static feasiblePlacement(state,now,plan){
    return plan?.kind==='building'&&now<(state.blockedBuilds?.[plan.type]||0)?null:plan;
  }
  static cancel(state,now,reason,retryAbandoned=false){
    if(!state.investment)return;
    this.bump(state,'cancelled',state.investment.key+':'+reason);
    if(reason==='deadline'||reason==='unaffordable'){
      (state.investmentRetry||={})[state.investment.key]=now+12;
      state.investmentRestUntil=now+4;
    }
    if((retryAbandoned===true||retryAbandoned==='building'&&state.investment.kind==='building')&&['superseded','ineligible'].includes(reason)){
      (state.abandonedInvestmentUntil||={})[state.investment.key]=now+6;
    }
    state.investment=null;
  }
  static paid(state,now,kind,type){
    const p=state.investment;
    if(!p||p.kind!==kind||p.type!==type)return false;
    this.bump(state,'paid',p.key);state.lastInvestmentPaid={key:p.key,at:now,cost:p.cost,seconds:now-p.started};
    state.investment=null;return true;
  }
  static choose(state,now,{expansion,technology,armor,workers,criticalThreat,credits,forecast,demand,retryAbandoned=false}){
    const pick=(source,plan,reason)=>({expansion:source==='economy'?plan:null,technology:source==='technology'?plan:null,armor:source==='armor'?plan:null,source,reason});
    if(criticalThreat){this.cancel(state,now,'home-emergency');return pick(null,null,'forecast-home-emergency');}
    const plans=[],offered=new Set();
    const add=(source,p,score,limit)=>{
      if(!p)return;
      const plan={...p,kind:p.kind||'unit'};
      const key=this.key(source,plan),eta=Math.max(0,plan.cost-credits)/Math.max(.001,forecast.rate);
      offered.add(key);
      if(retryAbandoned&&now<(state.abandonedInvestmentUntil?.[key]||0))return;
      if(credits>=plan.cost||eta<=limit-3&&now>=(state.investmentRetry?.[key]||0)&&now>=(state.investmentRestUntil||0))plans.push({key,source,plan,score,eta,limit});
    };
    const workforce=expansion&&['harvester','refinery'].includes(expansion.type);
    add('economy',expansion,workforce&&workers<4?110:workforce&&workers<6&&forecast.gross<demand*1.1?96:workforce&&forecast.gross<demand*.85?86:expansion?.type==='generator'?80:workforce?62:42,workforce?18:22);
    // If the known accessible economy is empty, do not invest scarce cash
    // in long-term technology. Paid combat orders are still allowed.
    if(technology?.kind!=='building'||forecast.remainingOre!==0)
      add('technology',technology,technology?.kind==='building'?(workers>=6?90:workers>=4&&forecast.gross>=demand*.85?88:65):70,technology?.kind==='building'?30:22);
    add('armor',armor,armor?.committed===0?105:82,18);
    plans.sort((a,b)=>b.score-a.score||a.eta-b.eta||a.key.localeCompare(b.key));
    let selected=plans[0];
    const current=state.investment;
    if(current){
      const same=plans.find(p=>p.key===current.key);
      // A paid job disappears from proposals; a changed prerequisite or danger
      // cancels the unpaid promise, rather than allowing a stale reservation.
      if(now>=current.deadline&&credits<current.cost){this.cancel(state,now,'deadline');selected=plans.find(p=>p.key!==current.key&&credits>=p.plan.cost);}
      else if(!same){this.cancel(state,now,offered.has(current.key)?'unaffordable':'ineligible',retryAbandoned);if(now<(state.investmentRestUntil||0))selected=plans.find(p=>credits>=p.plan.cost);}
      else if(selected&&selected.score>=100&&selected.score>same.score+15){this.cancel(state,now,'critical-priority');}
      else selected=same;
    }
    if(!selected)return pick(null,null,'forecast-no-feasible-investment');
    if(!state.investment||state.investment.key!==selected.key){
      state.investment={key:selected.key,source:selected.source,kind:selected.plan.kind,type:selected.plan.type,cost:selected.plan.cost,started:now,deadline:now+Math.min(selected.limit,Math.max(6,selected.eta+5))};
      this.bump(state,'selected',selected.key);
    }
    const commitment=state.investment;
    return pick(selected.source,selected.plan,'forecast-'+selected.source+(now>commitment.started?' - committed':' - selected'));
  }
  static funding(state,goal,forecast){
    const p=state.investment;
    return p&&goal&&p.kind===goal.kind&&p.type===goal.type?{...goal,commitment:p.key,started:p.started,deadline:p.deadline,forecastRate:forecast.rate}:goal;
  }
}

export { StrategicInvestmentPlanner };
