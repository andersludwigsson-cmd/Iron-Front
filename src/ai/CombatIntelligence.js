import { AIPolicy } from "./AIPolicy.js";
/** Revision 52: deterministic, observation-only local fire allocation.
 * This is a command heuristic, not a simulator or weapon modification.
 * Caller supplies legitimately visible contacts and actual role rosters. */
class CombatIntelligence {
  static enabled(g,p){return AIPolicy.intelligence(g,p,52)&&g.elapsed>=175;}
  // Revision 57: preserve order ownership at a phase boundary and rejoin
  // the existing operation after target loss. Older explicit policies stay frozen.
  static stableOrders(g,p){return this.enabled(g,p)&&(p.tacticalRevision==null||[57,58,59,60,61,68,6101].includes(p.tacticalRevision));}
  static preserveAtTransition(u,visible,now,UNITS,dist){
    if(u.microUntil>now)return true;
    if(u.order?.type!=='attack')return false;
    const target=visible.find(e=>e.id===u.order.targetId&&e.hp>0&&(e.progress??1)>=.25);
    return !!target&&dist(u,target)<=UNITS[u.type].range+(target.r||0)-8;
  }
  static resumeOperation(troops,visible,point,now,{dist,aiSetOrder,aiPointOnLand},radius=240){
    if(!point)return;
    const live=new Set(visible.filter(e=>e.hp>0&&(e.progress??1)>=.25).map(e=>e.id));
    for(const u of troops){
      if(u.hp<=0||u.microUntil>now||dist(u,point)<=radius)continue;
      const o=u.order;
      if(o&&!(o.type==='attack'&&!live.has(o.targetId)&&!(o.reaction&&o.reactUntil>now))&&
        !(o.type==='move'&&u.microUntil!=null&&u.microUntil<=now))continue;
      aiSetOrder(u,'attackmove',aiPointOnLand(point.x+((u.id%5)-2)*34,point.y+((u.id%3)-1)*38,u.r));
    }
  }
  // The opening already uses normal paid defense and assault roles. Improve
  // their fire assignment when contact exists, without unlocking late raids,
  // tech or tactical state transitions earlier.
  static earlyFire(g,p){return !g.legacyEconomy&&g.unitSeparationEnabled!==false&&p?.instantCommands&&g.elapsed>=60&&g.elapsed<175&&p.tacticalRevision===5302;}
  static hasShot(troops,contacts,UNITS,dist){return troops.some(u=>u.hp>0&&(u.cd||0)<=.12&&UNITS[u.type]?.damage&&contacts.some(e=>e.hp>0&&dist(u,e)<=UNITS[u.type].range+(e.r||0)-8));}
  static weapon(e,UNITS,BUILDINGS){return (e.kind==='building'?BUILDINGS:UNITS)[e.type];}
  /** Role transfers are not casualties. Remove only living, reassigned IDs
   * from the original wave denominator, never dead/missing members. */
  static reconcileWave(s,before,army){
    const after=new Set(s.attackIds||[]),live=new Set(army.filter(u=>u.hp>0).map(u=>u.id));
    const transfers=before.filter(id=>live.has(id)&&!after.has(id)).length;
    if(transfers)s.waveSize=Math.max(after.size,(s.waveSize||before.length)-transfers);
    return transfers;
  }
  /** Greedy no-overkill assignment with actual engine firing boundary.
   * Ready shooters reserve one shot only; distant or reloading units do not
   * claim fictitious lethal damage. In-range threats take precedence over
   * distant targets even when those targets have high nominal value. */
  static allocate(troops,contacts,{dist,UNITS,BUILDINGS,combatEffectiveness,now,objectiveTeam,defense=false,threatScore=null}){
    const targets=contacts.filter(e=>e.hp>0&&(e.progress??1)>=.25&&
      (e.kind==='building'||UNITS[e.type]?.damage>0||!defense&&e.type==='harvester'&&e.team===objectiveTeam));
    const candidates=[];
    for(const u of troops){
      const own=UNITS[u.type];if(u.hp<=0||!own?.damage||u.microUntil>now)continue;
      const options=[];
      for(const e of targets){
        const d=dist(u,e),gap=Math.max(0,d-(own.range+(e.r||0)-8));
        const gun=this.weapon(e,UNITS,BUILDINGS),danger=gun?.damage>0;
        if(e.type==='harvester'&&gap>0)continue;
        if(gap>Math.min(defense?550:420,own.speed*4))continue;
        const hit=own.damage*combatEffectiveness(u.type,e.type,e.kind);
        const dps=danger?gun.damage/Math.max(.25,gun.cooldown):0;
        options.push({e,gap,hit,dps,danger,d});
      }
      if(options.length)candidates.push({u,own,options,inRange:options.filter(x=>x.gap===0).length});
    }
    candidates.sort((a,b)=>((a.u.cd||0)-(b.u.cd||0))||a.inRange-b.inRange||a.u.id-b.u.id);
    const reserved=new Map(),assignments=new Map();
    const priorities={factory:10,barracks:9,refinery:10,tech:8,advanced:7,generator:7,radar:5,hq:5,bunker:9,turret:10};
    for(const {u,own,options,inRange} of candidates){
      let best=null,bestScore=-Infinity;
      // Do not move away from a real shot to chase a more valuable target.
      // If the only available shot is a worker or a building, take it unless
      // a genuinely dangerous armed contact is very nearly reachable.
      const ready=(u.cd||0)<=.12;
      const armedInRange=options.some(o=>o.gap===0&&o.danger);
      for(const o of options){
        const {e,gap,hit,dps,danger,d}=o;
        if(inRange&&gap>0&&(ready||armedInRange||gap>own.speed*.25))continue;
        const assigned=reserved.get(e.id)||0,remaining=Math.max(1,e.hp-assigned);
        const timeToKill=Math.max(1,Math.ceil(remaining/Math.max(1,hit)))*own.cooldown;
        let score=(danger?100: e.type==='harvester'?45:55+(priorities[e.type]||3)*3)+
          Math.min(115,dps/Math.max(.35,timeToKill)*4)+Math.min(75,hit/own.cooldown*1.6)-
          gap*.42-d*.018;
        if(danger&&hit>=remaining)score+=55;
        if(assigned>0&&assigned<e.hp)score+=28;
        if(assigned>=e.hp)score-=240;
        if(u.order?.type==='attack'&&u.order.targetId===e.id)score+=12;
        if(defense&&threatScore)score+=Math.max(-25,Math.min(60,threatScore(e)*.35));
        if(score>bestScore||(score===bestScore&&e.id<best?.e.id)){best=o;bestScore=score;}
      }
      if(!best)continue;
      assignments.set(u.id,best.e.id);
      if(ready&&best.gap===0)reserved.set(best.e.id,(reserved.get(best.e.id)||0)+best.hit);
    }
    return {assignments,reserved};
  }
  static perimeterNeed(owned,assessment,power,workers,fighters,BUILDINGS,dist,limit=7){
    if(workers<4||fighters<5||power.low||assessment.imminent.length>fighters)return null;
    const assets=owned.filter(b=>b.hp>0&&b.progress>=1&&['hq','refinery','factory','barracks'].includes(b.type));
    const defenses=owned.filter(b=>b.hp>0&&['bunker','turret'].includes(b.type));
    // Scale with actual infrastructure; no automatic purchase when the
    // defended perimeter already covers the economic and military assets.
    if(defenses.length>=Math.min(limit,7,Math.max(3,Math.ceil(assets.length*.70))))return null;
    const threat=assessment.imminent[0]||assessment.threats?.[0];
    if(!threat)return null;
    const exposed=assets.filter(b=>dist(b,threat)<700&&!defenses.some(d=>d.progress>=1&&dist(b,d)<(BUILDINGS[d.type].range||0)+b.r));
    if(!exposed.length)return null;
    const turret=owned.some(b=>b.type==='radar'&&b.hp>0&&b.progress>=1)&&power.supply-power.load>=BUILDINGS.turret.powerUse;
    return turret?'turret':'bunker';
  }
  /** A short cooldown-only step must finish before the next ready shot.
   * Only move away from a shorter-ranged threat if the unit can actually
   * preserve weapon reach and the ordinary terrain/collision checks pass. */
  static kite(u,foe,own,enemy,{dist,pointOnLand,drySegment,occupied}){
    if((u.cd||0)<.42||own.range<=enemy.range+40||own.speed<enemy.speed*.85)return null;
    const d=dist(u,foe),limit=own.range+(foe.r||0)-15;
    if(d>enemy.range+(u.r||0)+65||d>limit-18)return null;
    const length=Math.min(75,own.speed*Math.max(0,u.cd-.25)*.70,limit-d);
    if(length<22)return null;
    const point=pointOnLand(u.x+(u.x-foe.x)/Math.max(1,d)*length,u.y+(u.y-foe.y)/Math.max(1,d)*length,u.r);
    if(dist(point,u)>length+4||dist(point,foe)>limit||dist(point,foe)<d+15||!drySegment(u,point)||occupied(point))return null;
    return point;
  }
}

export { CombatIntelligence };
