/** Sparse, authoritative alerts on confirmed damage, with geographic cooldown.
 * An alert contains only the location of one's own damaged entity: no fog leaks.
 */
class CombatAlertSystem {
  constructor({cooldown=2.6,radius=170,retention=6,max=18}={}) {
    this.cooldown=cooldown;this.radius=radius;this.retention=retention;this.max=max;
  }
  init(game) {game.attackAlerts=[];game.attackAlertId=0;}
  prune(game){
    game.attackAlerts=game.attackAlerts.filter(a=>game.elapsed-a.at<=this.retention).slice(-this.max);
  }
  hit(game,victim,damage){
    if(!(damage>0)||!victim||!Number.isFinite(victim.x)||!Number.isFinite(victim.y))return false;
    const nearby=game.attackAlerts.some(a=>a.team===victim.team&&game.elapsed-a.at<this.cooldown&&Math.hypot(a.x-victim.x,a.y-victim.y)<this.radius);
    if(nearby)return false;
    game.attackAlerts.push({id:++game.attackAlertId,team:victim.team,x:Math.round(victim.x),y:Math.round(victim.y),at:game.elapsed});
    this.prune(game);
    return true;
  }
}

export { CombatAlertSystem };
