/** Deterministic, role-aware formation slots for explicit movement and attacks.
 * Orders use simulation coordinates; no fake render offsets or unit pushing.
 */
class FormationSystem {
  constructor({width,height,units}) { this.width=width;this.height=height;this.defs=units;this.nextId=1; }
  assign(members,point,mode='move',target=null){
    const troops=members.filter(u=>u.hp>0&&u.kind==='unit'&& (mode!=='attackmove'||this.defs[u.type].damage>0));
    if(!troops.length)return;
    const center={x:troops.reduce((n,u)=>n+u.x,0)/troops.length,y:troops.reduce((n,u)=>n+u.y,0)/troops.length};
    const a=Math.atan2(point.y-center.y,point.x-center.x),forward={x:Math.cos(a),y:Math.sin(a)},side={x:-forward.y,y:forward.x};
    // Front: armor/scouts. Back: rockets, shock and siege. Unarmed units only on
    // explicit moves; their own independent hauling logic is otherwise untouched.
    const priority={tank:0,scout:1,mcv:2,harvester:3,ranger:4,shock:5,rocket:6,siege:7};
    const ordered=[...troops].sort((u,v)=>(priority[u.type]??9)-(priority[v.type]??9)||u.id-v.id);
    const cols=Math.min(5,Math.max(1,Math.ceil(Math.sqrt(ordered.length*1.45))));
    const rows=Math.ceil(ordered.length/cols);
    const widest=Math.max(...ordered.map(u=>u.r));
    const pitch=Math.max(45,widest*2+13);
    const groupSpeed=Math.min(...ordered.map(u=>this.defs[u.type].speed));
    const id=this.nextId++;
    for(let i=0;i<ordered.length;i++){
      const u=ordered[i],row=Math.floor(i/cols),col=i%cols;
      const rowCount=Math.min(cols,ordered.length-row*cols);
      const lateral=(col-(rowCount-1)/2)*pitch;
      const depth=(row-(rows-1)/2)*pitch;
      const x=Math.min(this.width-u.r-12,Math.max(u.r+12,point.x+side.x*lateral-forward.x*depth));
      const y=Math.min(this.height-u.r-12,Math.max(u.r+12,point.y+side.y*lateral-forward.y*depth));
      u.order=mode==='attack'&&target ? {type:'attack',targetId:target.id,formationId:id,slot:i,formationSpeed:groupSpeed}
        : {type:mode,x,y,formationId:id,slot:i,formationSpeed:groupSpeed};
      u.nav=null;
    }
  }
}

export { FormationSystem };
