/** Paid opening decisions from public spawn positions and visible home threats. */
class OpeningDefensePlanner {
  constructor({dist,hostile,BUILDINGS,UNITS}){Object.assign(this,{dist,hostile,BUILDINGS,UNITS});}
  evaluate(g,t,owned,policy,assessment){
    const home=owned.find(b=>b.type==='hq');
    if(g.legacyEconomy||g.unitSeparationEnabled===false||!home)return null;
    const nearest=(g.spawns||[]).map(([x,y],team)=>({x,y,team})).filter(p=>this.hostile(g,t,p.team))
      .sort((a,b)=>this.dist(a,home)-this.dist(b,home))[0];
    const visible=assessment.threats.filter(e=>e.kind==='unit'&&this.UNITS[e.type]?.damage>0);
    const exposed=nearest&&this.dist(nearest,home)<(policy.openingExposureDistance||1550);
    const exists=type=>owned.some(b=>b.type===type&&b.hp>0);
    const completed=type=>owned.some(b=>b.type===type&&b.hp>0&&b.progress>=1);
    const worker=g.entities.some(u=>u.team===t&&u.type==='harvester'&&u.hp>0);
    const money=g.credits[t],job=g.buildJobs[t];
    const urgent=visible.length>=3||assessment.recentHit;
    const dynamic=Boolean(policy.dynamicOpeningUntil);
    const early=g.elapsed<(dynamic?policy.dynamicOpeningUntil:policy.exposedOpeningHold||82);
    const infantry=visible.filter(e=>['ranger','rocket','shock'].includes(e.type)).length;
    // A genuinely observed large push can reactivate defense after the opening.
    if(!early&&!(dynamic&&infantry>=6))return null;
    if(job?.type==='bunker'&&!exists('refinery'))return {build:'bunker',holdEconomy:true,screen:true};
    if(!exposed&&!urgent)return null;
    if(!exists('refinery')){
      if(!exists('bunker')&&urgent&&!job&&money>=this.BUILDINGS.bunker.cost+this.BUILDINGS.refinery.cost)
        return {build:'bunker',holdEconomy:true,screen:true};
      return null;
    }
    if(!worker||!completed('refinery'))return null;
    const rifles=g.entities.filter(u=>u.team===t&&u.hp>0&&u.type==='ranger').length+
      owned.reduce((n,b)=>n+(b.queue||[]).filter(q=>q.type==='ranger').length,0);
    if(!exists('bunker'))return {build:'bunker',screen:true};
    if(!exists('barracks'))return {build:'barracks',screen:true};
    const base=Math.max(4,policy.exposedOpeningGuards||4);
    const workers=g.entities.filter(u=>u.team===t&&u.type==='harvester'&&u.hp>0).length+
      owned.reduce((n,b)=>n+(b.includedHarvesterPending?1:0)+(b.queue||[]).filter(q=>q.type==='harvester').length,0);
    // Start with the proven small screen, then invest in a larger paid screen
    // once the workforce can sustain it. Scale to observed strength even late.
    const growth=dynamic&&early&&workers>=2?Math.min(policy.dynamicOpeningTarget,base+Math.max(0,Math.floor((g.elapsed-35)/10))):base;
    const target=Math.max(base,growth,Math.min(dynamic?22:10,visible.length+2));
    const bunkers=owned.filter(b=>b.type==='bunker'&&b.hp>0).length;
    if(dynamic&&bunkers<2&&g.elapsed>=68&&(infantry>=8||(early&&workers>=2&&rifles>=base)))
      return {build:'bunker',screen:true,target,desiredBuildings:2};
    const fighters=dynamic?g.entities.filter(u=>u.team===t&&u.hp>0&&u.kind==='unit'&&this.UNITS[u.type]?.damage>0).length+
      owned.reduce((n,b)=>n+(b.queue||[]).filter(q=>this.UNITS[q.type]?.damage>0).length,0):rifles;
    if(!completed('barracks')||fighters<target)return {build:null,screen:true,target};
    return null;
  }
  // Static local map ore is public; normal placement checks remain authoritative.
  refinerySite(home,ore,valid,approach){
    let best=null;
    for(const field of ore)for(let k=0;k<16;k++){
      const a=k*Math.PI/8,x=Math.round(field.x+126*Math.cos(a)),y=Math.round(field.y+126*Math.sin(a));
      if(!valid(x,y))continue;
      const distance=this.dist({x,y},home);
      const length=approach?this.dist(approach,home):0;
      const exposure=length?((x-home.x)*(approach.x-home.x)+(y-home.y)*(approach.y-home.y))/length:0;
      // A depot nearer the enemy than its HQ is vulnerable before the first bunker.
      const score=distance+Math.max(0,exposure-75)*4;

      if(!best||score<best.score)best={x,y,score};
    }
    return best;
  }
  // Rebuild sustainable income after the screen is fielded, rather than
  // save for expensive industry on one worker or repair every scratch first.
  restoreWorkforce(g,t,owned,assessment){
    if(g.legacyEconomy||g.unitSeparationEnabled===false||g.elapsed<55||g.elapsed>=180||
       assessment.threats.length||assessment.recentHit||g.buildJobs[t])return false;
    if(!['hq','bunker','barracks','refinery'].every(type=>owned.some(b=>b.type===type&&b.hp>0&&b.progress>=1)))return false;
    const army=g.entities.filter(e=>e.team===t&&e.hp>0&&e.kind==='unit'&&this.UNITS[e.type]?.damage>0);
    const home=owned.find(b=>b.type==='hq');
    const workers=g.entities.filter(e=>e.team===t&&e.hp>0&&e.type==='harvester').length+
      owned.reduce((n,b)=>n+(b.includedHarvesterPending?1:0)+(b.queue||[]).filter(q=>q.type==='harvester').length,0);
    return workers===1&&army.filter(u=>this.dist(u,home)<650).length>=4;
  }

}

export { OpeningDefensePlanner };
