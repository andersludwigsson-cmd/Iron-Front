import { CombatIntelligence } from "./CombatIntelligence.js";
import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Bounded visible-target economic detachment; no new combat or vision rules. */
class EconomicRaidPlanner {
  constructor({dist,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent}){
    Object.assign(this,{dist,UNITS,BUILDINGS,combatEffectiveness,trackMatchEvent});
  }
  cancel(g,t,army,now,reason){
    const s=g.aiState[t],previous=s.economicRaidTargets||{};
    if(!Object.keys(previous).length)return;
    for(const u of army)if(previous[u.id]===u.order?.targetId&&u.order?.type==='attack'){u.order=null;u.nav=null;}
    s.economicRaidTargets={};s.economicRaidUntil=now;s.economicRaidDeadline=now;
    this.finish(g,t,reason);
  }
  finish(g,t,reason){
    const s=g.aiState[t];delete s.economicLocalRaidId;s.raidOutcomes ||= {};
    s.raidOutcomes[reason]=(s.raidOutcomes[reason]||0)+1;
    const hp=Math.round((s.economicRaidDamage||0)-(s.raidStartDamage||0));
    if(hp>0)s.productiveRaids=(s.productiveRaids||0)+1;
    this.trackMatchEvent(g,'economicRaidEnd',t,{reason,hp});
  }
  // Independent reconnaissance detachment: never borrows a main-wave fighter.
  // Its damage and deadline are separate from the main assault's raid ledger.
  static independentEnabled(g,p){return CombatIntelligence.enabled(g,p)&&
    (p.tacticalRevision==null||[59,60,61,68,6101].includes(p.tacticalRevision));}
  reconOpportunity(u,visible,team,now,targetId=null,extended=false){
    const {dist,UNITS,BUILDINGS}=this;
    if(!u||u.type!=='scout'||u.hp<u.maxHp*.7||u.microUntil>now||
       u.lastHit&&now-u.lastHit.at<5)return null;
    const d=UNITS[u.type];
    const workers=visible.filter(v=>v.hp>0&&v.type==='harvester'&&v.team===team&&(targetId==null||v.id===targetId));
    const threats=visible.filter(v=>v.hp>0&&(v.kind==='unit'?UNITS[v.type]:BUILDINGS[v.type])?.damage>0);
    const safe=v=>{
      const length=Math.max(1,dist(u,v)),gap=Math.max(0,length-d.range-(v.r||0)+8);
      if(gap>Math.min(extended&&u.hp>=u.maxHp*.85?150:75,(d.speed-UNITS.harvester.speed)*(extended&&u.hp>=u.maxHp*.85?2.5:1.5)))return false;
      // Account for pursuit margin and a short safety envelope beyond the firing point.
      const q=Math.min(1,(gap+40)/length),dx=(v.x-u.x)*q,dy=(v.y-u.y)*q;
      return !threats.some(e=>{
        const weapon=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];
        const k=Math.max(0,Math.min(1,((e.x-u.x)*dx+(e.y-u.y)*dy)/Math.max(1,dx*dx+dy*dy)));
        return dist(e,{x:u.x+k*dx,y:u.y+k*dy})<weapon.range+(u.r||0)+100;
      });
    };
    return workers.filter(safe).sort((a,b)=>dist(u,a)-dist(u,b)||a.id-b.id)[0]||null;
  }
  updateRecon(g,t,u,visible,now,policy,emergency,reconEnding=false){
    const s=g.aiState[t],r=s.recon,mission=s.reconRaid;
    if(!EconomicRaidPlanner.independentEnabled(g,policy)||!r)return false;
    // Maintain the committed worker while it remains visible and safe. A
    // different nearer worker is not a reason to interrupt a productive raid.
    const stable=policy.tacticalRevision==null||(policy.tacticalRevision===60||policy.tacticalRevision===61||policy.tacticalRevision===68||policy.tacticalRevision===6101);
    let target=this.reconOpportunity(u,visible,r.team,now,stable?mission?.targetId:null,stable&&!!mission?.extended);
    // Only broaden the approach when the original reconnaissance would end
    // anyway, never advance an otherwise viable ordinary mission prematurely.
    let extended=false;
    if(stable&&!mission&&reconEnding&&!target){target=this.reconOpportunity(u,visible,r.team,now,null,true);extended=!!target;}
    const invalid=emergency||!u||g.eliminatedTeams?.[r.team]||now>=r.until;
    if(mission){
      if(invalid||now>=mission.until||target?.id!==mission.targetId||
         u.order?.type!=='attack'||u.order.targetId!==mission.targetId){
        this.finishRecon(g,t,u,emergency?'reconHomeThreat':!u?'reconLost':now>=mission.until?'reconTimeout':'reconContactEnd');
        return false;
      }
      return true;
    }
    if(invalid||r.raidUsed||!target||u.order?.type==='attack'||(u.cd||0)>.35||r.until-now<3)return false;
    r.raidUsed=true;
    s.reconRaid={id:u.id,targetId:target.id,until:Math.min(r.until,now+8),hp:0};
    if(extended)s.reconRaid.extended=true;
    s.economicRaids=(s.economicRaids||0)+1;
    u.order={type:'attack',targetId:target.id,reconIntercept:true};u.nav=null;
    this.trackMatchEvent(g,'economicRaid',t,{units:1,targetTeam:r.team,role:'recon'});
    return true;
  }
  finishRecon(g,t,u,reason){
    const s=g.aiState[t],m=s.reconRaid;if(!m)return;
    if(u?.order?.reconIntercept&&u.order.targetId===m.targetId){u.order=null;u.nav=null;}
    s.raidOutcomes ||= {};s.raidOutcomes[reason]=(s.raidOutcomes[reason]||0)+1;
    if(m.hp>0)s.productiveRaids=(s.productiveRaids||0)+1;
    this.trackMatchEvent(g,'economicRaidEnd',t,{reason,hp:Math.round(m.hp),role:'recon'});
    delete s.reconRaid;
  }
  assign(g,t,active,visible,center,now,objectiveTeam,homeThreat,policy){
    const {dist,UNITS,BUILDINGS,combatEffectiveness}=this;
    const s=g.aiState[t], previous=s.economicRaidTargets||{};
    const adaptive=policy.adaptiveOffense&&policy.tacticalRevision!==42&&policy.tacticalRevision!==43&&now>=175;
    const high=HighCommandDoctrine.operational(g,policy);
    const revised=HighCommandDoctrine.revised(g,policy);
    const combat52=CombatIntelligence.enabled(g,policy);
    const modernIntercept=combat52&&(policy.tacticalRevision==null||[58,59,60,61,68,6101].includes(policy.tacticalRevision));
    const quota=Math.min(high?4:3,Math.floor(active.length/3));
    const threats=visible.filter(e=>e.hp>0&&(e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type])?.damage>0);
    // Only broaden the historical raid policy at a genuinely quiet front.
    // Do not sacrifice a direct battle just because one worker is exposed.
    // A verified breakthrough is stronger evidence than a momentary lack
    // of nearby guns. Require actual prior structural kills against this
    // opponent and a formed main assault before diverting a new fighter.
    const breach=s.phase==='assault'&&active.length>=6&&
      (g.matchups?.[t]?.[objectiveTeam]?.buildingKills||0)>=2;
    const localAllowed=policy.tacticalRevision==null&&adaptive&&combat52&&active.length>=6&&
      g.spawns.length>=3&&g.alliances.every((a,i)=>i===t||a!==g.alliances[t]);
    const intercept=modernIntercept&&breach&&!active.some(u=>u.lastHit&&now-u.lastHit.at<3||
      threats.some(e=>dist(u,e)<=Math.max(UNITS[u.type].range+(e.r||0)+120,
        (e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type]).range+(u.r||0)+100)));
    // Keep an existing effective military attack and active micro intact.
    const busy=u=>u.microUntil>now||visible.some(e=>e.id===u.order?.targetId&&
      u.order?.type==='attack'&&e.hp>0&&e.type!=='harvester'&&
      (e.kind==='building'||UNITS[e.type]?.damage>0)&&
      dist(u,e)<=UNITS[u.type].range+(e.r||0)-8);
    const immediateFlank=policy.instantCommands===true&&policy.tacticalRevision==null;
    const pursuit=(u,v)=>{
      const d=UNITS[u.type],gap=Math.max(0,dist(u,v)-d.range-(v.r||0)+8);
      if(!gap)return true;
      const relative=d.speed-UNITS.harvester.speed;
      // Worst-case straight-line interception, no hidden worker route.
      return relative>=20&&gap<=Math.min(90,relative*2);
    };
    const safe=(u,v,interceptMode=intercept,strict=false)=>{
      const weapon=UNITS[u.type],length=Math.max(1,dist(u,v));
      // A ranged raider need not drive to the worker. Assess the actual
      // firing point and the short approach segment instead of the worker's
      // position (which may be inside the defended refinery perimeter).
      const fraction=Math.max(0,1-(weapon.range+(v.r||0)-8-(interceptMode?40:0))/length);
      const firing={x:u.x+(v.x-u.x)*fraction,y:u.y+(v.y-u.y)*fraction};
      const dx=firing.x-u.x,dy=firing.y-u.y;
      return !threats.some(e=>{
        const d=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];
        if(!adaptive)return dist(e,v)<d.range+(v.r||0)+70||dist(e,u)<d.range+(u.r||0)+35;
        const distracted=e.kind==='unit'&&active.some(a=>a.id!==u.id&&
          a.lastHit?.attackerId===e.id&&now-a.lastHit.at<4&&dist(a,e)<d.range+(a.r||0)+15);
        const q=Math.max(0,Math.min(1,((e.x-u.x)*dx+(e.y-u.y)*dy)/Math.max(1,dx*dx+dy*dy)));
        const closest={x:u.x+dx*q,y:u.y+dy*q};
        const buffer=strict?100:e.kind==='building'?24:distracted?10:45;
        return dist(e,closest)<d.range+(u.r||0)+buffer;
      });
    };
    const workers=visible.filter(v=>v.hp>0&&v.type==='harvester'&&v.team===objectiveTeam&&(combat52?active.some(u=>dist(u,v)<UNITS[u.type].range+(v.r||0)+100):dist(v,center)<(adaptive?760:620)));
    // Independent FFA flank opportunities are independent of the main army's
    // committed faction. Use only visible hostile workers, never allied ones.
    const localWorkers=localAllowed?visible.filter(v=>v.hp>0&&v.type==='harvester'&&
      v.team!==t&&g.alliances[v.team]!==g.alliances[t]&&!g.eliminatedTeams?.[v.team]&&
      active.some(u=>dist(u,v)<UNITS[u.type].range+(v.r||0)+100)):workers;
    const live=new Map(active.map(u=>[u.id,u]));
    const result=new Map();
    let localStart=false;
    if(!homeThreat&&quota>=1&&objectiveTeam!=null){
      if(now<(s.economicRaidDeadline||0)){
        for(const [id,target] of Object.entries(previous)){
          const u=live.get(Number(id));
          const local=Number(id)===s.economicLocalRaidId;
          const v=(local?localWorkers:workers).find(w=>w.id===target);
          if(local){
            if(localAllowed&&u?.order?.economicLocalIntercept&&u.order.targetId===target&&v&&u.hp>=u.maxHp*.7&&!(u.microUntil>now)&&!(u.lastHit&&now-u.lastHit.at<3)&&safe(u,v,true,true)&&pursuit(u,v)&&!result.size)result.set(u.id,v.id);
          }else if(u&&v&&(!modernIntercept||!u.order?.economicIntercept||intercept)&&safe(u,v)&&(!intercept||!(u.microUntil>now))&&dist(u,v)<UNITS[u.type].range+(revised?Math.max(70,UNITS[u.type].speed):adaptive?360:260)&&result.size<quota)result.set(u.id,v.id);
        }
      }
      if(!result.size&&(!adaptive||!Object.keys(previous).length)&&now-(s.lastEconomicRaidEvent??-1000)>=Math.max(14,(policy.raidInterval||66)*.35)){
        const candidates=[];
        for(const u of active)for(const v of workers){
          const d=UNITS[u.type],gap=Math.max(0,dist(u,v)-d.range-(v.r||0)+8);
          if(!d.damage||u.hp<u.maxHp*.45||gap>(adaptive?250:155)||!safe(u,v))continue;
          if(intercept){
            if(busy(u)||!pursuit(u,v))continue;
            const travel=gap/Math.max(1,d.speed-UNITS.harvester.speed);
            // Permit a short reload that will finish before interception.
            if((u.cd||0)>Math.max(.35,Math.min(d.cooldown,travel+.25)))continue;
          }else{
          if(gap>(high?15:0)&&d.speed<UNITS.harvester.speed+5)continue;
          if(high&&(gap>Math.min(95,d.speed*1.0)||u.cd>Math.max(.5,d.cooldown*.65)&&gap>0))continue;
          if(revised&&(u.cd>Math.max(.15,d.cooldown*.25)||gap>Math.min(40,d.speed*.4)))continue;
          // A short detachment begins with an actual shot opportunity; it
          // can continue pursuing a visible worker through the existing safe
          // path checks, but no speculative launch/instant recall loop.
          if(combat52&&(gap>0||u.cd>.10))continue;
          }
          if(adaptive&&gap>45&&u.lastHit&&now-u.lastHit.at<3)continue;
          const score=d.damage*combatEffectiveness(u.type,v.type,'unit')/d.cooldown-gap*(high?.6:.24)+(high&&gap===0?45:0);
          candidates.push({u,v,score});
        }
        // A single healthy, uncommitted flank fighter may intercept a visible
        // worker without waiting for two structural kills. Require a stricter
        // local approach envelope than ordinary raids and a short catch-up
        // time; never divert an effective military shot or the main wave.
        if(!candidates.length&&localAllowed&&!intercept){
          for(const u of active)for(const v of localWorkers){
            const d=UNITS[u.type],relative=d.speed-UNITS.harvester.speed;
            const gap=Math.max(0,dist(u,v)-d.range-(v.r||0)+8);
            if(!d.damage||u.hp<u.maxHp*.85||(!(immediateFlank&&gap===0)&&(relative<20||gap>Math.min(75,relative*1.5)))||busy(u)||
               u.lastHit&&now-u.lastHit.at<3||!safe(u,v,true,true)||
               (u.cd||0)>Math.max(.15,Math.min(d.cooldown,gap/Math.max(1,relative)+.25)))continue;
            candidates.push({u,v,score:d.damage*combatEffectiveness(u.type,v.type,'unit')/d.cooldown-gap*.6});
          }
          localStart=candidates.length>0;
        }
        candidates.sort((a,b)=>b.score-a.score||a.u.id-b.u.id||a.v.id-b.v.id);
        if(candidates.length){
          const target=candidates[0].v.id;
          for(const c of candidates)if(c.v.id===target&&result.size<(localStart?1:quota))result.set(c.u.id,target);
          s.economicRaidDeadline=now+(adaptive?Math.min(28,16+Math.ceil(Math.max(0,dist(candidates[0].u,candidates[0].v)-UNITS[candidates[0].u.type].range)/Math.max(1,UNITS[candidates[0].u.type].speed-UNITS.harvester.speed))):14);
          if(intercept||localStart)s.economicRaidDeadline=Math.min(s.economicRaidDeadline,now+Math.max(8,policy.tacticInterval*3));
          if(localStart)s.economicLocalRaidId=candidates[0].u.id;
          s.lastEconomicRaidEvent=now;s.raidStartDamage=s.economicRaidDamage||0;
          s.economicRaids=(s.economicRaids||0)+1;
          this.trackMatchEvent(g,'economicRaid',t,{units:result.size,targetTeam:localStart?candidates[0].v.team:objectiveTeam,...(localStart?{role:'localIntercept'}:{})});
        }
      }
    }
    for(const [id,target] of Object.entries(previous)){
      const u=live.get(Number(id));
      if(u&&!result.has(u.id)&&u.order?.type==='attack'&&u.order.targetId===target){u.order=null;u.nav=null;}
    }
    if(adaptive&&Object.keys(previous).length&&!result.size){
      const reason=homeThreat?'homeThreat':now>=(s.economicRaidDeadline||0)?'timeout':
        !((s.economicLocalRaidId!=null?localWorkers:workers).some(w=>Object.values(previous).includes(w.id)))?'lostContact':
        !Object.keys(previous).some(id=>live.has(Number(id)))?'detachmentLost':'unsafeOrOutrun';
      this.finish(g,t,reason);
    }
    s.economicRaidTargets=Object.fromEntries(result);
    s.economicRaidUntil=result.size?Math.min(s.economicRaidDeadline,now+Math.max(2,policy.tacticInterval+1)):now;
    for(const [id,targetId] of result){
      const u=live.get(id);
      if(u.order?.type!=='attack'||u.order.targetId!==targetId){u.order={type:'attack',targetId,...(intercept||localStart?{economicIntercept:true}:{}) ,...(localStart?{economicLocalIntercept:true}:{})};u.nav=null;}
      else if(localStart){
        // Adopt an already legal matching worker order without resetting navigation.
        // The local continuation gate requires these ownership flags.
        u.order.economicIntercept=true;u.order.economicLocalIntercept=true;
      }
    }
    return new Set(result.keys());
  }
}

export { EconomicRaidPlanner };
