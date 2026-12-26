/** Water-aware A* grid and safe route simplifier. No DOM or rendering dependencies. */
class NavigationSystem {
  constructor(terrain,width=3600,height=2325) {
    const W=width,H=height;
    const onWater=(x,y)=>terrain.onWater(x,y);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    function unitTouchesWater(x,y,r){
     if(onWater(x,y))return true;
     // Keep the hull/wheels out of water too, not just the unit's centre.
     const inset=Math.min(r*.70,20);
     return onWater(x+inset,y)||onWater(x-inset,y)||onWater(x,y+inset)||onWater(x,y-inset);
    }
    const PATH_CLEARANCE=28;
    function drySegment(a,b){const d=dist(a,b),n=Math.ceil(d/17);for(let i=0;i<=n;i++){const v=i/Math.max(1,n),x=a.x+(b.x-a.x)*v,y=a.y+(b.y-a.y)*v;if(unitTouchesWater(x,y,PATH_CLEARANCE))return false;}return true;}
    const NAV_STEP=50,NAV_C=Math.floor(W/NAV_STEP),NAV_R=Math.floor(H/NAV_STEP);
    function navPoint(index){return {x:(index%NAV_C+.5)*NAV_STEP,y:(Math.floor(index/NAV_C)+.5)*NAV_STEP};}
    // Grid coordinates and water-only edge feasibility are map-static. Never
    // cache building occupancy, danger or territory across route requests.
    const grid=Array.from({length:NAV_C*NAV_R},(_,i)=>navPoint(i));
    let navDry=grid.map(p=>!unitTouchesWater(p.x,p.y,PATH_CLEARANCE));
    let edgeDry=new Uint8Array(grid.length*9);
    function closestDryIndex(p,options=null){
      // Nearest rectangular grid point is analytically known; ties choose
      // the smaller row/column, identical to the former ascending scan.
      // If water/occupancy rejects it, retain the exact general search.
      if(Number.isFinite(p.x)&&Number.isFinite(p.y)){
        const x=Math.max(0,Math.min(NAV_C-1,Math.ceil(p.x/NAV_STEP)-1));
        const y=Math.max(0,Math.min(NAV_R-1,Math.ceil(p.y/NAV_STEP)-1));
        const i=y*NAV_C+x,q=grid[i];
        if(navDry[i]&&(!options?.blocked||!options.blocked(q.x,q.y)))return i;
      }
      let best=-1,score=Infinity;
      for(let i=0;i<navDry.length;i++)if(navDry[i]){
        const q=grid[i],d=(q.x-p.x)**2+(q.y-p.y)**2;
        // A farther node cannot replace the best valid node. Test expensive
        // dynamic building occupancy only for a strictly better candidate.
        if(d<score&&(!options?.blocked||!options.blocked(q.x,q.y))){best=i;score=d;}
      }
      return best;
    }
    function dryGridEdge(cur,ni,dx,dy){
      const slot=cur*9+(dy+1)*3+dx+1;
      if(!edgeDry[slot])edgeDry[slot]=drySegment(grid[cur],grid[ni])?1:2;
      return edgeDry[slot]===1;
    }
    function routeClear(a,b,options){
     if(!drySegment(a,b)||options?.validStep&&!options.validStep(a,b))return false;
     if(!options)return true;
     const samples=Math.max(1,Math.ceil(dist(a,b)/18));
     for(let i=0;i<=samples;i++){
      const t=i/samples,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
      if(options.allowed&&!options.allowed(x,y))return false;
      if(options.blocked&&options.blocked(x,y))return false;
      // A route through gunfire is not an acceptable automatic mining route.
      if(options.danger&&options.danger(x,y)>0)return false;
     }
     return true;
    }
    function findRoute(start,end,options=null){
     const destination=onWater(end.x,end.y)?navPoint(closestDryIndex(end,options)):end;
     if(routeClear(start,destination,options))return [destination];
     const begin=closestDryIndex(start,options),goal=closestDryIndex(destination,options);
     if(begin<0||goal<0)return [];
     if(options&&!routeClear(destination,destination,options))return [];
     const gScore=new Float64Array(navDry.length).fill(Infinity),prev=new Int32Array(navDry.length).fill(-1),closed=new Uint8Array(navDry.length);
     // These predicates are snapshots of a synchronous route request. Cache
     // grid results only when the caller explicitly certifies purity. Never
     // reuse a cached dynamic result in another route request or simplify
     // continuous segments with approximate grid masks.
     const cacheable=options?.cacheGridPredicates===true;
     // Only the synchronous worker action explicitly supplies a shared scope.
     // A normal route request still owns its own caches. Never share across a
     // terrain refresh (the navDry identity changes), radius, or action.
     const supplied=cacheable?options.gridCacheScope:null;
     const scope=supplied?(supplied.grid===navDry&&supplied.radius===options.radius?supplied:
       Object.assign(supplied,{grid:navDry,radius:options.radius,blocked:null,allowed:null,edges:null,failed:new Map()})):null;
     const blockedCache=cacheable&&options.blocked?(scope?(scope.blocked||=new Uint8Array(navDry.length)):new Uint8Array(navDry.length)):null;
     const allowedCache=cacheable&&(options.allowed||options.danger)?(scope?(scope.allowed||=new Uint8Array(navDry.length)):new Uint8Array(navDry.length)):null;
     const stepCache=scope&&options.validStep?(scope.edges||=new Uint8Array(navDry.length*9)):null;
     // A failed exhaustive search already proved which grid nodes can be
     // reached from this begin node under these exact directed predicates.
     // Only skip another proven failure; successful paths retain the original
     // A* ordering, costs and tie breaking. Continuous direct routes above
     // are always tested first, even if the grid search previously failed.
     const explored=scope?.failed.get(begin);
     if(explored&&!explored[goal])return [];
     function validGridStep(cur,ni,dx,dy){
       if(!options?.validStep)return true;
       if(!stepCache)return options.validStep(grid[cur],grid[ni]);
       const slot=cur*9+(dy+1)*3+dx+1;
       if(!stepCache[slot])stepCache[slot]=options.validStep(grid[cur],grid[ni])?1:2;
       return stepCache[slot]===1;
     }
     const blocked=i=>{
       if(!options?.blocked)return false;
       if(blockedCache?.[i])return blockedCache[i]===2;
       const q=grid[i],value=options.blocked(q.x,q.y);
       if(blockedCache)blockedCache[i]=value?2:1;
       return value;
     };
     const permitted=i=>{
       if(!options)return true;
       if(allowedCache?.[i])return allowedCache[i]===1;
       const q=grid[i],value=(!options.allowed||options.allowed(q.x,q.y))&&(!options.danger||!(options.danger(q.x,q.y)>0));
       if(allowedCache)allowedCache[i]=value?1:2;
       return value;
     };
     const heap=[];
     function push(k,score){heap.push([score,k]);let i=heap.length-1;while(i>0){const parent=(i-1)>>1;if(heap[parent][0]<=score)break;heap[i]=heap[parent];i=parent;}heap[i]=[score,k];}
     function pop(){const item=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=last[0])break;heap[i]=heap[c];i=c;}heap[i]=last;}return item[1];}
     gScore[begin]=0;push(begin,0);let found=false;
     while(heap.length){const cur=pop();if(closed[cur])continue;closed[cur]=1;if(cur===goal){found=true;break;}
      const x=cur%NAV_C,y=Math.floor(cur/NAV_C);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
       if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=NAV_C||ny>=NAV_R)continue;
       const ni=ny*NAV_C+nx;if(!navDry[ni]||closed[ni]||blocked(ni))continue;
       if(dx&&dy&&(!navDry[y*NAV_C+nx]||!navDry[ny*NAV_C+x]||
         (blocked(y*NAV_C+nx)||blocked(ny*NAV_C+x))))continue;
       // The first step may originate in a threatened area: allow escape to a safe cell.
       if(!permitted(ni))continue;
       if(!dryGridEdge(cur,ni,dx,dy)||!validGridStep(cur,ni,dx,dy))continue;
       const tentative=gScore[cur]+(dx&&dy?Math.SQRT2:1);
       if(tentative<gScore[ni]){prev[ni]=cur;gScore[ni]=tentative;
         const heuristic=Math.hypot(nx-goal%NAV_C,ny-Math.floor(goal/NAV_C));push(ni,tentative+heuristic);
       }
      }
     }
     if(!found){if(scope)scope.failed.set(begin,closed);return [];}
     const path=[];let ix=goal;
     while(ix!==-1&&ix!==begin){path.push(navPoint(ix));ix=prev[ix];}
     path.reverse();if(!onWater(destination.x,destination.y))path.push(destination);
     const simple=[];let anchor=start,i=0;
     while(i<path.length){let far=i;for(let j=i+1;j<path.length;j++){
        if(routeClear(anchor,path[j],options))far=j;else break;
       }
       simple.push(path[far]);anchor=path[far];i=far+1;
     }
     return simple;
    }
    
    this.findRoute=findRoute;
    this.routeClear=routeClear;
    this.drySegment=drySegment;
    this.unitTouchesWater=unitTouchesWater;
    this.refresh=()=>{navDry=grid.map(p=>!unitTouchesWater(p.x,p.y,PATH_CLEARANCE));edgeDry=new Uint8Array(grid.length*9);};
  }
}

export { NavigationSystem };
