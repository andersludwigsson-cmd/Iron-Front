/** Shared power economy. No player, AI or difficulty-specific production multiplier. */
class EconomySystem {
  constructor(buildings) { this.buildings=buildings; }

  powerOf(g,t) {
    let supply=0,load=0;
    for(const e of g.entities){
      if(e.kind!=='building'||e.team!==t||e.hp<=0||e.progress<1)continue;
      const d=this.buildings[e.type];supply+=d.powerGen||0;load+=d.powerUse||0;
    }
    return {supply,load,low:supply<load};
  }

  /** Only a completed living friendly Refinery accepts ore in live games. */
  oreDepots(g,t,homeTerritory=()=>true) {
    return g.entities.filter(e=>e.team===t&&e.kind==='building'&&e.hp>0&&e.progress>=1&&
      (e.type==='refinery'||(g.legacyEconomy&&e.type==='hq'))&&homeTerritory(t,e.x,e.y));
  }

  powerRate(g,t) {return (this.powerOf(g,t).low ? 0.30 : 1);}
}

export { EconomySystem };
