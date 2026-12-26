/** Places ordinary paid base defenses on an outward interception arc.
 * Uses only completed friendly structures and a legitimately observed threat,
 * or public spawn coordinates; no hidden enemy entities or free construction.
 */
class DefensePerimeterPlanner {
  choose({g,t,type,owned,hq,approach,valid,expanded=false,coverageAware=false}) {
    if(!hq||!approach||!['bunker','turret'].includes(type))return null;
    const angle=Math.atan2(approach.y-hq.y,approach.x-hq.x);
    const radii=type==='bunker'?[235,270,205,300,330]:[285,315,255,335,220];
    const offsets=[0,-.28,.28,-.55,.55,-.83,.83,-1.1,1.1,-1.45,1.45,-1.85,1.85,-2.3,2.3,Math.PI];
    const critical=owned.filter(e=>e.hp>0&&['hq','refinery','factory','barracks'].includes(e.type));
    const traffic=owned.filter(e=>e.hp>0&&['refinery','factory','barracks'].includes(e.type));
    const candidates=[];
    for(const radius of radii)for(const offset of offsets){
      const x=Math.round(hq.x+radius*Math.cos(angle+offset));
      const y=Math.round(hq.y+radius*Math.sin(angle+offset));
      // Do not block refinery docks or the spawn corridors of production sites.
      if(traffic.some(e=>Math.hypot(x-e.x,y-e.y)<e.r+85))continue;
      if(!valid(x,y))continue;
      const nearest=Math.min(...critical.map(e=>Math.hypot(x-e.x,y-e.y)));
      // Keep the defense close enough to intercept attackers before they enter.
      if(nearest>330)continue;
      const facing=Math.cos(offset);
      let score=4*facing+radius/240+Math.min(1,nearest/165);
      if(expanded){
        const existing=owned.filter(e=>e.hp>0&&['bunker','turret'].includes(e.type));
        const coverage=critical.reduce((sum,e)=>{
          const d=Math.hypot(x-e.x,y-e.y);
          const defended=existing.some(b=>Math.hypot(b.x-e.x,b.y-e.y)<(b.type==='turret'?300:225));
          return sum+Math.max(0,1-d/330)*(defended?.5:2);
        },0);
        const separation=Math.min(240,...existing.map(e=>Math.hypot(x-e.x,y-e.y)));
        score+=coverage*2+separation/100;
        if(coverageAware){
          const range=type==='turret'?300:225;
          // Cover the outer attack approach to each actual asset; favor
          // mutual fire support, not two weapons on top of each other.
          const sectors=critical.map(e=>{const d=Math.max(1,Math.hypot(approach.x-e.x,approach.y-e.y));return {x:e.x+(approach.x-e.x)/d*(e.r+65),y:e.y+(approach.y-e.y)/d*(e.r+65)};});
          for(const p of sectors){const d=Math.hypot(p.x-x,p.y-y);if(d>range)continue;
            const cover=existing.filter(b=>Math.hypot(b.x-p.x,b.y-p.y)<(b.type==='turret'?300:225)).length;
            score+=cover===0?5:cover===1?2:0;
          }
          if(existing.some(b=>Math.hypot(b.x-x,b.y-y)<range+(b.type==='turret'?300:225)-75))score+=2;
        }
      }
      candidates.push({x,y,score});
    }
    candidates.sort((a,b)=>b.score-a.score);
    return candidates[0]||null;
  }
}

export { DefensePerimeterPlanner };
