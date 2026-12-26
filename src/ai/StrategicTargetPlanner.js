import { CombatIntelligence } from "./CombatIntelligence.js";
/** Lawful, team-aware objective selection using visible buildings, aged contacts and
 * public spawn locations. No query of fogged enemy HP, units or economy. */
class StrategicTargetPlanner {
  constructor({dist,hostile,isAlly,canSee,BUILDINGS,UNITS,aiFightingPower}) {
    Object.assign(this,{dist,hostile,isAlly,canSee,BUILDINGS,UNITS,aiFightingPower});
  }
  select(g,t,home,policy) {
    const {dist,hostile,isAlly,canSee,BUILDINGS,UNITS,aiFightingPower}=this;
    const s=g.aiState[t],now=g.elapsed;
    const visible=g.entities.filter(e=>e.kind==='building'&&e.hp>0&&hostile(g,t,e.team)&&!g.eliminatedTeams?.[e.team]&&canSee(g,t,e));
    const memory=Object.values(s.intel?.contacts||{}).filter(c=>c.kind==='building'&&
      hostile(g,t,c.team)&&!g.eliminatedTeams?.[c.team]&&now-c.lastSeen<Math.min(policy.memorySeconds||90,100));
    const value={refinery:10,factory:9,barracks:9,generator:8,advanced:7,
      tech:7,radar:5,hq:6,bunker:2,turret:2};
    // Allies disclose where their own actual assault groups were ordered, but
    // they do not disclose unseen enemies. Avoid both CPUs repeatedly choosing
    // the same player simply because that spawn is slightly closer.
    const commitment=enemy=>g.aiState.reduce((total,other,id)=>{
      if(id===t||!isAlly(g,t,id)||other.targetTeam!==enemy)return total;
      const active=(other.attackIds||[]).length;
      const phase=other.phase;
      return total+(active>=3&&['advance','assault'].includes(phase)?250:0);
    },0);
    const threatened=p=>g.entities.reduce((total,e)=>{
      if(e.hp<=0||!hostile(g,t,e.team)||!canSee(g,t,e)||dist(e,p)>330)return total;
      if(e.kind==='unit'&&UNITS[e.type]?.damage>0)return total+aiFightingPower(e);
      if(e.kind==='building'&&BUILDINGS[e.type]?.damage>0)return total+aiFightingPower(e);
      return total;
    },0);
    const historyPenalty=team=>g.aiState.reduce((total,other,id)=>{
      if(!isAlly(g,t,id)||team==null)return total;
      return total+Math.min(5,(other.waveTargetCounts||{})[team]||0)*(id===t?35:22);
    },0);
    const currentBias=team=>team===s.targetTeam&&now<(s.objectiveLockUntil||0)?95:0;
    // A genuinely witnessed threat to our own base makes that opponent a more
    // urgent *strategic* target for a short period. This is never based on
    // hidden economy, hidden armies or the human player's identity.
    const observedThreatBonus=team=>{
      const contact=s.recentAggressor;
      if(team==null||!contact||contact.team!==team)return 0;
      const age=now-contact.at;
      if(age<0||age>105)return 0;
      return Math.min(265,45+Math.min(15,contact.count||1)*17)*(1-age/105);
    };
    const score=(p,type,age=0)=>
      (value[type]||4)*90-dist(p,home)*.085-
      threatened(p)*(policy.targetAccuracy||.7)*5.5-
      commitment(p.team)-historyPenalty(p.team)+currentBias(p.team)+observedThreatBonus(p.team)-age*1.2;
    // After the paid opening, independent FFA opponents compete in a single
    // ranking, including remembered and unscouted sectors. No hidden roster data.
    if(policy.adaptiveFFA&&policy.tacticalRevision!==43&&policy.tacticalRevision!==42&&
       !g.legacyEconomy&&now>=175&&g.spawns.length>=3&&
       g.spawns.every((_,i)=>i===t||!isAlly(g,t,i))){
      const contacts=g.entities.filter(e=>e.hp>0&&hostile(g,t,e.team)&&canSee(g,t,e));
      const known=new Map(contacts.map(e=>[e.id,e]));
      const warfare=policy.adaptiveWarfare&&![42,43,44].includes(policy.tacticalRevision);
      const candidates=[];
      for(let team=0;team<g.spawns.length;team++){
        if(!hostile(g,t,team)||g.eliminatedTeams?.[team])continue;
        const live=contacts.filter(e=>e.team===team);
        const remembered=Object.values(s.intel?.contacts||{}).filter(c=>c.team===team&&
          !known.has(c.id)&&now-c.lastSeen<Math.min(policy.memorySeconds||90,100));
        const buildings=live.filter(e=>e.kind==='building');
        const infrastructure=buildings.length+remembered.filter(c=>c.kind==='building').reduce((n,c)=>n+.55*(1-(now-c.lastSeen)/100),0);
        const power=live.reduce((n,e)=>n+aiFightingPower(e),0)+remembered.filter(c=>c.kind==='unit').reduce((n,c)=>{
          const d=UNITS[c.type];
          return n+(d?.damage||0)/Math.max(.25,d?.cooldown||1)*.45*(1-(now-c.lastSeen)/100);
        },0);
        const fightingThirdParty=live.filter(e=>e.lastHit&&now-e.lastHit.at<8&&
          known.has(e.lastHit.attackerId)&&known.get(e.lastHit.attackerId).team!==team).length;
        const strategic=Math.min(210,infrastructure*19+power*.24)+Math.min(100,fightingThirdParty*25)+observedThreatBonus(team);
        const economicValue=c=>c.type==='harvester'?35:['refinery','factory','barracks'].includes(c.type)?55:['tech','advanced'].includes(c.type)?32:0;
        const growth=warfare?Math.min(330,live.reduce((n,c)=>n+economicValue(c),0)+remembered.reduce((n,c)=>n+economicValue(c)*Math.max(0,1-(now-c.lastSeen)/100)*.6,0)):0;
        const repeats=Math.min(6,(s.waveTargetCounts||{})[team]||0)*62;
        const failed=s.failedFronts?.[team];
        const failurePenalty=warfare&&failed&&now-failed.at<65?180*(1-(now-failed.at)/65):0;
        const localScore=(p,type,age)=>410+(value[type]||4)*24-dist(p,home)*.085-
          Math.min(650,contacts.reduce((n,e)=>n+(dist(e,p)<330?aiFightingPower(e):0),0)*3.1)+strategic+growth-repeats-failurePenalty+currentBias(team)*.55-age*1.6;
        for(const e of buildings)candidates.push({x:e.x,y:e.y,team,id:e.id,score:localScore(e,e.type,0),source:'visible'});
        for(const c of remembered.filter(c=>c.kind==='building'))candidates.push({x:c.x,y:c.y,team,id:null,score:localScore(c,c.type,now-c.lastSeen)-45,source:'memory'});
        const [x,y]=g.spawns[team];
        if(!buildings.length&&!remembered.some(c=>c.kind==='building')){
          const visited=g.entities.some(u=>u.hp>0&&isAlly(g,t,u.team)&&dist(u,{x,y})<280);
          s.ffaVisited ||= {};
          if(visited)s.ffaVisited[team]=now;
          const age=now-(s.ffaVisited[team]??-1000);
          if(age>45)candidates.push({x,y,team,id:null,score:490-dist({x,y},home)*.085+strategic+growth-repeats-failurePenalty+currentBias(team)*.55,source:'publicSpawn'});
        }
      }
      candidates.sort((a,b)=>b.score-a.score||a.team-b.team||(a.id??0)-(b.id??0));
      let best=candidates[0];
      if(best&&CombatIntelligence.enabled(g,policy)&&now<(s.objectiveLockUntil||0)){
        const held=candidates.find(p=>p.team===s.strategicObjectiveTeam);
        if(held&&held.score>=best.score-70)best=held;
      }
      if(best){
        s.ffaScores=Object.fromEntries([...candidates].reverse().map(c=>[c.team,Math.round(c.score)]));
        if(best.team!==s.strategicObjectiveTeam){s.strategicObjectiveTeam=best.team;s.objectiveLockUntil=now+22;}
        return best;
      }
    }
    let result;
    if(visible.length){
      const ranked=[...visible].sort((a,b)=>score(b,b.type)-score(a,a.type));
      const e=ranked[0];result={x:e.x,y:e.y,team:e.team,id:e.id};
    } else if(memory.length){
      const ranked=[...memory].sort((a,b)=>score(b,b.type,now-b.lastSeen)-score(a,a.type,now-a.lastSeen));
      const c=ranked[0];result={x:c.x,y:c.y,team:c.team,id:null};
    } else {
      s.scoutedSpawns ||= {};
      for(let enemy=0;enemy<g.spawns.length;enemy++){
        if(!hostile(g,t,enemy)||g.eliminatedTeams?.[enemy]||s.scoutedSpawns[enemy])continue;
        const [x,y]=g.spawns[enemy];
        if(g.entities.some(u=>isAlly(g,t,u.team)&&u.hp>0&&dist(u,{x,y})<280))
          s.scoutedSpawns[enemy]=true;
      }
      const candidates=g.spawns.map(([x,y],team)=>({x,y,team,id:null}))
        .filter(p=>hostile(g,t,p.team)&&!g.eliminatedTeams?.[p.team]&&!s.scoutedSpawns[p.team]);
      // Unscouted public spawns are equivalent unknowns; a modest splitting
      // term stops the nearer human spawn being the only objective every wave.
      candidates.sort((a,b)=>(dist(a,home)*.095+commitment(a.team)+historyPenalty(a.team)-currentBias(a.team)-observedThreatBonus(a.team))-
                            (dist(b,home)*.095+commitment(b.team)+historyPenalty(b.team)-currentBias(b.team)-observedThreatBonus(b.team)));
      result=candidates[0]||null;
      if(!result){
        const deposits=g.ore.filter(o=>o.amount>0&&g.spawns.some(([x,y],team)=>
          hostile(g,t,team)&&!g.eliminatedTeams?.[team]&&dist(o,{x,y})<800));
        if(deposits.length){const tick=Math.floor(now/55)+(s.waveIndex||0);
          const o=deposits[tick%deposits.length];result={x:o.x,y:o.y,team:null,id:null};}
      }
    }
    if(result?.team!=null&&result.team!==s.strategicObjectiveTeam){
      s.strategicObjectiveTeam=result.team;s.objectiveLockUntil=now+38;
    }
    return result||null;
  }
}

export { StrategicTargetPlanner };
