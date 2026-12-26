import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Fund one legal technology investment at a time, after the paid opening.
 * Advice only. Own roster, power and ordinary observed intel; no hidden contacts,
 * credit grants, alternate prerequisites or special production lanes.
 */
class TechnologyPlanner {
  constructor({BUILDINGS,UNITS,dist}){Object.assign(this,{BUILDINGS,UNITS,dist});}
  evaluate(g,t,owned,policy,assessment,intel,power,forecast=null){
    if(g.legacyEconomy||g.unitSeparationEnabled===false||!assessment||
       g.elapsed<(policy.technologyAfter||220))return null;
    const active=type=>owned.some(b=>b.type===type&&b.hp>0&&b.progress>=1);
    const exists=type=>owned.some(b=>b.type===type&&b.hp>0);
    const home=owned.find(b=>b.type==='hq'&&b.hp>0&&b.progress>=1);
    if(!home||!active('refinery')||!active('factory')||!active('barracks')||!active('generator'))return null;
    const own=g.entities.filter(e=>e.team===t&&e.kind==='unit'&&e.hp>0);
    if(own.filter(e=>e.type==='harvester').length<2)return null;
    const fighters=own.filter(e=>this.UNITS[e.type]?.damage>0);
    const local=fighters.filter(e=>this.dist(e,home)<800).length;
    const high=HighCommandDoctrine.operational(g,policy)&&own.filter(e=>e.type==='harvester').length>=(forecast?.ready?4:6);
    const min=high?3:Math.max(3,policy.localGuard||3);
    const incoming=(assessment.imminent||assessment.threats).filter(e=>e.kind==='unit'&&this.UNITS[e.type]?.damage>0).length;
    if(fighters.length<min+2||incoming>local||((incoming>0||assessment.recentHit)&&local<min+2))return null;
    // Maintain actual armor before the luxury tier; queued paid armor counts.
    const jobs=owned.flatMap(b=>b.queue||[]);
    const count=type=>fighters.filter(e=>e.type===type).length+jobs.filter(e=>e.type===type).length;
    if(count('tank')<1)return null;
    const planBuilding=type=>({kind:'building',type,cost:this.BUILDINGS[type].cost});
    const planUnit=(type,producer)=>({kind:'unit',type,producer,cost:this.UNITS[type].cost});
    if(g.buildJobs[t]||power.low)return null;
    const spare=power.supply-power.load;
    const withPower=type=>spare<(this.BUILDINGS[type].powerUse||0)?planBuilding('generator'):planBuilding(type);
    if(!exists('radar'))return withPower('radar');
    if(!active('radar'))return null;
    if(!exists('tech'))return withPower('tech');
    if(!active('tech'))return null;
    if(!exists('advanced')&&spare<65&&(!high||forecast?.ready&&forecast.gross>=forecast.demand&&g.credits[t]+forecast.rate*15>=this.BUILDINGS.advanced.cost))return planBuilding('advanced');
    // Preserve basic tank production and only fund bounded specialist quotas.
    // Siege is chosen for observed defenses; Shock for observed infantry/armor.
    const lane=type=>owned.filter(b=>b.type===type&&b.progress>=1).flatMap(b=>b.queue||[]).length;
    const siegeTarget=Math.min(high?3:2,Math.max(1,Math.floor(fighters.length/(high?8:12))));
    if(((intel.fortifications||0)>=1.2||high&&(intel.production||0)>=2)&&fighters.length>=min+4&&lane('factory')<2&&count('siege')<siegeTarget)
      return planUnit('siege','factory');
    const shockTarget=Math.min(3,Math.max(1,Math.floor(fighters.length/8)));
    if(((intel.armor||0)>=1||(intel.infantry||0)>=4)&&lane('barracks')<2&&count('shock')<shockTarget)
      return planUnit('shock','barracks');
    return null;
  }
}

export { TechnologyPlanner };
