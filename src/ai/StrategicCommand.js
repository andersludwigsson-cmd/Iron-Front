/** Single arbitration point for investment advice and queue funding.
 * v2.4.50 deliberately retains the v49 priority order. Policies propose;
 * this class selects; the engine executes existing paid, validated commands.
 * Inputs contain only own assets/observed threat summaries, not enemy entities.
 */
class StrategicCommand {
  static investments({expansion,technology,armor,workers,criticalThreat}) {
    const pick=(source,reason)=>({expansion:source==='economy'?expansion:null,
      technology:source==='technology'?technology:null,armor:source==='armor'?armor:null,source,reason});
    if(criticalThreat)return pick(expansion?'economy':null,'home-emergency');
    if(expansion&&workers<6&&['harvester','refinery','generator'].includes(expansion.type))return pick('economy','workforce-floor');
    if(technology?.kind==='building')return pick('technology','tech-infrastructure');
    if(technology?.kind==='unit')return pick('technology','specialist');
    if(expansion&&workers<8&&['harvester','refinery'].includes(expansion.type)&&!armor)return pick('economy','workforce-expansion');
    if(armor&&workers>=4)return pick('armor','armor-quota');
    return pick(expansion?'economy':technology?'technology':armor?'armor':null,'remaining-priority');
  }
  /** One unpaid goal. Existing paid construction is not reserved again.
   * The actual ContinuousProductionPlanner still enforces the savings window.
   */
  static funding({buildIntent,hasBuildJob,technology,expansion,expansionFunded,armor,
      highCommand,workers,immediateDanger,emergency,restoreWorkforce,workerCount,
      factoryBuilt,workerCost,tankCost,armorFallback}) {
    let goal=!hasBuildJob?buildIntent:null;
    if(highCommand&&goal&&technology?.kind==='building'&&goal.type===technology.type&&workers>=6&&!immediateDanger)
      goal={...goal,critical:true,holdSeconds:20};
    if(!emergency){
      if(!goal&&expansion&&!expansionFunded&&expansion.kind==='unit')goal={...expansion,producer:'factory'};
      if(!goal&&technology?.kind==='unit')goal={...technology,critical:highCommand&&workers>=4,...(highCommand&&workers>=4?{holdSeconds:12}:{})};
      if(!goal&&armor)goal={...armor,kind:'unit',producer:'factory',critical:highCommand&&workers>=4,...(highCommand&&workers>=4?{holdSeconds:12}:{})};
      if(!goal&&restoreWorkforce&&workerCount<2&&factoryBuilt)goal={kind:'unit',type:'harvester',producer:'factory',cost:workerCost,critical:true};
      if(!goal&&armorFallback())goal={kind:'unit',type:'tank',producer:'factory',cost:tankCost};
    }else if(goal&&!['generator','barracks','refinery','bunker'].includes(goal.type))goal=null;
    return goal;
  }
  /** One observation per elapsed second, independent of Hard's input frequency.
   * Bounded categorical counters, not a per-tick log. This is diagnostic only:
   * sampled holds do NOT establish that an investment was wise or completed.
   */
  static observe(state,now,{proposals,decision,goal,hold,credits,forecast,focus}) {
    if(now<(state.commandNextSample||0))return;
    state.commandNextSample=Math.floor(now)+1;
    const stats=state.strategicCommandStats||={samples:0,proposed:{},selected:{},reasons:{},funding:{},activeHold:{}};
    const bump=(table,key)=>{table[key]=(table[key]||0)+1;};
    stats.samples++;
    for(const [source,plan] of Object.entries(proposals||{}))if(plan)bump(stats.proposed,source+':'+plan.type);
    bump(stats.selected,decision?.source?decision.source+':'+decision[decision.source==='economy'?'expansion':decision.source].type:'none');
    bump(stats.reasons,decision?.reason||'opening-or-legacy');
    if(goal)bump(stats.funding,goal.kind+':'+goal.type);
    if(hold&&now-hold.started<hold.limit)bump(stats.activeHold,hold.kind+':'+hold.type);
    stats.last={second:Math.floor(now),reason:decision?.reason||'opening-or-legacy',goal:goal?{kind:goal.kind,type:goal.type,cost:goal.cost}:null,
      hold:hold?{kind:hold.kind,type:hold.type,cost:hold.cost,started:hold.started,limit:hold.limit}:null,credits};
    if(forecast){stats.last.forecast={gross:forecast.gross,conservative:forecast.rate,demand:forecast.demand,remainingOre:forecast.remainingOre};stats.last.focus=focus;const f=stats.focus||={};bump(f,focus==null?'aggregate':String(focus));}
  }
}

export { StrategicCommand };
