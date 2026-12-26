import { StrategicInvestmentPlanner } from "./StrategicInvestmentPlanner.js";
import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Memory-based enemy estimation. Reads only observed contacts and temporary shot reveals. */
class OpponentModel {
  constructor(context) { this.c=context; }

  observe(g,t,policy){
    const {hostile,canSee}=this.c;
  const state=g.aiState[t],now=g.elapsed;
  if(!state.intel)state.intel={contacts:Object.create(null),lastUpdate:-1,summary:null};
  const intel=state.intel;
  if(intel.lastUpdate===now&&intel.summary)return intel.summary;
  const strategic=StrategicInvestmentPlanner.enabled(g,policy);
  const reveals=strategic?new Set(g.entities.filter(friend=>friend.team===t&&friend.hp>0&&friend.lastHit&&now-friend.lastHit.at<8).map(friend=>friend.lastHit.attackerId)):null;
  for(const e of g.entities){
    if(e.hp<=0||!hostile(g,t,e.team))continue;
    // A weapon discharging into our forces reveals its source briefly.
    // That observation fades and is not unlimited fog-of-war vision.
    const shotContact=reveals?reveals.has(e.id):g.entities.some(friend=>friend.team===t&&friend.hp>0&&
      friend.lastHit?.attackerId===e.id&&now-friend.lastHit.at<8);
    if(!canSee(g,t,e)&&!shotContact)continue;
    intel.contacts[e.id]={id:e.id,type:e.type,kind:e.kind,team:e.team,x:e.x,y:e.y,lastSeen:now};
  }
  const horizon=policy.memorySeconds||90;
  const blank=()=>({infantry:0,armor:0,light:0,fortifications:0,production:0,factory:0,barracks:0,tech:0,known:0,
    siege:0,shock:0,rockets:0,modern:g.unitSeparationEnabled!==false});
  const total=blank(),byTeam={};
  const add=(summary,c,confidence)=>{
    if(c.kind==='unit'){
      if(['ranger','rocket','shock'].includes(c.type))summary.infantry+=confidence;
      else if(['tank','siege'].includes(c.type))summary.armor+=confidence;
      else if(c.type==='scout')summary.light+=confidence;
      if(c.type==='siege')summary.siege+=confidence;
      if(c.type==='shock')summary.shock+=confidence;
      if(c.type==='rocket')summary.rockets+=confidence;
    } else {
      if(['turret','bunker'].includes(c.type))summary.fortifications+=confidence;
      if(['factory','barracks','tech'].includes(c.type)){summary.production+=confidence;summary[c.type]+=confidence;}
    }
    summary.known+=confidence;
  };
  for(const [id,c] of Object.entries(intel.contacts)){
    const age=Math.max(0,now-c.lastSeen);
    if(age>horizon||(strategic&&g.eliminatedTeams?.[c.team])){delete intel.contacts[id];continue;}
    const confidence=Math.max(0,1-age/horizon);
    add(total,c,confidence);
    if(strategic)add(byTeam[c.team]||=(blank()),c,confidence);
  }
  if(strategic)intel.byTeam=byTeam;
  intel.lastUpdate=now;intel.summary=total;
  return total;
}

  // Experimental 5403: retire only *confirmed* casualties. An unseen
  // disappearance of a mobile contact is not evidence that it died.
  static confirmedMemory(policy){return policy?.tacticalRevision===5403;}
  static confirmDestroyed(state,id){
    const intel=state.intel;
    if(!intel?.contacts?.[id])return false;
    delete intel.contacts[id];intel.lastUpdate=-1;
    state.confirmedIntelLosses=(state.confirmedIntelLosses||0)+1;
    return true;
  }

  static focused(intel,target,underThreat=false){
    const total=intel.summary,focus=intel.byTeam?.[target];
    if(underThreat||!focus||focus.known<1||!total)return total;
    const mix={...total};
    // Keep an observed secondary-front contribution; never pretend the other
    // rivals have disappeared. Unknown target falls back to aggregate memory.
    for(const k of Object.keys(total))if(typeof total[k]==='number')mix[k]=focus[k]+.30*(total[k]-focus[k]);
    return mix;
  }

