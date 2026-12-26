/** Symmetric weapon/target multipliers, shared by all difficulty levels. */
class CombatRules {
  effectiveness(attacker,target,targetKind) {
      const armor=['tank','siege','mcv','harvester'].includes(target);
      const infantry=['ranger','rocket','shock'].includes(target);
      const light=target==='scout';
      const structure=targetKind==='building';
      if(attacker==='ranger')return armor?.70:infantry?1.08:1;
      if(attacker==='rocket')return armor?1.55:infantry?.78:structure?1.08:1;
      if(attacker==='scout')return infantry?1.35:armor?.66:1;
      if(attacker==='tank')return light?1.18:armor?1.08:infantry?.88:1;
      if(attacker==='shock')return armor?1.36:structure?.95:1.06;
      if(attacker==='siege')return structure?1.50:infantry?.68:armor?1.1:1;
      return 1;
  }
}

export { CombatRules };
