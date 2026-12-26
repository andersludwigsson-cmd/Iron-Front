/** Navigable world geometry: only the 10%-diameter central cores of living
 * structures block unit traffic. Their art / selectable footprint may overlap
 * units; structure placement is separately kept intact.
 */
import { CoreCollisionSystem } from "./CoreCollisionSystem.js";
class BuildingNavigation {
  constructor({ width, height }) { this.width=width; this.height=height; this.cores=new CoreCollisionSystem(); }
  structures(game) { return game.entities.filter(e=>e.kind==='building' && e.hp>0); }
  blocked(buildings, radius, x, y) {
    const core=radius*.10;
    if(x<core+2||y<core+2||x>this.width-core-4||y>this.height-core-4)return true;
    return buildings.some(b=>(x-b.x)**2+(y-b.y)**2 < (this.cores.radius(b)+core+.12)**2);
  }
  segmentClear(buildings, radius, from, to) {
    const probe={r:radius};
    return !this.cores.blocker(probe,from,to,buildings);
  }
  routeOptions(game,unit,extras=null) {
    const buildings=this.structures(game), radius=unit.r;
    return {
      ...(extras||{}),
      blocked:(x,y)=>this.blocked(buildings,radius,x,y),
      buildings,radius,cacheGridPredicates:true,
      validStep:(a,b)=>this.segmentClear(buildings,radius,a,b)
    };
  }
  accessibleGoal(desired,options,unit,water) {
    if(!options.blocked(desired.x,desired.y)&&!water(desired.x,desired.y,unit.r))return desired;
    for(let radius=7;radius<=235;radius+=12){
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16, p={x:desired.x+radius*Math.cos(a),y:desired.y+radius*Math.sin(a)};
        if(!options.blocked(p.x,p.y)&&!water(p.x,p.y,unit.r))return p;
      }
    }
    return desired;
  }
}

export { BuildingNavigation };
