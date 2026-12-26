/** Entity-to-entity movement collision only: the *diameter* of each solid
 * center is 10% of that entity's configured diameter. Visual bodies may
 * overlap; attack ranges, selection, terrain clearance and structure placement
 * remain independent. No forces, pushing or post-hoc position corrections.
 */
class CoreCollisionSystem {
  constructor({ ratio=0.10 }={}) { this.ratio=ratio; }
  radius(entity) { return Math.max(0,Number(entity?.r)||0)*this.ratio; }
  clearance(a,b) { return this.radius(a)+this.radius(b)+0.12; }
  /** Return first entity whose SOLID CORE is crossed by the moving core. */
  blocker(unit,from,to,entities,kind=null) {
    const vx=to.x-from.x,vy=to.y-from.y,length2=vx*vx+vy*vy;
    let winner=null,first=Infinity;
    for(const e of entities){
      if(e===unit||e.hp<=0||(kind&&e.kind!==kind))continue;
      const limit=this.clearance(unit,e);
      const sx=from.x-e.x,sy=from.y-e.y,ex=to.x-e.x,ey=to.y-e.y;
      // Conservative segment bounding box; keep exact original narrow phase,
      // ordering and escape-from-overlap behavior for every possible collision.
      const bound=limit+1;
      if((sx>bound&&ex>bound)||(sx< -bound&&ex< -bound)||
         (sy>bound&&ey>bound)||(sy< -bound&&ey< -bound))continue;
      const start2=sx*sx+sy*sy,end2=ex*ex+ey*ey;
      // Older saves/spawn placements may begin inside a core. Permit ONLY an
      // outward step so they can escape, without permitting inward movement.
      if(start2<limit*limit){if(end2>=start2-0.00001)continue;}
      const t=length2?Math.max(0,Math.min(1,(-sx*vx-sy*vy)/length2)):0;
      const dx=sx+vx*t,dy=sy+vy*t;
      if(dx*dx+dy*dy<limit*limit&&t<first){winner=e;first=t;}
    }
    return winner;
  }
  /** A tiny one-time sidestep around an actually intersected center, never a
   * hull-wide traffic lane. Right-hand preference is deterministic. */
  bypass(unit,other,waypoint,others,validSegment,now){
    const dx=waypoint.x-unit.x,dy=waypoint.y-unit.y,length=Math.hypot(dx,dy);
    if(length<0.001)return null;
    const fx=dx/length,fy=dy/length,px=-fy,py=fx;
    const clearance=this.clearance(unit,other)+1.5;
    const lateral=(unit.x-other.x)*px+(unit.y-other.y)*py;
    for(const sign of [1,-1]){
      const lateralShift=sign*clearance-lateral;
      const shift={x:unit.x+px*lateralShift,y:unit.y+py*lateralShift};
      const pass={x:other.x+fx*(clearance+7),y:other.y+fy*(clearance+7)};
      pass.x+=px*sign*clearance;pass.y+=py*sign*clearance;
      if(!validSegment(unit,shift)||!validSegment(shift,pass))continue;
      if(this.blocker(unit,unit,shift,others,'unit'))continue;
      if(this.blocker(unit,shift,pass,others,'unit'))continue;
      return {phase:'shift',shift,pass,createdAt:now,expiresAt:now+3,
        goalX:waypoint.x,goalY:waypoint.y};
    }
    return null;
  }
}

export { CoreCollisionSystem };
