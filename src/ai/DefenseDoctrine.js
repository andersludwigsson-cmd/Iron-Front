import { CombatIntelligence } from "./CombatIntelligence.js";
/** Observable, symmetric CPU home defense. Does not change weapon statistics,
 * grant fog-of-war information or teleport units. Live matches only. */
class DefenseDoctrine {
  constructor({dist,hostile,canSee,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent}) {
    Object.assign(this,{dist,hostile,canSee,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent});
  }

  assess(game,team,owned,policy) {
    const {dist,hostile,canSee,UNITS,BUILDINGS}=this,now=game.elapsed;
    const critical=owned.filter(b=>b.hp>0&&b.progress>=1&&
      ['hq','refinery','factory','barracks'].includes(b.type));
    const protectedBuildings=critical.length?critical:owned.filter(b=>b.hp>0);
    const recentHit=owned.some(b=>b.lastHit&&now-b.lastHit.at<12);
    const radius=policy.defenseRadius||750;
    // Never use current locations of unseen enemies, including an identified
    // shooter that has since left sight. Confirmed damage still raises alarm.
    const threats=game.entities.filter(e=>e.hp>0&&hostile(game,team,e.team)&&
      ((e.kind==='unit'&&UNITS[e.type]?.damage>0)||
       (e.kind==='building'&&BUILDINGS[e.type]?.damage>0))&&canSee(game,team,e)&&
      owned.some(b=>dist(e,b)<radius+(b.r||0)));
    const proximity=e=>Math.min(...protectedBuildings.map(b=>dist(e,b)-(b.r||0)));
    const score=e=>{
      const info=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];
      const armor=['tank','siege'].includes(e.type);
      const d=proximity(e);
      const danger=(info?.damage||0)/Math.max(.3,info?.cooldown||1);
      return danger*.9+(armor?65:0)+(d<320?110:d<500?48:0)-d*.11;
    };
    threats.sort((a,b)=>score(b)-score(a)||a.id-b.id);
    // Count only actual, currently visible fighters. A rush alarm does not
    // expose an unseen unit or guess the enemy's full army from its spawn.
    const infantry=threats.filter(e=>e.kind==='unit'&&
      ['ranger','rocket','shock'].includes(e.type));
    const rush=infantry.length>=6?{
      count:infantry.length,
      center:{x:infantry.reduce((n,e)=>n+e.x,0)/infantry.length,
              y:infantry.reduce((n,e)=>n+e.y,0)/infantry.length}
    }:{count:0,center:null};
    const dangerRadius=Math.min(620,Math.max(450,radius*.62));
    const imminent=threats.filter(e=>protectedBuildings.some(b=>dist(e,b)<dangerRadius+(b.r||0)));
    return {threats,imminent,incoming:imminent[0]||null,recentHit,
      armor:threats.filter(e=>['tank','siege'].includes(e.type)),rush,score};
  }

  assign(game,team,troops,threats,score,policy) {
    if(!threats.length)return 0;
    const {dist,UNITS,combatEffectiveness}=this,s=game.aiState[team];
    if(CombatIntelligence.enabled(game,policy)||CombatIntelligence.earlyFire(game,policy)&&CombatIntelligence.hasShot(troops,threats,UNITS,dist)){
      const {assignments}=CombatIntelligence.allocate(troops,threats,{dist,UNITS,BUILDINGS:this.BUILDINGS,combatEffectiveness,now:game.elapsed,defense:true,threatScore:score});
      let orders=0;for(const u of troops){const targetId=assignments.get(u.id);if(targetId!=null&&(u.order?.type!=='attack'||u.order.targetId!==targetId)){u.order={type:'attack',targetId};u.nav=null;orders++;}}
      s.defenseAssignments=Object.fromEntries(assignments);s.defenseUntil=game.elapsed+Math.max(4,s.defenseHoldSeconds||4);s.defenseOrders=(s.defenseOrders||0)+orders;return orders;
    }
    const previous=s.defenseAssignments||Object.create(null);
    const assigned=new Map();
    const assignedIds=Object.create(null);
    let orders=0;
    // Concentrate enough *expected* fire to eliminate one visible attacker,
    // then shift to the next. Previous v2.4.28 targeting penalized damaged
    // targets before they died and could keep switching between live rifles.
    // This is planning only: projected damage never changes HP or stats.
    for(const u of [...troops].sort((a,b)=>a.id-b.id)){
      const own=UNITS[u.type];if(!own?.damage||u.hp<=0)continue;
      let chosen=null,best=-Infinity;
      for(const enemy of threats){
        if(enemy.hp<=0)continue;
        const distance=dist(u,enemy),effect=combatEffectiveness(u.type,enemy.type,enemy.kind);
        const already=assigned.get(enemy.id)||0;
        const armor=['tank','siege'].includes(enemy.type);
        const rangeGap=Math.max(0,distance-own.range-(enemy.r||0));
        const remaining=Math.max(1,enemy.hp);
        // A single assignment represents a brief engagement window, not
        // guaranteed damage; cooldown and existing HP determine when to split.
        const coverage=already/remaining;
        const scoreNow=score(enemy)*.38+effect*35+(armor&&u.type==='rocket'?75:0)+
          (rangeGap===0?72:0)-distance*.10-rangeGap*.23+
          (already>0&&coverage<1?28:0)+
          (previous[u.id]===enemy.id?22:0)+
          Math.max(0,1-enemy.hp/Math.max(1,enemy.maxHp||UNITS[enemy.type]?.hp||enemy.hp))*28-
          (coverage>=1?125+(coverage-1)*75:coverage*22);
        if(scoreNow>best){best=scoreNow;chosen=enemy;}
      }
      if(!chosen)continue;
      const estimatedShots=Math.max(1,Math.ceil(1.5/Math.max(.3,own.cooldown||1)));
      assigned.set(chosen.id,(assigned.get(chosen.id)||0)+
        own.damage*combatEffectiveness(u.type,chosen.type,chosen.kind)*estimatedShots);
      assignedIds[u.id]=chosen.id;
      if(u.order?.type!=='attack'||u.order.targetId!==chosen.id){
        u.order={type:'attack',targetId:chosen.id};u.nav=null;
        orders++;
      }
    }
    s.defenseAssignments=assignedIds;
    s.defenseUntil=game.elapsed+Math.max(4,(s.defenseHoldSeconds||4));
    // Count genuinely issued attack orders, not repeated assessment ticks.
    if(orders)s.defenseOrders=(s.defenseOrders||0)+orders;
    return orders;
  }

  alert(game,team,assessment){
    const s=game.aiState[team],now=game.elapsed;
    if(!assessment.imminent.length&&!assessment.recentHit)return;
    if(now<(s.nextDefenseAlert||0))return;
    s.nextDefenseAlert=now+12;
    s.defenseAlerts=(s.defenseAlerts||0)+1;
    if(assessment.armor.length)s.armorAlerts=(s.armorAlerts||0)+1;
    this.trackMatchEvent(game,'defenseAlert',team,{threats:assessment.imminent.length,
      armored:assessment.armor.length});
  }
}

export { DefenseDoctrine };
