import { AIPolicy } from "./AIPolicy.js";
import { StrategicCommand } from "./StrategicCommand.js";
/** Revision 48: shared command engine, enhanced paid planning independent of input cadence.
 * Nothing here changes weapon stats, income, production time or fog. */
class HighCommandDoctrine {
  static enabled(g,p){return AIPolicy.intelligence(g,p,48);}
  static revised(g,p){return this.operational(g,p)&&(p.tacticalRevision==null||p.tacticalRevision>=49);}
  static operational(g,p){return this.enabled(g,p)&&g.elapsed>=175;}
  /** Keep the initial economy intact, then buy technology before optional industry.
   * Armor and specialists get an explicit funding opportunity, not just leftovers. */
  static investments(g,t,{expansion,technology,armor,workers,criticalThreat}){
    const {expansion:chosenExpansion,technology:chosenTechnology,armor:chosenArmor}=StrategicCommand.investments({expansion,technology,armor,workers,criticalThreat});
    return {expansion:chosenExpansion,technology:chosenTechnology,armor:chosenArmor};
  }
  /** Estimate actual local contact, discount troops still marching to the fight.
   * No fogged data: visible threats supplied by caller. */
  static contact(active,visible,{dist,UNITS,BUILDINGS,combatEffectiveness,aiFightingPower}){
    const def=e=>e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];
    const enemies=visible.filter(e=>def(e)?.damage>0&&active.some(u=>dist(u,e)<Math.max(def(u).range,def(e).range)+(e.r||0)+(u.r||0)+100));
    if(!enemies.length)return {ratio:99,enemyCount:0,enemy:0,friendly:0};
    const local=active.filter(u=>enemies.some(e=>dist(u,e)<Math.max(def(u).range,def(e).range)+(e.r||0)+(u.r||0)+210));
    const power=(u,targets)=>aiFightingPower(u)*(targets.length?targets.reduce((sum,v)=>sum+combatEffectiveness(u.type,v.type,v.kind),0)/targets.length:1);
    // Building weapons use the same common damage table.
    const friendly=local.reduce((sum,u)=>sum+power(u,enemies),0);
    const enemy=enemies.reduce((sum,e)=>sum+power(e,local),0);
    return {friendly,enemy,enemyCount:enemies.length,ratio:enemy?friendly/enemy:99};
  }
  /** A large base with exposed industrial assets needs more than a fixed opening screen.
   * Only safe, sustainable later investment; emergency infantry takes priority. */
  static defense(g,t,owned,assessment,power,workers,fighters,BUILDINGS,limit=5){
    if(g.elapsed<200||workers<4||fighters<5||power.low||g.buildJobs[t])return null;
    const count=type=>owned.filter(b=>b.type===type&&b.hp>0).length;
    const assets=owned.filter(b=>['refinery','factory','barracks'].includes(b.type));
    const threats=assessment.imminent||[];
    if(threats.length>fighters)return null;
    const recent=assessment.recentHit||g.elapsed-(g.aiState[t].lastHomeThreat??-1000)<45;
    const wanted=Math.min(limit,5,Math.max(2,Math.ceil(assets.length/2)+(recent?1:0)));
    if(count('bunker')+count('turret')>=wanted)return null;
    const turret=owned.some(b=>b.type==='radar'&&b.progress>=1)&&power.supply-power.load>=BUILDINGS.turret.powerUse;
    if(turret&&count('turret')<Math.max(1,Math.floor(wanted/2)))return 'turret';
    return 'bunker';
  }
}

export { HighCommandDoctrine };
