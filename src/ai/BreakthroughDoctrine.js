/** Limited opportunistic assaults on actually visible infrastructure.
 * All orders use existing paid combatants and normal weapons. */
class BreakthroughDoctrine {
  constructor({dist,canSee,hostile,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent}){
    Object.assign(this,{dist,canSee,hostile,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent});
  }

  assign(g,t,active,visible,center,now,objectiveTeam=null,allowWorkers=true){
    const {dist,UNITS,BUILDINGS,combatEffectiveness}=this;
    const s=g.aiState[t];
    s.breakthroughIds=[];s.breakthroughTargets=Object.create(null);
    if(allowWorkers)s.economicRaidTargets=Object.create(null);
    if(active.length<4)return new Set();
    const witnessed=visible.filter(e=>e.hp>0&&dist(e,center)<680);
    const local=witnessed.filter(e=>objectiveTeam==null||e.team===objectiveTeam);
    // All *visible* nearby factions can threaten a raider in FFA, even though
    // the economic objective must belong to our committed opponent.
    const enemies=witnessed.filter(e=>e.kind==='unit'&&UNITS[e.type]?.damage>0);
    const defenders=witnessed.filter(e=>e.kind==='building'&&BUILDINGS[e.type]?.damage>0);
    const strength=e=>{
      const d=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];
      return d.damage/Math.max(.25,d.cooldown)*Math.sqrt(Math.max(.1,e.hp/(e.maxHp||d.hp)));
    };
    const friendly=active.reduce((total,u)=>total+strength(u),0);
    const hostilePower=[...enemies,...defenders].reduce((total,e)=>total+strength(e),0);
    // Don't run past a still-dangerous defender line. A breakthrough needs a
    // visible local advantage, not perfect information about the whole map.
    if(hostilePower>friendly*.52)return new Set();
    const priorities={factory:10,refinery:9,barracks:8,hq:8,generator:7,tech:6,advanced:5,radar:4,bunker:3,turret:2};
    const buildings=local.filter(e=>e.kind==='building').sort((a,b)=>
      ((priorities[b.type]||1)*100-dist(b,center)*.19)-
      ((priorities[a.type]||1)*100-dist(a,center)*.19));
    // Harvesters are legal economic targets only when actually visible and
    // not covered by a currently observed defensive weapon. Unlike structures,
    // they must never be sought using old coordinates as a live attack target.
    const workers=local.filter(e=>allowWorkers&&e.kind==='unit'&&e.type==='harvester').sort((a,b)=>
      dist(a,center)-dist(b,center));
    if(!buildings.length&&!workers.length)return new Set();
    const quota=Math.min(4,Math.max(1,Math.floor(active.length*.25)));
    const assigned=new Map();
    const picked=[];
    let workerRaidCount=0;
    for(const u of [...active].sort((a,b)=>a.id-b.id)){
      if(picked.length>=quota)break;
      // Do not send a soldier through a nearby anti-infantry defender solely
      // to attack an economic target.
      const worker=workers.find(v=>dist(u,v)<520&&
        (assigned.get(v.id)||0)<v.hp*.8&&
        !enemies.some(e=>dist(e,v)<Math.min(245,(UNITS[e.type]?.range||0)+e.r+50))&&
        !defenders.some(e=>dist(e,v)<Math.min(280,(BUILDINGS[e.type]?.range||0)+e.r+50)));
      const target=worker||buildings.find(b=>dist(u,b)<560&&
        !enemies.some(v=>dist(v,u)<Math.min(240,(UNITS[v.type]?.range||0)+v.r+30))&&
        !defenders.some(v=>dist(v,u)<Math.min(250,(BUILDINGS[v.type]?.range||0)+v.r))&&
        (assigned.get(b.id)||0)<Math.max(b.hp*.7,UNITS[u.type].damage*2));
      if(!target)continue;
      assigned.set(target.id,(assigned.get(target.id)||0)+
        UNITS[u.type].damage*combatEffectiveness(u.type,target.type,'building')*3);
      if(u.order?.type!=='attack'||u.order.targetId!==target.id){
        u.order={type:'attack',targetId:target.id};u.nav=null;
      }
      picked.push(u.id);
      if(target.type==='harvester'){
        workerRaidCount++;
        s.economicRaidTargets[u.id]=target.id;
      }else s.breakthroughTargets[u.id]=target.id;
    }
    if(!picked.length)return new Set();
    s.breakthroughIds=picked;s.breakthroughUntil=now+4;
    if(allowWorkers)s.economicRaidUntil=now+4;
    if(workerRaidCount&&now-(s.lastEconomicRaidEvent??-1000)>16){
      s.lastEconomicRaidEvent=now;
      s.economicRaids=(s.economicRaids||0)+1;
      this.trackMatchEvent(g,'economicRaid',t,{units:workerRaidCount,
        targetTeam:objectiveTeam});
    }
    if(now-(s.lastBreakthroughEvent??-1000)>15){
      s.lastBreakthroughEvent=now;s.breakthroughSorties=(s.breakthroughSorties||0)+1;
      this.trackMatchEvent(g,'breakthrough',t,{units:picked.length,targetTeam:(buildings[0]||workers[0]).team});
    }
    return new Set(picked);
  }
}

export { BreakthroughDoctrine };