  desiredMix(intel,policy,hasTech){
  // Production buildings are early warnings, not knowledge of hidden troops.
  const modern=intel.modern===true;
  const forecastArmor=intel.armor+(intel.factory||0)*1.25+(intel.tech||0)*.6+
    (modern?(intel.siege||0)*1.15:0);
  const forecastInfantry=intel.infantry+(intel.barracks||0)*1.15+
    (modern?(intel.shock||0)*.45:0);
  const influence=Math.min(1,(forecastInfantry+forecastArmor+intel.light+intel.fortifications)/5)*(policy.adaptation||.7);
  const armyTotal=forecastInfantry+forecastArmor+intel.light;
  const armorShare=armyTotal>0?forecastArmor/armyTotal:0;
  const infantryShare=armyTotal>0?forecastInfantry/armyTotal:0;
  const lightShare=armyTotal>0?intel.light/armyTotal:0;
  const fortified=Math.min(1,intel.fortifications/3);
  const inf={ranger:.63,rocket:.37,shock:0};
  const vehicles={scout:.20,tank:.76,siege:.04};
  // Armor => rockets/shock; mass infantry => rifles/buggies;
  // entrenched bases => ranged siege. Changes are continuous, not switches.
  const aimRocket=modern?
    Math.min(.86,.25+.63*armorShare+.12*fortified+.10*Math.min(1,(intel.siege||0)/2)):
    Math.min(.79,.25+.59*armorShare+.12*fortified);
  const aimShock=hasTech?Math.min(.30,.07+.21*armorShare+.05*fortified):0;
  inf.rocket=inf.rocket*(1-influence)+aimRocket*influence;
  inf.shock=aimShock*influence;
  inf.ranger=Math.max(.10,1-inf.rocket-inf.shock);
  const aimScout=Math.min(.60,.13+.48*infantryShare+.14*lightShare+
    (modern?.20*Math.min(1,(intel.shock||0)/3):0));
  const aimSiege=hasTech?Math.min(.39,.08+.38*fortified):0;
  vehicles.scout=vehicles.scout*(1-influence)+aimScout*influence;
  vehicles.siege=hasTech?vehicles.siege*(1-influence)+aimSiege*influence:0;
  vehicles.tank=Math.max(.22,1-vehicles.scout-vehicles.siege);
  return {infantry:inf,vehicles};
}

  chooseProduction(g,t,building,intel,policy,owned){
    const {TRAINING,UNITS,hasActive,unlocked}=this.c;
  if(building.type!=='barracks'&&building.type!=='factory')return null;
  const tech=hasActive(g,t,'tech');
  const mix=this.desiredMix(intel,policy,tech);
  const high=HighCommandDoctrine.operational(g,policy);
  if(high){
    mix.vehicles.scout=Math.min(.30,mix.vehicles.scout);
    mix.vehicles.tank=1-mix.vehicles.scout-mix.vehicles.siege;
    mix.infantry.rocket=Math.max(.35,mix.infantry.rocket);
    mix.infantry.ranger=Math.max(.1,1-mix.infantry.rocket-mix.infantry.shock);
  }
  const desired=building.type==='barracks'?mix.infantry:mix.vehicles;
  const valid=TRAINING[building.type].filter(type=>
    Object.prototype.hasOwnProperty.call(desired,type) && UNITS[type] && unlocked(g,t,UNITS[type]) && g.credits[t]>=UNITS[type].cost);
  if(!valid.length)return null;
  const counts=Object.create(null);
  for(const type of Object.keys(desired))counts[type]=0;
  for(const u of g.entities){
    if(u.team===t&&u.kind==='unit'&&u.hp>0&&counts[u.type]!==undefined)counts[u.type]++;
  }
  for(const b of owned)for(const q of b.queue||[]){if(counts[q.type]!==undefined)counts[q.type]++;}
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  // Use next-unit quota; cost is intentionally not normalized away.
  // Deterministic tie break promotes stable build orders for testing/replays.
  valid.sort((a,b)=>{
    const score=type=>(total+1)*desired[type]-counts[type];
    return score(b)-score(a)||a.localeCompare(b);
  });
  return valid[0];
}

}

export { OpponentModel };
