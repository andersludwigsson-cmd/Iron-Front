/** Incoming-damage indication only on the minimap (never on the main battlefield).
 * Pure Canvas 2D; uses performance-relative animation, never a network request.
 */
class AttackAlertOverlay {
  constructor(){this.active=[];this.seen=new Set();}
  reset(){this.active=[];this.seen.clear();}
  ingest(alerts,team,now){
    for(const alert of alerts||[]){
      if(alert.team!==team||this.seen.has(alert.id))continue;
      this.seen.add(alert.id);
      this.active.push({id:alert.id,x:alert.x,y:alert.y,born:now});
    }
    this.active=this.active.filter(a=>now-a.born<2.15).slice(-12);
    if(this.seen.size>200)this.seen=new Set((alerts||[]).map(a=>a.id));
  }
  squares(now){
    const result=[];
    for(const a of this.active){
      for(let i=0;i<3;i++){
        const age=(now-a.born-i*.20)/1.08;
        if(age<0||age>1)continue;
        const ease=1-(1-age)*(1-age);
        result.push({x:a.x,y:a.y,halfSide:110-90*ease,alpha:(1-age)*.95,index:i});
      }
    }
    return result;
  }
  drawMinimap(ctx,now,sx,sy){
    ctx.save();ctx.strokeStyle='#ff8b70';ctx.lineWidth=1.5;
    for(const s of this.squares(now)){
      const half=Math.max(3,s.halfSide*Math.max(sx,sy)*.85);
      ctx.globalAlpha=s.alpha;
      ctx.strokeRect(s.x*sx-half,s.y*sy-half,half*2,half*2);
    }
    ctx.restore();
  }
}

export { AttackAlertOverlay };
