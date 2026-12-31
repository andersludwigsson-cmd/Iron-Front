import { CombatIntelligence } from "./CombatIntelligence.js";
import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Coordinates CPU tactical roles, staged assaults, retreats and reinforcement waves.
 * Runs on the headless game state; no rendering, HTTP or browser dependencies.
 */
class TacticalController {
  constructor(context) { this.c=context; }

  update(g,t,policy){
    const {formations,coalitionDiagnostics,W,H,dist,hostile,canSee,BUILDINGS,UNITS,trackMatchEvent,aiLivingArmy,aiPhase,aiTargetBase,aiPointOnLand,aiAssignRoles,aiGuardStations,aiSetOrder,aiTrackBattleTrade,aiEngagementRisk,aiFightingPower,aiCoalitionSchedule,aiProjectedAssaultRisk,aiFocusFire,aiCombatMicro,isAlly,combatEffectiveness,aiRecovery,allianceRelief,defenseDoctrine,breakthroughDoctrine,infantryFloodDoctrine,counterPressureDoctrine,economicRaidPlanner}=this.c;
  const s=g.aiState[t],now=g.elapsed;
  const army=aiLivingArmy(g,t),owned=g.entities.filter(e=>e.team===t&&e.hp>0&&e.kind==='building');
  const home=owned.find(e=>e.type==='hq')||owned[0];
  if(!home||!army.length){if(s.reconRaid)economicRaidPlanner.finishRecon(g,t,army.find(u=>u.id===s.reconRaid.id),'reconLost');if(policy.adaptiveOffense&&policy.tacticalRevision!==42&&policy.tacticalRevision!==43)economicRaidPlanner.cancel(g,t,army,now,'detachmentLost');if(s.phase!=='gather')aiPhase(s,'gather',now);s.attackIds=[];return;}
  const enemy=aiTargetBase(g,t,home,policy);
  const staging=aiPointOnLand(home.x+(W/2-home.x)*.17,home.y+(H/2-home.y)*.16);
  s.staging=staging;
  // Production facilities send new soldiers toward a safe home assembly area.
  for(const b of owned)if((b.type==='barracks'||b.type==='factory')&&b.progress>=1){
    if(!b.rally||dist(b.rally,staging)>90)b.rally={...staging};
  }
  // Defend under attack on every difficulty, reserving defenders when possible.
  // Only react to enemies legitimately seen by the CPU's units/structures.
  const modern=g.unitSeparationEnabled!==false;
  const adaptive=modern&&!g.legacyEconomy&&policy.adaptiveOffense&&policy.tacticalRevision!==42&&policy.tacticalRevision!==43&&now>=175;
  const warfare=modern&&!g.legacyEconomy&&policy.adaptiveWarfare&&![42,43,44].includes(policy.tacticalRevision)&&now>=101;
  const high=HighCommandDoctrine.operational(g,policy)&&!(HighCommandDoctrine.revised(g,policy)&&g.spawns.length>=3&&g.spawns.every((_,i)=>i===t||!isAlly(g,t,i)));
  const combat52=CombatIntelligence.enabled(g,policy);
  const stable=CombatIntelligence.stableOrders(g,policy);
  const waveBefore=combat52?[...(s.attackIds||[])]:null;
  const independent=g.alliances.filter(a=>a===g.alliances[t]).length===1;
  const ffa=adaptive&&policy.adaptiveFFA&&g.spawns.length>=3&&g.spawns.every((_,i)=>i===t||!isAlly(g,t,i));
  const clearRaid=reason=>{if(adaptive)economicRaidPlanner.cancel(g,t,army,now,reason);};
  const assessment=modern?defenseDoctrine.assess(g,t,owned,policy):null;
  const rush=modern?assessment.rush:{count:0,center:null};
  const oldFloodEpisodes=s.infantryFloodEpisodes||0;
  const flood=modern?infantryFloodDoctrine.observe(g,t,assessment.threats):
    {visible:0,distinct:0,pressured:false,active:false};
  if(modern&&(s.infantryFloodEpisodes||0)>oldFloodEpisodes)
    trackMatchEvent(g,'infantryFlood',t,{visibleInfantry:flood.visible,
      recentlyObserved:flood.distinct});
  // An observed infantry swarm raises the temporary home garrison. This is
  // recalculated every decision tick and never uses fogged enemy positions.
  s.rushThreatCount=rush.count;
  if(rush.count&&now-(s.lastRushAlert??-1000)>=12){
    s.lastRushAlert=now;s.rushAlerts=(s.rushAlerts||0)+1;
    trackMatchEvent(g,'rushAlert',t,{visibleInfantry:rush.count});
  }
  const threats=modern?assessment.threats:g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&
      ((e.kind==='unit'&&UNITS[e.type]?.damage>0)||(e.kind==='building'&&BUILDINGS[e.type]?.damage>0))&&
      owned.some(b=>dist(b,e)<Math.max(policy.defenseRadius||750,BUILDINGS[b.type]?.range||0)+b.r)&&
      (canSee(g,t,e)||g.entities.some(friend=>friend.team===t&&friend.hp>0&&
       friend.lastHit?.attackerId===e.id&&now-friend.lastHit.at<9)));
  const dangerRadius=Math.min(620,Math.max(450,(policy.defenseRadius||750)*.62));
  const imminent=modern?assessment.imminent:threats.filter(e=>owned.some(b=>dist(e,b)<dangerRadius+b.r));
  // A large *visible* infantry push is a home emergency even at the outer
  // sight radius; don't wait until the first Barracks is already being hit.
  const incoming=modern?(assessment.incoming||(rush.count>=6?assessment.threats[0]:null)):
    imminent.sort((a,b)=>dist(a,home)-dist(b,home))[0];
  if(modern)defenseDoctrine.alert(g,t,assessment);
  if(modern&&incoming&&canSee(g,t,incoming)&&hostile(g,t,incoming.team)){
    const count=assessment.threats.filter(e=>e.team===incoming.team).length;
    s.recentAggressor={team:incoming.team,at:now,count};
  }
  // When the enemy reaches our base, recall *nearby* offensive troops if the
  // local garrison is outnumbered. No magical map awareness: incoming is seen.
  const baseWasHit=owned.some(b=>b.lastHit&&now-b.lastHit.at<12);
  if(incoming||baseWasHit){s.lastHomeThreat=now;s.homeAlertUntil=now+(policy.counterWindow||15);}
  if(modern&&flood.active)s.homeAlertUntil=Math.max(s.homeAlertUntil||0,
    Math.min(s.infantryFloodUntil||now,now+38));
  const recentThreat=now<(s.homeAlertUntil||0);
  // Shared-vision relief is for either side of a 2v2, never just the enemy CPUs.
  // A rescue roster is excluded from normal guard/staging orders, so it does
  // not get recalled to rally repeatedly while traveling to a teammate.
  const relief=allianceRelief.update(g,t,army,home,!!(incoming||baseWasHit),policy);
  s.guardIds=(s.guardIds||[]).filter(id=>!relief.has(id));
  s.attackIds=(s.attackIds||[]).filter(id=>!relief.has(id));
  s.regroupIds=(s.regroupIds||[]).filter(id=>!relief.has(id));
  // One paid scout from unassigned reserves can inspect another public sector.
  if(ffa){
    const recon=s.recon;
    const reconEmergency=warfare?Boolean(baseWasHit||imminent.length>=4||rush.count>=6):Boolean(incoming||recentThreat);
    if(recon){
      const u=army.find(v=>v.id===recon.id&&!relief.has(v.id));
      const contact=u&&g.entities.some(e=>e.hp>0&&e.team===recon.team&&e.kind==='building'&&canSee(g,t,e));
      const wasRaiding=!!s.reconRaid;
      const reconRaiding=economicRaidPlanner.constructor.independentEnabled(g,policy)&&economicRaidPlanner.updateRecon(g,t,u,
        u?g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e)):[],now,policy,reconEmergency||!!incoming||baseWasHit,!!(contact||u&&dist(u,recon.point)<100));
      if(!reconRaiding&&(!u||reconEmergency||contact||wasRaiding||now>=recon.until||dist(u,recon.point)<100||
         (u.lastHit&&now-u.lastHit.at<5)||g.eliminatedTeams?.[recon.team])){
        if(u)aiSetOrder(u,'move',staging);
        trackMatchEvent(g,'reconEnd',t,{targetTeam:recon.team,reason:contact?'contact':!u?'lost':reconEmergency?'recall':'return'});
        s.recon=null;
      }
    }
    if(!s.recon&&!reconEmergency&&(warfare||s.phase==='gather')&&now-(s.lastRecon??-1000)>=(warfare?48:75)){
      const assigned=new Set([...(s.guardIds||[]),...(s.attackIds||[]),...(s.regroupIds||[]),...relief]);
      const spare=army.filter(u=>!assigned.has(u.id)&&dist(u,staging)<365);
      const scout=spare.find(u=>u.type==='scout'&&u.hp>=u.maxHp*.7);
      const sectors=g.spawns.map(([x,y],team)=>({x,y,team})).filter(p=>hostile(g,t,p.team)&&
        !g.eliminatedTeams?.[p.team]&&p.team!==s.targetTeam&&
        !Object.values(s.intel?.contacts||{}).some(c=>c.team===p.team&&c.kind==='building'&&now-c.lastSeen<65));
      sectors.sort((a,b)=>warfare?((s.reconVisited?.[a.team]??-1000)-(s.reconVisited?.[b.team]??-1000)||dist(a,home)-dist(b,home)):dist(a,home)-dist(b,home));
      if(scout&&spare.length>=(warfare?Math.max(5,policy.minimum):Math.max(9,policy.minimum+3))&&sectors.length){
        const p=sectors[0],d=Math.max(1,dist(p,home));
        const point=aiPointOnLand(p.x+(home.x-p.x)*360/d,p.y+(home.y-p.y)*360/d,scout.r);
        if(warfare){s.reconVisited ||= {};s.reconVisited[p.team]=now;}
        s.recon={id:scout.id,team:p.team,point,until:now+40};s.lastRecon=now;s.reconMissions=(s.reconMissions||0)+1;
        aiSetOrder(scout,'move',point);trackMatchEvent(g,'reconLaunch',t,{targetTeam:p.team,unit:scout.id});
      }
    }
  }
  const tacticalArmy=army.filter(u=>!relief.has(u.id)&&(!ffa||u.id!==s.recon?.id));
  // Defense-specific orders are valid only while a target is still seen.
  // Remember the exact orders before redistributing the home defenders so
  // detached reserves cannot chase an enemy through fog after the alarm.
  const previousDefense=modern?s.defenseAssignments||Object.create(null):null;
  const roles=aiAssignRoles(g,t,tacticalArmy,home,policy,recentThreat);
  const desiredGuard=roles.guards.length;
  // Late defense: commit nearby reserves as a screen against the actual
  // observed combined enemy power, not a series of isolated small sorties.
  const lateEmergency=adaptive&&incoming&&assessment.imminent.length>=4;
  if(lateEmergency){
    const guardPower=aiEngagementRisk(g,t,roles.guards);
    if(guardPower.enemyCount&&guardPower.ratio<1.15){
      const available=roles.reserves.filter(u=>owned.some(b=>dist(u,b)<850))
        .sort((a,b)=>dist(a,incoming)-dist(b,incoming));
      const need=Math.min(available.length,Math.max(2,Math.ceil(assessment.imminent.length*.85)-roles.guards.length));
      s.guardIds=[...new Set([...s.guardIds,...available.slice(0,need).map(u=>u.id)])];
    }
  }
  if(modern&&rush.count>=6){
    // A mass rush requires a coherent local defense, not an offensive squad
    // waiting in regroup while nearby production is being overrun. Reuse only
    // actual troops able to return from nearby; no free units or speed buffs.
    const recalled=tacticalArmy.filter(u=>(s.regroupIds||[]).includes(u.id)&&
      owned.some(b=>dist(u,b)<920)).sort((a,b)=>dist(a,home)-dist(b,home));
    if(recalled.length){
      const ids=new Set(recalled.map(u=>u.id));
      s.regroupIds=(s.regroupIds||[]).filter(id=>!ids.has(id));
      s.guardIds=[...new Set([...(s.guardIds||[]),...ids])];
    }
  }
  if(incoming){
    s.lastHomeThreat=now;
    const activeIds=new Set(s.attackIds||[]);
    const homeGuard=army.filter(u=>new Set(s.guardIds||[]).has(u.id)&&dist(u,home)<800);
    const emergencyRecall=high&&imminent.length>=4&&aiEngagementRisk(g,t,homeGuard).ratio<1.10;
    const needed=emergencyRecall?Math.min(tacticalArmy.length,Math.max(desiredGuard+3,Math.ceil(imminent.length*1.15))):desiredGuard+Math.min(3,threats.length);
    const reinforcementNeed=Math.max(0,Math.min(tacticalArmy.length,needed)-homeGuard.length);
    if(reinforcementNeed){
      const backup=tacticalArmy.filter(u=>activeIds.has(u.id)&&dist(u,home)<(emergencyRecall?2600:1350))
        .sort((a,b)=>dist(a,home)-dist(b,home)).slice(0,reinforcementNeed);
      if(backup.length){
        const returning=new Set(backup.map(u=>u.id));
        s.attackIds=(s.attackIds||[]).filter(id=>!returning.has(id));
        if(high&&!combat52)s.waveSize=Math.max(s.attackIds.length,(s.waveSize||0)-backup.length);
        const guardRoster=new Set(s.guardIds||[]);
        for(const u of backup){
          guardRoster.add(u.id);
          u.order={type:'attack',targetId:incoming.id};u.nav=null;
        }
        s.guardIds=[...guardRoster];
      }
    }
  }
  if(adaptive&&((high||combat52)?imminent.length>=3||baseWasHit&&imminent.length>0:incoming||baseWasHit))clearRaid('homeThreat');
  if(combat52)CombatIntelligence.reconcileWave(s,waveBefore,army);
  const waveSet=new Set(s.attackIds||[]);
  const guardSet=new Set(s.guardIds||[]);
  const regroupSet=new Set(s.regroupIds||[]);
  const defenders=tacticalArmy.filter(u=>guardSet.has(u.id)).sort((a,b)=>dist(a,home)-dist(b,home));
  const reserves=tacticalArmy.filter(u=>!guardSet.has(u.id)&&!waveSet.has(u.id)&&!regroupSet.has(u.id));
  if(incoming){
    if(modern){
      // Deploy nearby uncommitted reserves when armor threatens production;
      // retain distant assault/relief groups until an actual local emergency.
      const emergencyNeed=high&&imminent.length>=4?Math.min(tacticalArmy.length,Math.ceil(imminent.length*1.1)+2):rush.count>=6?
        Math.min(tacticalArmy.length,Math.ceil(rush.count*.85)+2):3;
      const extras=reserves.filter(u=>dist(u,incoming)<800||
          (rush.center&&dist(u,rush.center)<850)||
          (rush.count>=6&&owned.some(b=>dist(u,b)<820)))
        .sort((a,b)=>dist(a,incoming)-dist(b,incoming))
        .slice(0,Math.max(0,emergencyNeed-defenders.length));
      // Recalled regroup units are now guards, and must receive actual attack
      // orders here rather than getting another retreat-to-staging order.
      const responders=[...defenders,...extras,...tacticalArmy.filter(u=>
        (s.guardIds||[]).includes(u.id)&&!defenders.includes(u))];
      defenseDoctrine.assign(g,t,responders,
        imminent.length?imminent:assessment.threats,assessment.score,policy);
    }else{
      const response=Math.min(defenders.length,Math.max(desiredGuard,threats.length+1));
      for(const u of defenders.slice(0,response)){
        if(u.order?.type!=='attack'||u.order.targetId!==incoming.id){u.order={type:'attack',targetId:incoming.id};u.nav=null;}
      }
    }
  }else{
    if(modern)s.defenseAssignments=Object.create(null);
  }
  if(modern){
    const current=s.defenseAssignments||Object.create(null);
    for(const u of tacticalArmy){
      const oldTarget=previousDefense[u.id];
      if(oldTarget&&!current[u.id]&&u.order?.type==='attack'&&
        u.order.targetId===oldTarget){u.order=null;u.nav=null;}
    }
  }
  if(!incoming){
    const bunker=modern&&!g.legacyEconomy&&now<(policy.dynamicOpeningUntil||policy.exposedOpeningHold||82)&&
      owned.find(b=>b.type==='bunker'&&b.progress>=1);
    if(bunker){
      // Keep the first small garrison behind the paid perimeter weapon,
      // rather than distribute its two Rifles around opposite sides of HQ.
      const a=Math.atan2(home.y-bunker.y,home.x-bunker.x);
      defenders.forEach((u,i)=>{
        if(u.order?.reaction&&u.order.reactUntil>now)return;
        const extended=policy.dynamicOpeningUntil&&now>=45&&defenders.length>=5;
        // Two forward flank pickets remain within bunker cover and use ordinary sight.
        const angle=extended&&i<2?a+Math.PI+(i?1:-1)*.65:a+((i%7)-3)*.32;
        const radius=extended&&i<2?135:95;
        const station=aiPointOnLand(bunker.x+Math.cos(angle)*radius,bunker.y+Math.sin(angle)*radius,u.r);
        if(dist(u,station)>45||u.order?.type==='attack')aiSetOrder(u,'move',station);
      });
    }else aiGuardStations(defenders,owned,home,now);
  }
  // Keep recruits around the assembly point without folding them into guards.
  // A unit already reacting to a shot keeps its short-lived combat order.
  for(const u of reserves){
    if(u.order?.reaction&&u.order.reactUntil>now)continue;
    if(incoming&&dist(u,incoming)<660){
      if(!modern&&(u.order?.type!=='attack'||u.order.targetId!==incoming.id)){
        u.order={type:'attack',targetId:incoming.id};u.nav=null;
      }
      // Live defenders are assigned in one coordinated pass, not overwritten
      // here by a single shared target that loses the anti-armor choice.
    }else if((!incoming||adaptive&&!s.defenseAssignments?.[u.id])&&dist(u,staging)>115){
      aiSetOrder(u,'move',aiPointOnLand(staging.x+((u.id%5)-2)*31,staging.y+((u.id%3)-1)*32));
    }
  }
  if(s.phase!=='gather'&&s.phase!=='advance'&&s.phase!=='assault'&&s.phase!=='regroup')aiPhase(s,'gather',now);
  const active=tacticalArmy.filter(u=>waveSet.has(u.id)),lost=s.waveSize?1-active.length/s.waveSize:0;
  const trade=aiTrackBattleTrade(g,t,active,now,high||combat52);
  // Retreat BEFORE the last men die: measured combat power counts HP, damage,
  // weapon cooldown and range. Only visible attackers/defenses count.
  if((s.phase==='advance'||s.phase==='assault')&&active.length){
    const risk=high?HighCommandDoctrine.contact(active,g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e)),{dist,UNITS,BUILDINGS,combatEffectiveness,aiFightingPower}):aiEngagementRisk(g,t,active);
    s.lastEngagementRatio=risk.enemyCount>0?risk.ratio:null;
    const fighting=risk.enemyCount>0&&risk.enemy>0;
    const losingTrade=fighting&&risk.ratio<(policy.retreatThreshold||.85)&&lost>.08&&
      (!adaptive||risk.ratio<.78||trade.lostHp>0);
    const collapse=fighting&&lost>(policy.collapseLoss||.40)&&risk.ratio<1.35;
    const healthDrain=trade.lostHp/Math.max(1,trade.lostHp+active.reduce((n,u)=>n+u.hp,0));
    const costlyTrade=fighting&&risk.ratio<1.5&&
      healthDrain>(policy.tradeDamageTolerance??.22)&&active.length>=3;
    let dangerousContact=warfare&&fighting&&risk.ratio<(high?.72:.65)&&trade.lostHp>0;
    // Research 6501: the army centroid can hide a separated local engagement.
    // Reuse the established visible-contact estimator and the existing danger
    // threshold. No new retreat timer, hidden contacts or guard reassignment.
    if(!dangerousContact&&ffa&&stable&&(policy.localContactRisk===true||policy.tacticalRevision==null||policy.tacticalRevision===68)&&
       !incoming&&!baseWasHit&&trade.lostHp>0&&risk.ratio>=1){
      const visible=g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e));
      const local=HighCommandDoctrine.contact(active,visible,{dist,UNITS,BUILDINGS,combatEffectiveness,aiFightingPower});
      if(local.enemyCount>0&&local.enemy>0&&local.ratio<.65){
        dangerousContact=true;
        trackMatchEvent(g,'localContactRetreat',t,{ratio:Math.round(local.ratio*100)/100,globalRatio:Math.round(risk.ratio*100)/100,units:active.length});
      }
    }
    if(((losingTrade||collapse||costlyTrade)&&now-s.phaseSince>6)||dangerousContact){
      if(warfare&&s.targetTeam!=null){s.failedFronts ||= {};s.failedFronts[s.targetTeam]={at:now,size:s.waveSize||active.length};}
      clearRaid('retreat');
      s.retreats=(s.retreats||0)+1;trackMatchEvent(g,'retreat',t,{survivors:active.length});
      s.lastRouted=now;
      if(policy.tacticalRevision==null&&ffa)s.lastRetreatRoster={at:now,team:s.targetTeam,ids:active.map(u=>u.id)};
      for(const u of active){
        const p=aiPointOnLand(staging.x+((u.id%5)-2)*28,staging.y+((u.id%3)-1)*30);
        aiSetOrder(u,'move',p);
      }
      s.regroupIds=active.map(u=>u.id);
      s.attackIds=[];s.waveSize=0;
      aiPhase(s,'regroup',now);
      return;
    }
  }
  // Reconstitute the attack rather than giving scattered survivors new orders.
  if((s.phase==='advance'||s.phase==='assault')&&(lost>=.58||!active.length)){
    clearRaid('waveCollapse');
    for(const u of active){
      const p=aiPointOnLand(staging.x+((u.id%5)-2)*30,staging.y+((u.id%3)-1)*28);
      aiSetOrder(u,'move',p);
    }
    s.lastRouted=now;s.regroupIds=active.map(u=>u.id);s.attackIds=[];s.waveSize=0;
    aiPhase(s,'regroup',now);
    return;
  }
  // Feed the forward army with complete reinforcement squads; never let new
  // troops accumulate indefinitely while the first wave is in combat.
  if((s.phase==='advance'||s.phase==='assault')&&!incoming&&active.length&&(!high||s.lastEngagementRatio==null||s.lastEngagementRatio>=1.05)){
    const waiting=reserves.filter(u=>dist(u,staging)<(warfare?365:285)&&
      !(u.order?.reaction&&u.order.reactUntil>now));
    const batchSize=Math.max(2,policy.reinforceBatch||3);
    // A profile may feed a successful frontline with smaller paid replacements instead
    // of waiting for three. If the observed engagement is unfavorable, keep
    // the recruits home and allow the normal retreat logic to decide.
    const sustainedPush=modern&&(g.difficulty==='hard'||policy.sharedIntelligence)&&(s.phase==='assault'||warfare&&s.phase==='advance')&&
      active.length>=(policy.sustainedPushMinArmy??4)&&now-s.phaseSince>=(policy.sustainedPushDelay??8)&&
      (s.lastEngagementRatio==null||s.lastEngagementRatio>=(policy.sustainedPushRatio??1.25));
    const minimumBatch=high&&!sustainedPush?Math.max(4,batchSize):sustainedPush?(policy.sustainedPushBatch??2):batchSize;
    // A forward push must not consume the home defense. If a counterattack is
    // spotted, keep newly produced units near home instead of reinforcing.
    const nearHomeGuard=defenders.filter(u=>dist(u,home)<750).length;
    const deployable=Math.max(0,Math.min(waiting.length,
      tacticalArmy.length-active.length-desiredGuard));
    if(deployable>=minimumBatch&&now-(s.lastReinforce??-100)>=Math.max(6,(policy.reinforceInterval||16)/(policy.reinforceUrgency||1)*(adaptive&&sustainedPush ? .75 : 1))){
      const batch=waiting.slice(0,Math.min(deployable,batchSize+2));
      // Reinforce the *committed* operation, not a newly scored FFA opponent.
      // This coordinate was chosen from public spawns or actual past sighting.
      let forward=s.phase==='advance'?(s.advancePoint||s.committedObjective||enemy):
        (s.coalitionTarget||s.committedObjective||enemy);
      if(!forward)return;
      if(combat52&&!s.coalitionWaveId&&s.phase==='assault'){
        const center={x:active.reduce((a,u)=>a+u.x,0)/active.length,y:active.reduce((a,u)=>a+u.y,0)/active.length};
        if(dist(center,forward)<600&&dist(center,home)>650)forward=center;
      }
      for(const u of batch){
        aiSetOrder(u,'attackmove',aiPointOnLand(forward.x+((u.id%5)-2)*34,
          forward.y+((u.id%3)-1)*38));
        s.attackIds.push(u.id);
      }
      s.waveSize=Math.max(active.length+batch.length,s.waveSize||0);
      s.lastReinforce=now;
      s.reinforcements=(s.reinforcements||0)+batch.length;
      if(sustainedPush&&batch.length<batchSize)
        s.sustainedReinforcementBatches=(s.sustainedReinforcementBatches||0)+1;
      trackMatchEvent(g,'reinforcement',t,{units:batch.length});
    }
  }
  if(s.phase==='regroup'){
    const regrouping=army.filter(u=>regroupSet.has(u.id));
    for(const u of regrouping){
      if((incoming&&dist(u,incoming)<330)||(u.order?.reaction&&u.order.reactUntil>now))continue;
      const p=aiPointOnLand(staging.x+((u.id%5)-2)*28,staging.y+((u.id%3)-1)*28);
      if(dist(u,p)>95)aiSetOrder(u,'move',p);
    }
    // Resume gathering after survivors reach safety. No order is given to guards.
    if(now-s.phaseSince>Math.max(high?32:adaptive?10:16,policy.tacticInterval*5)||
       regrouping.length===0||regrouping.filter(u=>dist(u,staging)<(adaptive?365:255)).length>=regrouping.length*.75){
      s.regroupIds=[];s.attackIds=[];s.waveSize=0;aiPhase(s,'gather',now);
    }
    return;
  }
  if(s.phase==='gather'){
    s.attackIds=[];
    const reserveCount=defenders.length;
    const ready=reserves.filter(u=>(!incoming||dist(u,incoming)>380)&&
      !s.defenseAssignments?.[u.id]&&!(u.order?.reaction&&u.order.reactUntil>now));
    for(const u of ready)if(dist(u,staging)>115&&
      !(u.order?.reaction&&u.order.reactUntil>now)){
      aiSetOrder(u,'move',aiPointOnLand(staging.x+((u.id%5)-2)*28,staging.y+((u.id%3)-1)*27));
    }
    const nearby=ready.filter(u=>dist(u,staging)<(adaptive?365:260));
    const baseline=aiRecovery.assaultMinimum(g,t,policy);
    const concentrated=high&&independent&&!s.economyStalled;
    const minimum=concentrated?Math.max(8,baseline):modern?Math.max(4,Math.ceil(baseline*.80)):baseline;
    const needed=!modern?Math.max(policy.minimum,policy.assemble-reserveCount):
      Math.max(minimum,concentrated?Math.min(16,Math.max(minimum,Math.ceil(tacticalArmy.length*.63))):Math.min(policy.assemble-reserveCount,minimum+1));
    const enough=nearby.length>=needed||
      (nearby.length>=minimum&&now-s.phaseSince>(concentrated?32:adaptive?19:modern?40:Math.min(policy.maxGather,80)));
    // A fresh hit is not a permanent ban on offensives. With enough local
    // defenders, a CPU may mount a small pressure sortie while holding its
    // own base; otherwise a quiet interval permits normal assaults.
    const pressure=!!incoming&&!lateEmergency&&tacticalArmy.length>=10&&
      defenders.length>=Math.max(3,Math.min(5,imminent.length+2))&&
      now-(s.lastPressureSortie??-1000)>85&&nearby.length>=3;
    let counterPlan=modern&&!incoming&&(!concentrated||nearby.length>=needed)?counterPressureDoctrine.plan(g,t,{home,
      defenders,nearby,army:tacticalArmy,recentThreat,policy}):null;
    if(!enemy&&!counterPlan||incoming&&!pressure)return;
    if(policy.offensiveRecovery&&s.waveIndex>0&&!incoming&&!counterPlan&&now-s.phaseSince<policy.offensiveRecovery)return;
    const coordinated=aiCoalitionSchedule(g,t,policy,home,staging);
    if(coordinated?.hold)return;
    const commonPlan=coordinated?.plan||null;
    // Don't strip the last guards from an exposed opening position. A
    // sustained observed rifle flood suspends optional attacks while the
    // finite reserve responds, without inventing any unseen threats.
    const closeOpeningOpponent=modern&&now<(policy.exposedOpeningHold??82)&&g.spawns.some(([x,y],id)=>
      hostile(g,t,id)&&dist(home,{x,y})<1550);
    if(modern&&(flood.active||closeOpeningOpponent)&&!commonPlan){
      const protectedCount=defenders.filter(u=>dist(u,home)<850).length;
      const floodBlocks=flood.active&&(!warfare||now<175||Boolean(incoming)||protectedCount<Math.max(3,policy.localGuard||3));
      if(floodBlocks||closeOpeningOpponent&&protectedCount<Math.min(policy.exposedOpeningGuards??4,tacticalArmy.length)){
        s.openingWaveBlocks=(s.openingWaveBlocks||0)+1;return;
      }
    }
    if(!commonPlan&&!enough&&!pressure&&!counterPlan)return;
    if(concentrated&&!commonPlan&&!pressure&&nearby.length<minimum)return;
    const alliedObjective=other=>other.coalitionTarget||other.committedObjective;
    const supportingAlly=!commonPlan&&!pressure?g.aiState.find((other,id)=>{
      const aim=alliedObjective(other);
      return (id>0||g.trainingAI&&g.symmetricEvaluation)&&id!==t&&
        isAlly(g,t,id)&&['advance','assault'].includes(other.phase)&&
        (other.attackIds||[]).length>=3&&aim?.team!=null&&hostile(g,t,aim.team)&&
        !g.eliminatedTeams?.[aim.team];
    }):null;
    let aim=commonPlan?.target||(supportingAlly&&alliedObjective(supportingAlly))||counterPlan||enemy;
    // Late partners can depart directly from their own base rather than
    // missing the entire battle while staging stragglers trickle in.
    let launch=(commonPlan?ready:pressure?nearby.slice(0,5):supportingAlly?nearby:counterPlan?
      nearby.slice(0,concentrated?Math.max(minimum,counterPlan.units):counterPlan.units):nearby)
      .sort((a,b)=>dist(a,staging)-dist(b,staging));
    if(pressure){
      s.lastPressureSortie=now;
      s.pressureSorties=(s.pressureSorties||0)+1;
      trackMatchEvent(g,'pressureSortie',t,{units:launch.length,targetTeam:aim.team});
    }
    if(commonPlan&&launch.length<minimum)return;
    let projected=aiProjectedAssaultRisk(g,t,launch,aim);
    // Evaluate the existing risk gate for the actual proposed roster/objective.
    // Both the special sortie and a full normal operation must pass it.
    const blocked=(group,target,risk)=>{
      const insufficient=!pressure&&!commonPlan&&!supportingAlly&&risk.seen>0&&
        risk.ratio<(policy.assaultMargin||.9)&&
        (adaptive?risk.ratio<.72||now-(s.lastAssault||0)<35:
          now-(s.lastAssault||0)<Math.max(90,policy.maxGather*.90));
      const failed=warfare&&s.failedFronts?.[target.team];
      const repeatFailure=failed&&!commonPlan&&!supportingAlly&&now-failed.at<(high?55:42)&&group.length<=failed.size&&(high?risk.seen===0||risk.ratio<1.35:risk.ratio<1.10);
      const visiblyOvermatched=warfare&&!commonPlan&&!supportingAlly&&risk.seen>0&&risk.ratio<(high?.90:.72);
      return insufficient||repeatFailure||visiblyOvermatched;
    };
    let rejected=blocked(launch,aim,projected);
    // Modern 61 and explicit research 6101: a stale small counterpressure proposal cannot
    // indefinitely prevent a normally assembled, safe full-army operation.
    // Do not increase force by removing guards or taking recon/relief units.
    if(rejected&&(policy.tacticalRevision==null||[61,68,6101].includes(policy.tacticalRevision))&&combat52&&counterPlan&&enemy&&
       !pressure&&!commonPlan&&!supportingAlly&&!incoming&&enough&&nearby.length>launch.length){
      const full=[...nearby].sort((a,b)=>dist(a,staging)-dist(b,staging));
      const risk=aiProjectedAssaultRisk(g,t,full,enemy);
      if(!blocked(full,enemy,risk)){
        trackMatchEvent(g,'counterPressureFallback',t,{targetTeam:enemy.team,units:full.length,
          rejectedUnits:launch.length,rejectedRatio:Math.round(projected.ratio*100)/100});
        aim=enemy;launch=full;projected=risk;counterPlan=null;rejected=false;
      }
    }
    s.lastProjectedRisk=projected.seen>0?projected.ratio:null;
    if(rejected){
      if(adaptive&&(s.lastRiskBlock??-1000)+15<=now){s.lastRiskBlock=now;s.riskBlocks=(s.riskBlocks||0)+1;
        trackMatchEvent(g,'assaultRiskBlock',t,{targetTeam:aim.team,ratio:Math.round(projected.ratio*100)/100});}
      return;
    }
    // Research 6701 (6203 combined): changing opponents cannot erase the cost of a recent
    // retreat. Wait briefly for a replacement roster unless actual sight
    // indicates an advantageous engagement. Does not delay base defense.
    if((policy.frontRecovery===true||policy.tacticalRevision==null||policy.tacticalRevision===68)&&ffa&&combat52&&!pressure&&!incoming&&!commonPlan&&!supportingAlly){
      const crossFrontOnly=policy.crossFrontOnly||policy.tacticalRevision==null||policy.tacticalRevision===68;
      const recent=Object.entries(s.failedFronts||{}).filter(([team,f])=>
        (!crossFrontOnly||Number(team)!==aim.team)&&now-f.at>=0&&now-f.at<25)
        .map(([,f])=>f).sort((a,b)=>b.at-a.at)[0];
      // An equal-sized relaunch of the very same survivors is not recovery.
      // Changing to a blind front must not erase the existing bounded hold.
      const last=s.lastRetreatRoster;
      const recycled=policy.tacticalRevision==null&&last&&last.team!==aim.team&&
        now>=last.at&&now-last.at<25&&launch.length>0&&launch.every(u=>last.ids.includes(u.id));
      if((recent&&launch.length<recent.size||recycled)&&(projected.seen===0||projected.ratio<1.35)){
        if(now-(s.lastRecoveryHold??-1000)>=10){s.lastRecoveryHold=now;
          trackMatchEvent(g,'frontRecoveryHold',t,{units:launch.length,previous:recent?.size??last.ids.length,targetTeam:aim.team});}
        return;
      }
    }
    if(counterPlan&&!commonPlan&&!supportingAlly){
      s.counterPressureWaves=(s.counterPressureWaves||0)+1;
      s.nextCounterPressure=now+130;
      s.counterPressureTargetTeam=aim.team;
      s.counterPressureUntil=now+95;
      s.counterPressureGoal={...aim};
      s.counterPressureIds=launch.map(u=>u.id);
      trackMatchEvent(g,'counterPressureWave',t,{targetTeam:aim.team,
        units:launch.length,source:counterPlan.source});
    }
    s.attackIds=launch.map(u=>u.id);s.regroupIds=[];s.waveSize=launch.length;s.waveIndex++;
    // Each operation starts a fresh damage ledger. Previous wave casualties
    // must not be attributed to the newly assembled roster on the next tick.
    if(policy.tacticalRevision==null&&combat52){
      s.combatSnapshot={at:now,hp:new Map(launch.map(u=>[u.id,u.hp]))};
      s.tradeHistory=s.rapidDecisions?[s.combatSnapshot]:[];
      s.recentDamageTaken=0;s.recentUnitsLost=0;
    }
    s.peakWaveSize=Math.max(s.peakWaveSize||0,launch.length);
    trackMatchEvent(g,'attackWave',t,{units:launch.length,targetTeam:aim.team,
      coordinated:!!commonPlan,planId:commonPlan?.id||null});
    if(s.targetTeam!=null&&(s.targetTeam!==aim.team||s.targetId!==aim.id)){
      s.targetChanges=(s.targetChanges||0)+1;
    }
    if(ffa&&s.targetTeam!==aim.team){s.ffaRetargets=(s.ffaRetargets||0)+(s.targetTeam==null?0:1);
      trackMatchEvent(g,'strategicObjective',t,{from:s.targetTeam,targetTeam:aim.team,source:aim.source||'counter',score:Math.round(aim.score||0)});}
    s.targetTeam=aim.team;s.targetId=aim.id;s.committedObjective={...aim};
    if(ffa)s.lastObjectiveReview=now;
    if(g.unitSeparationEnabled!==false&&aim.team!=null){
      s.waveTargetCounts ||= Object.create(null);
      s.waveTargetCounts[aim.team]=(s.waveTargetCounts[aim.team]||0)+1;
    }
    s.lastAssault=now;
    if(commonPlan){
      // Do not stop and reassemble at an arbitrary 67%-distance marker. The
      // timetable already offsets departures to align arrival at the target.
      commonPlan.launched[t]=now;
      s.coalitionWaveId=commonPlan.id;
      s.coalitionTarget={...aim};
      s.coalitionETA=commonPlan.arrival;
      s.coalitionContactAt=null;
      s.advancePoint=commonPlan.approachAt[t]||aim;
      aiPhase(s,'advance',now);
      trackMatchEvent(g,'coalitionLaunch',t,{planId:commonPlan.id,
        predictedApproachAt:Math.round(commonPlan.arrival),units:launch.length,
        estimatedTravel:commonPlan.travelETA[t]});
      for(const u of launch){
        const p=aiPointOnLand(s.advancePoint.x+((u.id%5)-2)*27,
          s.advancePoint.y+((u.id%3)-1)*30);
        aiSetOrder(u,'attackmove',p);
      }
      if(g.unitSeparationEnabled)formations.assign(launch,s.advancePoint,'attackmove');
    }else if(supportingAlly){
      // Reinforcements for an already committed allied operation should move
      // toward the same objective without another unnecessary staging delay.
      s.coalitionWaveId=null;s.coalitionTarget={...aim};
      s.advancePoint=null;
      aiPhase(s,'assault',now);
      trackMatchEvent(g,'coalitionSupport',t,{units:launch.length,targetTeam:aim.team});
      for(const u of launch){
        aiSetOrder(u,'attackmove',aiPointOnLand(aim.x+((u.id%5)-2)*32,
          aim.y+((u.id%3)-1)*34));
      }
      if(g.unitSeparationEnabled)formations.assign(launch,aim,'attackmove');
    }else{
      s.coalitionWaveId=null;s.coalitionTarget=null;
      const mid=aiPointOnLand(staging.x+(aim.x-staging.x)*.67,
        staging.y+(aim.y-staging.y)*.67);
      s.advancePoint=mid;
      aiPhase(s,'advance',now);
      for(const u of launch){
        const p=aiPointOnLand(mid.x+((u.id%5)-2)*33,mid.y+((u.id%3)-1)*38);
        aiSetOrder(u,'attackmove',p);
      }
      if(g.unitSeparationEnabled)formations.assign(launch,mid,'attackmove');
    }
    coalitionDiagnostics.launch(g,t,launch,commonPlan);
    return;
  }
  if(s.phase==='advance'){
    const rendezvous=s.advancePoint||staging;
    const arrived=active.filter(u=>dist(u,rendezvous)<(s.coalitionWaveId?235:285)).length;
    const cohesive=arrived>=Math.ceil(active.length*policy.cohesion);
    let marchRaid=new Set();
    if((high||combat52)&&!s.coalitionWaveId&&active.length){
      const visible=g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e));
      const contact=visible.filter(e=>active.some(u=>dist(u,e)<UNITS[u.type].range+(e.r||0)+120));
      const center={x:active.reduce((a,u)=>a+u.x,0)/active.length,y:active.reduce((a,u)=>a+u.y,0)/active.length};
      if(combat52)marchRaid=economicRaidPlanner.assign(g,t,active,visible,center,now,s.targetTeam,imminent.length>=3||baseWasHit&&imminent.length>0,policy);
      const main=active.filter(u=>!marchRaid.has(u.id));
      if(contact.some(e=>e.kind==='unit'?UNITS[e.type]?.damage>0:BUILDINGS[e.type]?.damage>0)){
        aiFocusFire(g,t,policy,main,contact,center,s,now);
        aiCombatMicro(g,t,policy,main,now);
      }else for(const u of main)if(!u.order||u.order.type==='attack'&&!(u.microUntil>now))aiSetOrder(u,'attackmove',rendezvous);
    }
    if(s.coalitionWaveId){
      coalitionDiagnostics.approach(g,t,active,rendezvous,policy.cohesion);
      const plan=g.coalitionOps?.[g.alliances[t]];
      const attacked=active.some(u=>u.lastHit&&now-u.lastHit.at<3);
      // Opening fire en route is not necessarily arrival or a reason to
      // abandon the rendezvous. Direct damage always permits immediate defense.
      // Travel ETA is calculated to an approach position, not the first shot.
      // Do not force a distant squad into combat before reaching that position.
      // A hard timeout and incoming fire prevent a stalled rendezvous.
      if(plan?.id===s.coalitionWaveId&&!cohesive&&!attacked&&
        now<Math.min(plan.arrival+14,s.phaseSince+65))return;
      if(coalitionDiagnostics.hold(g,t,active,policy))return;
      coalitionDiagnostics.release(g,t,attacked?'engaged':cohesive?'rendezvous':'timeout');
    }
    if(cohesive||now-s.phaseSince>policy.stagingTime){
      // A marching coalition must keep the common objective. A different
      // local strategic score is not authority to split a timed operation.
      const saved=g.unitSeparationEnabled!==false&&s.coalitionWaveId&&s.coalitionTarget;
      const counterGoal=modern&&now<(s.counterPressureUntil||0)&&
        !recentThreat?s.counterPressureGoal:null;
      // An army already on its way should not switch to an unrelated FFA
      // opponent every time another building becomes visible. Legitimate
      // pressure on the selected team remains the priority until regrouping.
      const committed=modern&&s.committedObjective?.team!=null&&
        hostile(g,t,s.committedObjective.team)&&!g.eliminatedTeams?.[s.committedObjective.team]?
        s.committedObjective:null;
      const target=saved||counterGoal||committed||aiTargetBase(g,t,home,policy)||enemy;
      if(target){
        s.committedObjective={...target};
        if(s.targetTeam!=null&&(s.targetTeam!==target.team||s.targetId!==target.id))
          s.targetChanges=(s.targetChanges||0)+1;
        s.targetTeam=target.team;s.targetId=target.id;
      }
      const point=target||g.spawns[s.targetTeam]&&{x:g.spawns[s.targetTeam][0],y:g.spawns[s.targetTeam][1]};
      if(point){
        const visible=stable?g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e)):[];
        const main=active.filter(u=>!marchRaid.has(u.id)&&(!stable||!CombatIntelligence.preserveAtTransition(u,visible,now,UNITS,dist)));
        for(const u of main){
        const p=aiPointOnLand(point.x+((u.id%5)-2)*39,point.y+((u.id%4)-2)*40);
        aiSetOrder(u,'attackmove',p);
      }if(g.unitSeparationEnabled)formations.assign(main,point,'attackmove');}
      aiPhase(s,'assault',now);
    }
    return;
  }
  if(s.phase==='assault'){
    if(now-s.phaseSince>policy.attackTime){
      const stillPressure=active.length>=Math.max(3,Math.floor(policy.minimum*.6))&&
        active.some(u=>dist(u,(adaptive?s.committedObjective||enemy:enemy)||staging)<680);
      if(stillPressure)s.phaseSince=now;
      else {
        clearRaid('timeout');
        s.regroupIds=active.map(u=>u.id);s.attackIds=[];s.waveSize=0;
        aiPhase(s,'regroup',now);return;
      }
    }
    // Shared objective: finish visible defenses/production, don't scatter the
    // whole army across unrelated targets. Limited fire focus avoids overkill.
    const visible=g.entities.filter(e=>hostile(g,t,e.team)&&e.hp>0&&canSee(g,t,e));
    const center={x:active.reduce((a,u)=>a+u.x,0)/Math.max(1,active.length),y:active.reduce((a,u)=>a+u.y,0)/Math.max(1,active.length)};
    const local=visible.filter(e=>dist(e,center)<600);
    // If we actually reached the committed coordinates and see no standing
    // hostile infrastructure there, release that mission lock. This is
    // scouting by real units, not querying hidden buildings or their HP.
    if(modern&&s.committedObjective?.team!=null&&
       dist(center,s.committedObjective)<240&&
       !visible.some(e=>e.team===s.committedObjective.team&&
         e.kind==='building'&&dist(e,s.committedObjective)<480)){
      s.committedObjective=null;
    }
    // Choose threats by their proximity, potential damage and how effectively
    // the current squad can engage them. A single scout should not distract
    // heavy armor from a nearby anti-tank squad.
    const threat=local.filter(e=>e.kind==='unit'&&UNITS[e.type]?.damage>0)
      .sort((a,b)=>{
        const danger=v=>{
          const d=UNITS[v.type],threatDps=d.damage/Math.max(.15,d.cooldown);
          const avgCounter=active.reduce((n,u)=>n+combatEffectiveness(u.type,v.type,'unit'),0)/Math.max(1,active.length);
          return threatDps*1.6+avgCounter*13-dist(v,center)*.13;
        };
        return danger(b)-danger(a);
      })[0];
    const priority={turret:9,bunker:8,factory:7,barracks:7,refinery:6,tech:6,advanced:5,generator:5,radar:3,hq:2};
    const structures=local.filter(e=>e.kind==='building').sort((a,b)=>
      ((priority[b.type]||1)*100-dist(b,center)*.2)-((priority[a.type]||1)*100-dist(a,center)*.2));
    const target=threat||structures[0]||(high?local.find(e=>e.type==='harvester'&&e.team===s.targetTeam):null)||null;
    // If the original target is eliminated, exploit the next visible sector
    // rather than keeping the obsolete mission and sending raids to a dead team.
    if(ffa&&s.targetTeam!=null&&g.eliminatedTeams?.[s.targetTeam]){
      const next=structures[0]||enemy;
      if(next&&next.team!=null&&next.team!==s.targetTeam){
        clearRaid('objectiveChanged');s.ffaRetargets=(s.ffaRetargets||0)+1;
        s.targetChanges=(s.targetChanges||0)+1;
        trackMatchEvent(g,'strategicObjective',t,{from:s.targetTeam,targetTeam:next.team,source:'eliminated'});
        s.targetTeam=next.team;s.targetId=next.id??null;
        s.committedObjective={x:next.x,y:next.y,team:next.team,id:next.id??null};s.lastObjectiveReview=now;
      }
    }
    // Strike exposed harvesters from a separate angle while the main army
    // occupies the defenders. A raid requires *actual* sighting and safe odds.
    const improved=modern&&!g.legacyEconomy&&now>=Math.max(165,policy.dynamicOpeningUntil||0)&&policy.tacticalRevision!==42;
    if(!improved&&active.length>=10&&now-(s.lastHarass||-1000)>(policy.raidInterval||100)&&!recentThreat){
      const oreWorkers=g.entities.filter(e=>e.type==='harvester'&&e.hp>0&&
        hostile(g,t,e.team)&&canSee(g,t,e));
      oreWorkers.sort((a,b)=>dist(a,center)-dist(b,center));
      const victim=oreWorkers.find(v=>dist(v,center)<1000&&
        !g.entities.some(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e)&&
        ((e.kind==='building'&&BUILDINGS[e.type]?.damage>0)||
         (e.kind==='unit'&&UNITS[e.type]?.damage>0))&&dist(e,v)<210));
      const raiders=active.filter(u=>['scout','tank'].includes(u.type)&&dist(u,center)<550).slice(0,3);
      if(victim&&raiders.length>=2){
        for(const u of raiders){u.order={type:'attack',targetId:victim.id};u.nav=null;}
        s.raidIds=raiders.map(u=>u.id);s.harassLockUntil=now+18;s.lastHarass=now;
      }
    }
    // Coordinated focus: reassign only troops near objective, not distant
    // reinforcements. Easy is less precise, but follows the same policy.
    const raid=improved?economicRaidPlanner.assign(g,t,active,visible,center,now,s.targetTeam,(high||combat52)?imminent.length>=3||baseWasHit&&imminent.length>0:!!incoming||baseWasHit,policy):new Set();
    let committed=new Set();
    if(target||combat52&&active.some(u=>visible.some(e=>dist(u,e)<UNITS[u.type].range+(e.r||0)))){
      committed=modern?breakthroughDoctrine.assign(g,t,active.filter(u=>!raid.has(u.id)),visible,center,now,s.targetTeam,!improved):new Set();
      aiFocusFire(g,t,policy,active.filter(u=>!committed.has(u.id)&&!raid.has(u.id)),visible,center,s,now);
    }else if(now-s.lastAssault>policy.tacticInterval*3){
      // Do not redirect a marching wave every decision tick; retarget only
      // after arrival, elimination, or a genuine empty-front reassessment.
      const locked=ffa&&s.committedObjective&&!g.eliminatedTeams?.[s.committedObjective.team]&&
        dist(center,s.committedObjective)>240&&now-(s.lastObjectiveReview??s.phaseSince)<24;
      const aim=locked?s.committedObjective:aiTargetBase(g,t,home,policy);
      if(aim){
        if(ffa&&aim.team!==s.targetTeam)clearRaid('objectiveChanged');
        if(aim.team!=null&&(s.targetTeam!==aim.team||s.targetId!==aim.id)){
          s.targetChanges=(s.targetChanges||0)+1;
        }
        if(ffa&&aim.team!==s.targetTeam){s.ffaRetargets=(s.ffaRetargets||0)+1;s.lastObjectiveReview=now;
          trackMatchEvent(g,'strategicObjective',t,{from:s.targetTeam,targetTeam:aim.team,source:aim.source||'fallback',score:Math.round(aim.score||0)});}
        s.targetTeam=aim.team;s.targetId=aim.id;
        s.committedObjective={...aim};
        if(ffa&&!locked)s.lastObjectiveReview=now;
        const raiders=new Set(now<(s.harassLockUntil||0)?s.raidIds||[]:[]);
        for(const u of active)if(!raiders.has(u.id)&&!raid.has(u.id))
          aiSetOrder(u,'attackmove',aiPointOnLand(aim.x+((u.id%5)-2)*40,
            aim.y+((u.id%4)-2)*40));
      }
      s.lastAssault=now;
    }
    aiCombatMicro(g,t,policy,active.filter(u=>!raid.has(u.id)),now);

  }
}
}

export { TacticalController };
