/** Fair follow-up after a genuinely observed infantry flood. A CPU may move a
 * paid, spare squad toward a public enemy start or the LAST OBSERVED position
 * of enemy production/economy. It never reads hidden current unit locations.
 * All attack orders and damage are executed by the ordinary RTS engine. */
class CounterPressureDoctrine {
  constructor({dist,hostile}) {this.dist=dist;this.hostile=hostile;}
  plan(game,team,{home,defenders,nearby,army,recentThreat,policy}) {
    if(game.unitSeparationEnabled===false||game.mode!=='solo'||recentThreat)return null;
    const s=game.aiState[team],now=game.elapsed,report=s.infantryAggressor;
    if(!report||!Number.isInteger(report.team)||!this.hostile(game,team,report.team))return null;
    if(game.eliminatedTeams?.[report.team])return null; // Elimination is public, not hidden map vision.
    // Keep normal 2v2 coalition plans intact. This counter applies to independent opponents in 1v1 or FFA.
    if(game.alliances.filter(a=>a===game.alliances[team]).length!==1)return null;
    if(now-report.at<28||now-report.at>165||now<(s.nextCounterPressure||0))return null;
    if(now<(s.homeAlertUntil||0))return null;
    // Ordinary quiet garrisons often consist of three paid units. Keep a
    // fourth when the army is large enough; do not block all opportunities.
    const guardNeeded=army.length>=16?4:3;
    if(army.length<guardNeeded+4||defenders.filter(u=>this.dist(u,home)<800).length<guardNeeded)return null;
    const ready=nearby.filter(u=>u.hp>0&&!(u.order?.reaction&&u.order.reactUntil>now));
    if(ready.length<4)return null;
    const spawn=game.spawns[report.team];
    if(!spawn)return null;
    // Only previously seen static targets, with their recorded (possibly
    // outdated) positions. No consultation of actual fogged structures.
    const priority={refinery:5,factory:4,barracks:3,hq:2};
    const seen=Object.values(s.intel?.contacts||{}).filter(c=>c.team===report.team&&
      c.kind==='building'&&priority[c.type]&&now-c.lastSeen<80)
      .sort((a,b)=>priority[b.type]-priority[a.type]||b.lastSeen-a.lastSeen);
    const target=seen[0];
    return {team:report.team,x:target?.x??spawn[0],y:target?.y??spawn[1],
      id:null,source:target?'observedStructure':'publicSpawn',
      units:Math.min(6,ready.length)};
  }
}

export { CounterPressureDoctrine };
