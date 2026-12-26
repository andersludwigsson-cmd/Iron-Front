/** Headless coalition/engagement instrumentation and bounded rendezvous gate.
 * Uses only live simulation state and legitimate shared visibility. Does not
 * influence costs, damage, movement speed, target knowledge or build rules.
 */
class CoalitionDiagnostics {
  constructor({dist, hostile, canSee, UNITS, trackMatchEvent}) {
    Object.assign(this,{dist,hostile,canSee,UNITS,trackMatchEvent});
  }
  init(game) {
    game.combatDiagnostics={sampleAcc:0,teams:game.players.map(()=>({
      fighterSeconds:0,offensiveUnitSeconds:0,inRangeUnitSeconds:0,
      readyButNotFiringSeconds:0,travelBeforeFirstShotSeconds:0,
      lossesBeforeFirstShot:0,shotUnits:0,approachArrivals:0,
      rendezvousHoldSeconds:0,coalitionReleases:0
    })),lastShotByUnit:Object.create(null),firstShotByWave:Object.create(null)};
  }
  launch(game,team,units,plan) {
    const state=game.aiState[team];
    state.coalitionApproachAt=null;
    state.coalitionFirstShotAt=null;
    state.coalitionReleasedAt=null;
    state.coalitionLaunchUnits=units.map(u=>u.id);
    // Mark per-wave participation separately from global lifetime shot stats.
    const seen=game.combatDiagnostics.firstShotByWave;
    for(const u of units)seen[u.id]=null;
    if(plan){
      plan.approachReached ||= Object.create(null);
      plan.released ||= Object.create(null);
    }
  }
  shot(game,unit) {
    const telemetry=game.combatDiagnostics;
    if(!telemetry)return;
    telemetry.lastShotByUnit[unit.id]=game.elapsed;
    const state=game.aiState[unit.team];
    if(!state||!(state.attackIds||[]).includes(unit.id))return;
    if(telemetry.firstShotByWave[unit.id]==null){
      telemetry.firstShotByWave[unit.id]=game.elapsed;
      telemetry.teams[unit.team].shotUnits++;
    }
    if(state.coalitionWaveId&&state.coalitionFirstShotAt==null){
      state.coalitionFirstShotAt=game.elapsed;
      state.coalitionContactAt=game.elapsed; // backward-compatible diagnostic field
      this.trackMatchEvent(game,'coalitionFirstShot',unit.team,{
        planId:state.coalitionWaveId,firstShotAt:Math.round(game.elapsed),
        predictedApproachAt:Math.round(state.coalitionETA||0),
        approachAt:state.coalitionApproachAt==null?null:Math.round(state.coalitionApproachAt)
      });
    }
  }
  death(game,unit) {
    if(unit.kind!=='unit'||!this.UNITS[unit.type]?.damage)return;
    const state=game.aiState[unit.team];
    if(!state||(state.attackIds||[]).includes(unit.id)===false)return;
    if(game.combatDiagnostics?.firstShotByWave[unit.id]==null){
      game.combatDiagnostics.teams[unit.team].lossesBeforeFirstShot++;
    }
  }
  approach(game,team,active,point,cohesion) {
    const state=game.aiState[team];
    if(!state?.coalitionWaveId||state.coalitionApproachAt!=null||!active.length)return false;
    const close=active.filter(u=>this.dist(u,point)<235).length;
    if(close<Math.ceil(active.length*Math.max(.6,cohesion||.75)))return false;
    state.coalitionApproachAt=game.elapsed;
    game.combatDiagnostics.teams[team].approachArrivals++;
    const plan=game.coalitionOps?.[game.alliances[team]];
    if(plan?.id===state.coalitionWaveId){
      plan.approachReached ||= Object.create(null);
      plan.approachReached[team]=game.elapsed;
    }
    this.trackMatchEvent(game,'coalitionApproachArrived',team,{
      planId:state.coalitionWaveId,arrivalAt:Math.round(game.elapsed),
      predictedApproachAt:Math.round(state.coalitionETA||0),
      approachDeviationSeconds:Math.round(game.elapsed-(state.coalitionETA||game.elapsed)),
      units:close
    });
    return true;
  }
  hold(game,team,active,policy) {
    const state=game.aiState[team],now=game.elapsed;
    if(!state?.coalitionWaveId||state.coalitionApproachAt==null)return false;
    if(game.unitSeparationEnabled!==true&&state.coalitionFirstShotAt!=null)return false;
    const plan=game.coalitionOps?.[game.alliances[team]];
    if(!plan||plan.id!==state.coalitionWaveId)return false;
    const maxWait=game.difficulty==='hard'?12:game.difficulty==='normal'?10:8;
    if(now>plan.arrival+maxWait)return false;
    // Damage taken on approach must be answered immediately, not ignored for a timetable.
    if(active.some(u=>u.lastHit&&now-u.lastHit.at<3))return false;
    const others=(plan.members||[]).filter(id=>id!==team&&game.aiState[id]&&
      (game.aiState[id].attackIds||[]).length>=2&&
      game.entities.some(e=>e.team===id&&e.kind==='building'&&e.hp>0));
    if(!others.length)return false;
    return others.some(id=>{
      const other=game.aiState[id];
      return other.coalitionWaveId===plan.id&&other.coalitionApproachAt==null&&
        (game.unitSeparationEnabled===true||other.coalitionFirstShotAt==null);
    });
  }
  release(game,team,reason) {
    const state=game.aiState[team];
    if(state.coalitionReleasedAt!=null||!state.coalitionWaveId)return;
    state.coalitionReleasedAt=game.elapsed;
    game.combatDiagnostics.teams[team].coalitionReleases++;
    const plan=game.coalitionOps?.[game.alliances[team]];
    if(plan?.id===state.coalitionWaveId){
      plan.released ||= Object.create(null);
      plan.released[team]=game.elapsed;
    }
    this.trackMatchEvent(game,'coalitionAssaultReleased',team,{
      planId:state.coalitionWaveId,at:Math.round(game.elapsed),reason,
      approachAt:state.coalitionApproachAt==null?null:Math.round(state.coalitionApproachAt)
    });
  }
  sample(game,dt) {
    const d=game.combatDiagnostics;if(!d||game.mode!=='solo')return;
    d.sampleAcc+=dt;
    if(d.sampleAcc<.75)return;
    const span=d.sampleAcc;d.sampleAcc=0;
    for(let t=game.trainingAI&&game.symmetricEvaluation?0:1;t<game.players.length;t++){
      const state=game.aiState[t],rec=d.teams[t];
      if(!state)continue;
      const active=new Set(state.attackIds||[]);
      for(const u of game.entities){
        if(u.hp<=0||u.team!==t||u.kind!=='unit'||!this.UNITS[u.type]?.damage)continue;
        rec.fighterSeconds+=span;
        if(active.has(u.id)){
          rec.offensiveUnitSeconds+=span;
          if(d.firstShotByWave[u.id]==null)rec.travelBeforeFirstShotSeconds+=span;
          if(state.phase==='advance'&&state.coalitionApproachAt!=null&&
             state.coalitionReleasedAt==null)rec.rendezvousHoldSeconds+=span;
        }
        const weapon=this.UNITS[u.type];
        const target=game.entities.some(e=>e.hp>0&&this.hostile(game,t,e.team)&&
          this.dist(u,e)<=weapon.range+e.r&&this.canSee(game,t,e));
        if(target){
          rec.inRangeUnitSeconds+=span;
          // Ready-to-fire with a spotted in-range target, but no shot recently.
          // An approximate sampled opportunity, not a causal explanation.
          if(u.cd<=.05&&game.elapsed-(d.lastShotByUnit[u.id]??-100)>1)
            rec.readyButNotFiringSeconds+=span;
        }
      }
    }
  }
  report(game,team) {
    if(team===0&&!(game.trainingAI&&game.symmetricEvaluation))return null; // Human tactical orders are not CPU telemetry.
    const m=game.combatDiagnostics?.teams[team];
    if(!m)return null;
    return Object.fromEntries(Object.entries(m).map(([k,v])=>
      [k,typeof v==='number'?Math.round(v*10)/10:v]));
  }
}

export { CoalitionDiagnostics };
