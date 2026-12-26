import { AIPolicy } from "./AIPolicy.js";
/** Decision cadence only. The simulation owns production, cooldowns and construction. */
class DecisionPacing {
  static modern(g,policy){
    return !g.legacyEconomy&&g.unitSeparationEnabled!==false&&
      !(policy.tacticalRevision!=null&&policy.tacticalRevision<=45);
  }
  static rapid(g,policy){return this.modern(g,policy)&&policy.instantCommands===true;}
  static economyDelay(g,policy,random){
    if(this.rapid(g,policy))return 0; // next simulation tick, no random wait
    if(this.modern(g,policy)&&policy.decisionEconomy!=null)return policy.decisionEconomy+random()*policy.decisionJitter;
    return policy.economyInterval+random()*1.2;
  }
  static tacticsDelay(g,policy){
    return this.modern(g,policy)?policy.decisionTactics??policy.tacticInterval:policy.tacticInterval;
  }
  static queueDepth(g,policy){
    // One active job plus one (later two) paid reserve jobs. Avoid locking all
    // incoming credits into a long FIFO before an urgent counter or investment.
    return this.rapid(g,policy)?Math.min(policy.queueDepth,g.elapsed<(policy.expansionAfter||260)?2:3):
      AIPolicy.intelligence(g,policy,47)&&policy.sharedIntelligence?Math.min(policy.queueDepth,policy.paidBuffer):policy.queueDepth;
  }
}

export { DecisionPacing };
