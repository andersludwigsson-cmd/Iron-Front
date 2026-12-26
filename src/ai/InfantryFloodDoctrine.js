/** Remembers only infantry that a CPU has legitimately seen near its own base.
 * A steady stream of fresh IDs represents sustained pressure; no unseen
 * production, full-map enemy location or hypothetical income is inferred. */
class InfantryFloodDoctrine {
  observe(game, team, visibleThreats) {
    const state=game.aiState[team],now=game.elapsed;
    const recent=state.infantryFloodContacts||(state.infantryFloodContacts=Object.create(null));
    const visible=visibleThreats.filter(e=>e.kind==='unit'&&
      (e.type==='ranger'||e.type==='rocket'||e.type==='shock')&&e.hp>0);
    for(const [id,seen] of Object.entries(recent))if(now-seen>38)delete recent[id];
    for(const e of visible)recent[e.id]=now;
    const distinct=Object.keys(recent).length;
    state.recentInfantryCount=distinct;
    state.peakVisibleInfantry=Math.max(state.peakVisibleInfantry||0,visible.length);
    state.peakRecentInfantry=Math.max(state.peakRecentInfantry||0,distinct);
    // Six *currently visible* attackers are an immediate swarm. A stream of
    // nine distinct recently sighted attackers also counts, but only if some
    // of that stream remains visible now. Remembering a cleared wave doesn't
    // create perpetual target acquisition or a false rush event.
    const pressured=visible.length>=6||(visible.length>=3&&distinct>=9);
    const wasActive=now<(state.infantryFloodUntil||0);
    if(pressured){
      // Attribution is based only on the visible local attackers. A mixed FFA
      // brawl must not be mistaken for a sustained rush by an unseen player.
      const byTeam=new Map();
      for(const e of visible)byTeam.set(e.team,(byTeam.get(e.team)||0)+1);
      const ranked=[...byTeam].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
      const leader=ranked[0];
      if(leader&&leader[1]>=Math.max(3,Math.ceil(visible.length*.6))){
        const previous=state.infantryAggressor;
        state.infantryAggressor={team:leader[0],at:now,
          visible:leader[1],observations:(previous?.team===leader[0]?previous.observations:0)+1};
      }
      state.infantryFloodUntil=now+38;
      state.infantryFloodLastSeen=now;
      if(!wasActive)state.infantryFloodEpisodes=(state.infantryFloodEpisodes||0)+1;
    }
    return {visible:visible.length,distinct,pressured,
      active:now<(state.infantryFloodUntil||0)};
  }
}

export { InfantryFloodDoctrine };
