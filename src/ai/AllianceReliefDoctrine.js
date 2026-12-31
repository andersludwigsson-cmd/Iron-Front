/** Shared allied-response doctrine for every CPU faction, regardless of team.
 * Responds only to damage reports, allied presence and legitimately visible
 * attackers. Neither rescue nor counterpressure receives units or resources.
 */
class AllianceReliefDoctrine {
  constructor({dist,isAlly,hostile,canSee,UNITS,aiPointOnLand,trackMatchEvent}) {
    Object.assign(this,{dist,isAlly,hostile,canSee,UNITS,aiPointOnLand,trackMatchEvent});
  }
  threat(game,team) {
    const {dist,isAlly,hostile,canSee,UNITS}=this,now=game.elapsed;
    const homes=game.entities.filter(e=>e.hp>0&&e.kind==='building'&&
      e.team!==team&&isAlly(game,team,e.team));
    let best=null;
    for(const home of homes) {
      const confirmed=!!(home.lastHit&&now-home.lastHit.at<16);
      const hitFriend=game.entities.some(e=>e.hp>0&&e.kind==='unit'&&
        e.team===home.team&&e.lastHit&&now-e.lastHit.at<10&&dist(e,home)<450);
      const spotted=game.entities.filter(e=>e.hp>0&&hostile(game,team,e.team)&&
        e.kind==='unit'&&UNITS[e.type]?.damage>0&&dist(e,home)<650&&canSee(game,team,e));
      if(!confirmed&&!hitFriend&&!spotted.length)continue;
      const nearest=spotted.sort((a,b)=>dist(a,home)-dist(b,home))[0];
      const lastHit=confirmed?home.lastHit:game.entities.find(e=>e.hp>0&&e.kind==='unit'&&
        e.team===home.team&&e.lastHit&&now-e.lastHit.at<10&&dist(e,home)<450)?.lastHit;
      // Attacker identity is disclosed by a confirmed hit, but its current
      // position is *not*. A counter-raid may use the public spawn coordinate.
      const attacker=lastHit&&game.entities.find(e=>e.id===lastHit.attackerId);
      const attackerTeam=nearest?.team??(attacker&&hostile(game,team,attacker.team)?attacker.team:null);
      const significance=(home.type==='hq'?100:home.type==='refinery'?85:45)+
        (confirmed?65:0)+(hitFriend?25:0)+Math.min(4,spotted.length)*9;
      if(!best||significance>best.significance) {
        const point=nearest||lastHit&&{x:lastHit.x,y:lastHit.y}||home;
        best={team:home.team,base:home,point,attackerTeam,significance,at:now,
          visibleAttackers:spotted.length};
      }
    }
    return best;
  }
  update(game,team,army,ownHome,ownUnderAttack,policy) {
    const s=game.aiState[team],now=game.elapsed,dist=this.dist;
    if(game.unitSeparationEnabled===false||game.mode!=='solo')return new Set();
    const release=ids=>{
      const detached=new Set(ids);
      for(const u of army)if(detached.has(u.id)&&!(u.order?.reaction&&u.order.reactUntil>now)){
        u.order=null;u.nav=null;
      }
    };
    if(ownUnderAttack) {
      release([...(s.reliefIds||[]),...(s.counterRaidIds||[])]);
      s.reliefMissions=[];
      // Home survival is always more important than another base. Clear both
      // remote duties so the ordinary tactical controller can recall units.
      s.reliefIds=[];s.counterRaidIds=[];s.reliefUntil=0;s.counterRaidUntil=0;
      return new Set();
    }
    const seen=this.threat(game,team),living=new Map(army.map(u=>[u.id,u]));
    let rescuers=(s.reliefIds||[]).map(id=>living.get(id)).filter(Boolean);
    let raiders=now<(s.counterRaidUntil||0)?(s.counterRaidIds||[]).map(id=>living.get(id)).filter(Boolean):[];
    if(!raiders.length){release(s.counterRaidIds||[]);s.counterRaidIds=[];}
    // Each detachment has its own deadline; another alarm or dispatch must
    // not keep the earlier group away from the main army forever.
    const expired=new Set((s.reliefMissions||[]).filter(m=>now>=(m.returnAt??m.expires)).flatMap(m=>m.unitIds));
    if(now>=(s.reliefUntil||0)&&!seen)for(const u of rescuers)expired.add(u.id);
    release(rescuers.filter(u=>expired.has(u.id)).map(u=>u.id));
    rescuers=rescuers.filter(u=>!expired.has(u.id));
    s.reliefIds=rescuers.map(u=>u.id);
    s.reliefMissions=(s.reliefMissions||[]).filter(m=>now<(m.returnAt??m.expires));
    // Each dispatch is a separate mission. Arrival is counted only once per
    // (mission, unit), and a group arrival requires a real majority reaching
    // that mission's goal. A later dispatch never resets the older accounting.
    s.reliefArrivalMarks ||= Object.create(null);
    for(const mission of s.reliefMissions||[]){
      if(now>mission.expires)continue;
      let arrived=0;
      for(const id of mission.unitIds){
        const u=living.get(id),key=`${mission.id}:${id}`;
        if(u&&dist(u,mission.goal)<=340&&!s.reliefArrivalMarks[key]){
          s.reliefArrivalMarks[key]=true;
          s.reliefArrivedUnits=(s.reliefArrivedUnits||0)+1;
          this.trackMatchEvent(game,'alliedReliefArrival',team,
            {targetTeam:mission.targetTeam,unitId:id,missionId:mission.id});
        }
        if(s.reliefArrivalMarks[key])arrived++;
      }
      if(!mission.arrived&&arrived>=Math.ceil(mission.unitIds.length*.6)){
        mission.arrived=true;
        s.reliefGroupsArrived=(s.reliefGroupsArrived||0)+1;
      }
    }
    s.reliefMissions=(s.reliefMissions||[]).filter(m=>now<=m.expires+1);
    if(seen&&army.length>=4&&now>=(s.nextReliefAllowed||0)){
      const already=new Set([...rescuers,...raiders].map(u=>u.id));
      const committed=new Set([...(s.attackIds||[]),...(s.regroupIds||[]),...(s.guardIds||[]),s.recon?.id]);
      const reserve=army.filter(u=>!already.has(u.id)&&!committed.has(u.id)&&!expired.has(u.id)&&
        !(u.order?.reaction&&u.order.reactUntil>now));
      // Cohesive 3-7 unit responses, but keep a minimum local garrison and
      // never cannibalize an ongoing assault. This applies to both alliances.
      const homeGuard=Math.max(2,Math.min(5,Math.ceil(army.length*.32)));
      const missingGuard=Math.max(0,homeGuard-(s.guardIds||[]).filter(id=>living.has(id)).length);
      const offensiveReserve=Math.min(policy.minimum||3,Math.floor(reserve.length/2));
      const available=Math.max(0,Math.min(7-rescuers.length,reserve.length-missingGuard-offensiveReserve));
      const desired=army.length<=10?3:Math.min(7,Math.max(4,Math.ceil(army.length*.42)));
      const sendCount=Math.min(reserve.length,available,desired);
      if(sendCount>=2){
        const drafted=reserve.sort((a,b)=>dist(a,seen.base)-dist(b,seen.base)).slice(0,sendCount);
        const point=this.aiPointOnLand(seen.point.x,seen.point.y);
        // All fighters receive one stable rally location and narrow offsets;
        // the target does not get recalculated each tactical tick.
        for(const [i,u] of drafted.entries()){
          const x=point.x+((i%3)-1)*24,y=point.y+Math.floor(i/3)*25;
          u.order={type:'attackmove',x,y};u.nav=null;
        }
        s.reliefMission=(s.reliefMission||0)+1;
        rescuers.push(...drafted);s.reliefIds=rescuers.map(u=>u.id);
        s.reliefGoal={x:point.x,y:point.y};s.reliefTargetTeam=seen.team;
        s.reliefMissions ||= [];
        s.reliefMissions.push({id:s.reliefMission,targetTeam:seen.team,
          unitIds:drafted.map(u=>u.id),goal:{x:point.x,y:point.y},returnAt:now+75,expires:now+95,arrived:false});
        s.reliefDispatches=(s.reliefDispatches||0)+drafted.length;
        s.reliefGroupsDispatched=(s.reliefGroupsDispatched||0)+1;
        s.reliefUntil=now+75;
        s.nextReliefAllowed=now+32;
        this.trackMatchEvent(game,'alliedRelief',team,{targetTeam:seen.team,units:drafted.length,
          x:Math.round(point.x),y:Math.round(point.y)});
      }
    }
    // Small strategic counterpressure is permitted even when a teammate needs
    // urgent help. Only use the observed attacker team + public spawn sector.
    // Three fighters, a home garrison and a separate rescue group must remain.
    if(seen?.attackerTeam!=null&&army.length>=8&&rescuers.length>=2&&!raiders.length&&
      now>=(s.nextCounterRaid||0)) {
      const spawn=game.spawns[seen.attackerTeam];
      if(spawn){
        const forbidden=new Set([...rescuers,...raiders].map(u=>u.id));
        const committed=new Set([...(s.attackIds||[]),...(s.regroupIds||[]),...(s.guardIds||[]),s.recon?.id]);
        const reserve=army.filter(u=>!forbidden.has(u.id)&&!committed.has(u.id)&&!expired.has(u.id)&&
          !(u.order?.reaction&&u.order.reactUntil>now));
        const garrison=Math.max(2,Math.min(4,Math.ceil(army.length*.28)));
        const missingGuard=Math.max(0,garrison-(s.guardIds||[]).filter(id=>living.has(id)).length);
        const available=Math.max(0,reserve.length-missingGuard-Math.min(policy.minimum||3,Math.floor(reserve.length/2)));
        if(available>=3&&reserve.length>=3){
          const mobile={scout:0,tank:1,rocket:2,shock:2,ranger:3,siege:4};
          reserve.sort((a,b)=>(mobile[a.type]??5)-(mobile[b.type]??5)||
            dist(a,{x:spawn[0],y:spawn[1]})-dist(b,{x:spawn[0],y:spawn[1]}));
          const count=Math.min(5,available,reserve.length);
          const raid=reserve.slice(0,count);
          const ownSpawn=game.spawns[team]||[ownHome.x,ownHome.y];
          const angle=Math.atan2(ownSpawn[1]-spawn[1],ownSpawn[0]-spawn[0]);
          const point=this.aiPointOnLand(spawn[0]+Math.cos(angle)*205,
            spawn[1]+Math.sin(angle)*205);
          for(const [i,u] of raid.entries()){
            u.order={type:'attackmove',x:point.x+((i%3)-1)*25,y:point.y+Math.floor(i/3)*25};
            u.nav=null;
          }
          s.counterRaidIds=raid.map(u=>u.id);s.counterRaidTargetTeam=seen.attackerTeam;
          s.counterRaidsLaunched=(s.counterRaidsLaunched||0)+1;
          s.counterRaidUnits=(s.counterRaidUnits||0)+raid.length;
          s.counterRaidUntil=now+72;s.nextCounterRaid=now+105;
          raiders=raid;
          this.trackMatchEvent(game,'alliedCounterRaid',team,{targetTeam:seen.attackerTeam,
            allyTeam:seen.team,units:raid.length,x:Math.round(point.x),y:Math.round(point.y)});
        }
      }
    }
    return new Set([...rescuers,...raiders].map(u=>u.id));
  }
}

export { AllianceReliefDoctrine };
