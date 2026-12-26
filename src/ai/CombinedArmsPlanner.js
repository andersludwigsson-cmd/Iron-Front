import { HighCommandDoctrine } from "./HighCommandDoctrine.js";
/** Advises a real-credit vehicle purchase once a sustainable screen is present.
 * No enemy roster access; caller supplies only the ordinary observed threat assessment.
 * A reservation is a decision, not a balance transfer or a production command.
 */
class CombinedArmsPlanner {
  constructor({UNITS,dist}){Object.assign(this,{UNITS,dist});}
  evaluate(g,t,owned,policy,assessment){
    if(g.legacyEconomy||g.unitSeparationEnabled===false||!assessment||
       g.elapsed<(policy.dynamicOpeningUntil||165))return null;
    const home=owned.find(b=>b.type==='hq'&&b.hp>0&&b.progress>=1);
    const factories=owned.filter(b=>b.type==='factory'&&b.hp>0&&b.progress>=1);
    if(!home||!factories.length)return null;
    const jobs=owned.flatMap(b=>b.queue||[]);
    const own=g.entities.filter(e=>e.team===t&&e.kind==='unit'&&e.hp>0);
    const workers=own.filter(e=>e.type==='harvester').length;
    if(workers<2)return null;
    const fighters=own.filter(e=>this.UNITS[e.type]?.damage>0);
    const local=fighters.filter(e=>this.dist(e,home)<800).length;
    const incoming=assessment.threats.filter(e=>e.kind==='unit'&&this.UNITS[e.type]?.damage>0).length;
    // Do not save while a seriously outnumbered base needs immediate defenders.
    const high=HighCommandDoctrine.operational(g,policy)&&workers>=4;
    const minimum=high?3:Math.max(3,policy.localGuard||3);
    if(fighters.length<minimum||((incoming>0||assessment.recentHit)&&local<minimum))return null;
    if(incoming>local+3)return null;
    // Respect the actual shared vehicle FIFO, not individual factory queues.
    const lane=factories.flatMap(b=>b.queue||[]);
    if(lane.length>=2)return null;
    if(policy.tacticalRevision===5402&&lane[0]&&['tank','siege'].includes(lane[0].type)&&lane[0].remaining>4)return null;
    const armor=e=>e.type==='tank'||e.type==='siege';
    const committed=fighters.filter(armor).length+jobs.filter(armor).length;
    const strength=fighters.length+jobs.filter(e=>this.UNITS[e.type]?.damage>0).length;
    const target=Math.max(high?2:1,Math.ceil(strength*(high?.32:(policy.combinedArmorShare||.20))));
    if(committed>=target)return null;
    return {type:'tank',cost:this.UNITS.tank.cost,committed,target};
  }
}

export { CombinedArmsPlanner };
