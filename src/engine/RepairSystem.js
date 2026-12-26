/** Paid per-tick structure repair shared by humans and AI; deterministic without UI. */
class RepairSystem {
  constructor(BUILDINGS) {
    const REPAIR_COST_FRACTION=0.70, HQ_REPAIR_VALUE=1800;
    function repairCreditsPerHp(b){
     const d=BUILDINGS[b.type];
     return ((d.cost||HQ_REPAIR_VALUE)*REPAIR_COST_FRACTION)/d.hp;
    }
    function remainingRepairCost(b){return Math.ceil(Math.max(0,b.maxHp-b.hp)*repairCreditsPerHp(b));}
    function applyBuildingRepair(g,b,dt){
     if(!b.repairing||b.hp<=0||b.progress<1)return;
     const missing=b.maxHp-b.hp;
     if(missing<=0.0001){b.hp=b.maxHp;b.repairing=false;return;}
     const available=Math.max(0,g.credits[b.team]);
     const price=repairCreditsPerHp(b);
     const heal=Math.min(missing,Math.max(20,b.maxHp*.085)*dt,available/price);
     if(heal<=0)return; // No credits: pause until income arrives, never heal for free.
     g.credits[b.team]=Math.max(0,available-heal*price);
     const paid=heal*price;g.matchStats[b.team].repairSpent+=paid;g.matchStats[b.team].creditsSpent+=paid;
     g.matchStats[b.team].repairHpRestored+=heal;
     b.hp=Math.min(b.maxHp,b.hp+heal);
     if(b.hp>=b.maxHp-.0001){b.hp=b.maxHp;b.repairing=false;g.matchStats[b.team].repairsCompleted++;}
    }
    this.creditsPerHp=repairCreditsPerHp;
    this.remainingCost=remainingRepairCost;
    this.apply=applyBuildingRepair;
  }
}

export { RepairSystem };
