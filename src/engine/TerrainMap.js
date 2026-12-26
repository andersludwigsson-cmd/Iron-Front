/** Authoritative collision terrain, shared by movement and fog-aware navigation. */
class TerrainMap {
  constructor(scale=1.5) {
    const MAP_SCALE=scale;
    const RIVER=[];
    function riverCurve(p0,p1,p2,p3){for(let i=0;i<=44;i++){const t=i/44,z=1-t;RIVER.push({x:z*z*z*p0[0]+3*z*z*t*p1[0]+3*z*t*t*p2[0]+t*t*t*p3[0],y:z*z*z*p0[1]+3*z*z*t*p1[1]+3*z*t*t*p2[1]+t*t*t*p3[1]});}}
    riverCurve([1090,-70],[1210,280],[1020,460],[1255,752]);
    riverCurve([1255,752],[1465,1000],[1190,1260],[1350,1625]);
    RIVER.push({x:1520,y:1625});
    riverCurve([1520,1625],[1410,1270],[1660,950],[1430,728]);
    riverCurve([1430,728],[1260,500],[1420,235],[1240,-70]);
    // Single authoritative terrain geometry for BOTH navigation and rendering.
    // All landmarks are specified in original (2400 x 1550) map coordinates;
    // map/world coordinates are MAP_SCALE times larger.
    const minX=Math.min(...RIVER.map(p=>p.x)),maxX=Math.max(...RIVER.map(p=>p.x));
    const minY=Math.min(...RIVER.map(p=>p.y)),maxY=Math.max(...RIVER.map(p=>p.y));
    // A horizontal ray can intersect only edges spanning its y coordinate.
    // Precompute exact half-open bands, retaining original polygon edge order
    // and the original intersection expression (no coordinate approximation).
    const levels=[...new Set(RIVER.map(p=>p.y))].sort((a,b)=>a-b);
    const edges=RIVER.map((a,i)=>({a,b:RIVER[(i+RIVER.length-1)%RIVER.length]}));
    const bands=levels.map(y=>edges.filter(({a,b})=>(a.y>y)!==(b.y>y)));
    function riverContainsBase(x,y){
     if(x<minX||x>maxX||y<minY||y>maxY||!Number.isFinite(y))return false;
     let lo=0,hi=levels.length-1;
     while(lo<hi){const mid=(lo+hi+1)>>1;if(levels[mid]<=y)lo=mid;else hi=mid-1;}
     let inside=false;
     for(const {a,b} of bands[lo])if(x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
     return inside;
    }
    function waterAt(x,y,mapId){
     if(mapId==='drylands')return false;
     const bx=x/MAP_SCALE,by=y/MAP_SCALE;
     // Decks span the water at the main crossing and at Twin Crossing's upper bridge.
     if(by>=718&&by<=818&&bx>=980&&bx<=1580)return false;
     if(mapId==='twin'&&by>=340&&by<=425&&bx>=980&&bx<=1530)return false;
     return riverContainsBase(bx,by);
    }
    this.waterAt=waterAt;
    this.activeMap='fracture';
  }
  setMap(mapId) { this.activeMap=mapId; }
  onWater(x,y) { return this.waterAt(x,y,this.activeMap); }
}

export { TerrainMap };
