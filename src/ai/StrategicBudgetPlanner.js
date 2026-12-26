/** CPU economic investment model. Produces advice only; never modifies credits or rules. */
class StrategicBudgetPlanner {
  constructor(context) { this.c=context; }

  evaluate(g,t,owned,policy){
    const {powerOf,hostile,canSee,aiLivingArmy,dist,UNITS,BUILDINGS}=this.c;
  const exists=type=>owned.some(b=>b.type===type),
        built=type=>owned.some(b=>b.type===type&&b.progress>=1);
  const harv=g.entities.filter(u=>u.team===t&&u.type==='harvester'&&u.hp>0).length+
    owned.reduce((n,b)=>n+(b.includedHarvesterPending?1:0)+(b.queue||[]).filter(q=>q.type==='harvester').length,0);
  const power=powerOf(g,t);
  let goal=null;
  if(!exists('hq'))goal='mcv';
  else if(!g.legacyEconomy&&!exists('refinery'))goal='refinery';
  else if(power.low||(exists('factory')&&power.supply-power.load<65))goal='generator';
  else if(!exists('barracks'))goal='barracks';
  else if(!exists('generator'))goal='generator';
  else if(!exists('factory')&&built('generator'))goal='factory';
  else if(g.elapsed>105&&!exists('radar')&&built('generator'))goal='radar';
  else if(g.elapsed>150&&!exists('tech')&&built('radar'))goal='tech';
  else if(g.elapsed>110&&owned.filter(b=>b.type==='refinery').length<2)goal='refinery';
  else if(g.elapsed>200&&built('tech')&&!exists('advanced'))goal='advanced';
  else if(g.elapsed>245&&owned.filter(b=>b.type==='factory').length<2&&harv>=3)goal='factory';
  else if(g.elapsed>295&&owned.filter(b=>b.type==='barracks').length<2&&harv>=3)goal='barracks';
  const cost=goal==='mcv'?UNITS.mcv.cost:goal?BUILDINGS[goal].cost:0;
  const home=g.entities.find(e=>e.team===t&&e.type==='hq'&&e.hp>0)||owned[0];
  const nearThreat=g.entities.some(e=>hostile(g,t,e.team)&&e.hp>0&&canSee(g,t,e)&&
     g.entities.some(b=>b.team===t&&b.kind==='building'&&b.hp>0&&dist(e,b)<750));
  const state=g.aiState[t]||{};
  const routedRecently=g.elapsed-(state.lastRouted??-1000)<35;
  // Do not accumulate a theoretical emergency fund that can only be spent
  // after enemy Rifle Squads have already reached the Refinery. Pay for
  // early defensive production when an exposed spawn is *publicly* nearby.
  const homeExposed=Boolean(home&&g.unitSeparationEnabled!==false&&g.elapsed<112&&
    (g.spawns||[]).some(([x,y],enemy)=>hostile(g,t,enemy)&&
      dist({x,y},home)<1550));
  const floodActive=g.elapsed<(state.infantryFloodUntil||0);
  const recentHomeAttack=g.elapsed-(state.lastHomeThreat??-1000)<33;
  const activePressure=nearThreat||floodActive||recentHomeAttack;
  const homeFighters=home?aiLivingArmy(g,t).filter(u=>dist(u,home)<800).length:0;
  const defenseEmergency=nearThreat||routedRecently||homeFighters<(policy.localGuard||3)-1;
  // An immediate defense should not wait for a luxury technology purchase.
  const safety=harv===0?0:harv===1?140:Math.round(180+(policy.defenders||2)*40);
  const float=harv>=3?620:harv>=2?500:250;
  const planned=Math.round((nearThreat?Math.min(cost+Math.round(safety/2),400):Math.max(float,cost+safety))*(policy.reserveFactor??1));
  const combatIndustry=built('barracks')&&built('factory')&&harv>=2;
  const vital=goal==='generator'||goal==='barracks'||goal==='factory'||goal==='mcv';
  // Periodic savings windows finance strategic technology; outside the window
  // the AI converts actual ore income into a continuous flow of combat units.
  const investmentWindow=Boolean(goal)&&!vital&&g.elapsed>115&&(g.elapsed%112)>83;
  let reserve=planned;
  if(combatIndustry&&!vital&&!investmentWindow)reserve=Math.min(planned,harv>=3?345:280);
  if(defenseEmergency&&combatIndustry)reserve=Math.min(reserve,nearThreat?95:190);
  // Before contact, retain only a small liquidity buffer once the essential
  // infantry AND vehicle industry exists. Never starve the first Factory. Under observed pressure, all credits
  // not committed to an existing build job may buy actual paid defenders.
  const readyIndustry=built('barracks')&&built('generator')&&!power.low;
  // Field the first paid infantry screen before saving every credit for the
  // first War Factory. Cap the burst: once enough fighters are alive or queued,
  // resume saving for vehicles. This applies only to actually exposed starts,
  // never from peeking through fog at hidden enemies.
  const openingFighters=aiLivingArmy(g,t).length+owned.reduce((n,b)=>
    n+(b.queue||[]).filter(q=>UNITS[q.type]?.damage>0).length,0);
  const openingTarget=Math.max(6,policy.openingRifles||((policy.localGuard||3)+4));
  const openingMobilization=Boolean(homeExposed&&readyIndustry&&!built('factory')&&
    g.elapsed<82&&openingFighters<openingTarget);
  if(openingMobilization)reserve=0;
  if(readyIndustry&&built('factory')&&homeExposed)reserve=Math.min(reserve,65);
  if(readyIndustry&&activePressure)reserve=0;
  return {goal:goal||'reserve',reserve,nearThreat,harvesters:harv,investmentWindow,
    defenseEmergency: defenseEmergency||activePressure,homeFighters,
    activePressure,homeExposed,openingMobilization,openingTarget,openingFighters};
}
}

export { StrategicBudgetPlanner };
