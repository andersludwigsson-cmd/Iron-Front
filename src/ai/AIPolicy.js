/** Same AI for all skill levels; only planning-quality parameters differ. */
class AIPolicy {
  // Shared command intelligence is independent of input cadence. Explicit
  // historical lower-tier profiles do not opt into the new policy.
  static intelligence(g,p,revision){
    return !g.legacyEconomy&&g.unitSeparationEnabled!==false&&
      (p?.instantCommands===true&&(p.tacticalRevision==null||p.tacticalRevision>=revision)||
       p?.sharedIntelligence===true&&(p.tacticalRevision==null||[56,57,58,59,60,61,68,6101].includes(p.tacticalRevision)));
  }
  static create() {
// Unified RTS AI. All difficulties run this exact state machine; the profile
// changes only decision quality and timing. No income/build-speed/vision cheats.
const AI_PROFILES={
  easy:  {economyInterval:6.2,tacticInterval:5.0,queueDepth:2,assemble:6,minimum:4,maxGather:125,
          memorySeconds:55,adaptation:.48,cohesion:.56,stagingTime:46,attackTime:125,defenders:1,targetAccuracy:.55,recoverRatio:.24,reserveFactor:1,garrisonFactor:1},
  normal:{economyInterval:4.0,tacticInterval:3.0,queueDepth:3,assemble:8,minimum:5,maxGather:150,
          memorySeconds:90,adaptation:.70,cohesion:.68,stagingTime:42,attackTime:150,defenders:2,targetAccuracy:.78,recoverRatio:.30,reserveFactor:1,garrisonFactor:1},
  hard:  {economyInterval:2.5,tacticInterval:1.8,queueDepth:4,assemble:10,minimum:6,maxGather:170,
          memorySeconds:115,adaptation:.90,cohesion:.80,stagingTime:42,attackTime:175,defenders:2,targetAccuracy:1.0,recoverRatio:.34,reserveFactor:1,garrisonFactor:1}
};
// Policy coefficients selected by reproducible self-play in AI Lab.
// No bonus income, attack damage, build speed, or fog-of-war knowledge.
// One shared AI engine, with calibrated decision quality per difficulty.
const TRAINED_HARD_POLICY = {"economyInterval":1.5,"tacticInterval":2.778,"queueDepth":4,"assemble":13,"minimum":7,"maxGather":187.087,"memorySeconds":115,"adaptation":0.983,"cohesion":0.85,"stagingTime":80.472,"attackTime":195,"defenders":1,"targetAccuracy":0.681,"recoverRatio":0.433,"reserveFactor":1.3,"garrisonFactor":1};
const TRAINING_REFERENCE_HARD = {
  economyInterval:2.5,tacticInterval:1.8,queueDepth:4,assemble:10,minimum:6,maxGather:170,
  memorySeconds:115,adaptation:.9,cohesion:.8,stagingTime:42,attackTime:175,
  defenders:2,targetAccuracy:1,recoverRatio:.34,reserveFactor:1,garrisonFactor:1
};
const PROFILE_RANGE = {economyInterval:[1.5,8.5],tacticInterval:[.9,7],queueDepth:[1,5],
  assemble:[4,15],minimum:[3,9],maxGather:[55,215],memorySeconds:[35,130],
  adaptation:[.25,1],cohesion:[.45,.95],stagingTime:[24,90],attackTime:[85,220],
  defenders:[0,4],targetAccuracy:[.4,1],recoverRatio:[.18,.48],reserveFactor:[.65,1.5],garrisonFactor:[.7,1.4]};
for(const [level,weight] of [['easy',.65],['normal',.85],['hard',1]]){
  const dst=AI_PROFILES[level];
  for(const [key,value] of Object.entries(TRAINED_HARD_POLICY)){
    const base=TRAINING_REFERENCE_HARD[key],range=PROFILE_RANGE[key];
    if(base==null||!range)continue;
    const adjusted=Math.max(range[0],Math.min(range[1],dst[key]+(value-base)*weight));
    dst[key]=['assemble','minimum','queueDepth','defenders'].includes(key)?Math.round(adjusted):Math.round(adjusted*1000)/1000;
  }
  dst.minimum=Math.min(dst.minimum,dst.assemble);
}
// v2.3.6: same tactical engine on every difficulty; the differences below are
// decision pacing and coordination, not production, damage, income or vision buffs.
const AI_PRESSURE_SETTINGS={
  easy:  {economyInterval:5.2,tacticInterval:4.0,queueDepth:2,assemble:6,minimum:4,maxGather:92,
          stagingTime:30,attackTime:195,defenders:1,reinforceBatch:3,reinforceInterval:32,pressureTarget:.45},
  normal:{economyInterval:3.0,tacticInterval:2.4,queueDepth:4,assemble:8,minimum:5,maxGather:88,
          stagingTime:25,attackTime:235,defenders:1,reinforceBatch:3,reinforceInterval:22,pressureTarget:.72},
  hard:  {economyInterval:1.35,tacticInterval:1.25,queueDepth:5,assemble:10,minimum:6,maxGather:76,
          stagingTime:20,attackTime:300,defenders:1,reinforceBatch:3,reinforceInterval:12,pressureTarget:1}
};
for(const [level,tuning] of Object.entries(AI_PRESSURE_SETTINGS))Object.assign(AI_PROFILES[level],tuning);
// v2.4: shared fair-play command doctrine. Values change decision quality, not
// statistics or sight. No CPU-only unit, income, health, attack or build multipliers.
const AI_DOCTRINE={
  easy:  {reserveShare:.23,guardCap:7,retreatThreshold:.66,collapseLoss:.51,
          counterWindow:9,assaultMargin:.72,raidInterval:155,microRate:.18,
          repairBelow:.50,localGuard:2,defenseRadius:675,dynamicOpeningUntil:110,dynamicOpeningTarget:6,dynamicOpeningGuard:4,technologyAfter:255,combinedArmorShare:.14},
  normal:{reserveShare:.29,guardCap:9,retreatThreshold:.93,collapseLoss:.39,
          counterWindow:17,assaultMargin:.95,raidInterval:98,microRate:.50,
          repairBelow:.68,localGuard:3,defenseRadius:810,dynamicOpeningUntil:135,dynamicOpeningTarget:9,dynamicOpeningGuard:6,technologyAfter:235,combinedArmorShare:.19},
  hard:  {reserveShare:.34,guardCap:12,retreatThreshold:1.08,collapseLoss:.31,
          counterWindow:26,assaultMargin:1.13,raidInterval:66,microRate:1,
          repairBelow:.82,localGuard:5,defenseRadius:980,exposedOpeningHold:101,exposedOpeningGuards:5,openingExposureDistance:3000,dynamicOpeningUntil:165,dynamicOpeningTarget:12,dynamicOpeningGuard:8,technologyAfter:220,combinedArmorShare:.25}
};
for(const level of Object.keys(AI_DOCTRINE))Object.assign(AI_PROFILES[level],AI_DOCTRINE[level]);
// v2.4.6: factory-first production and credit-funded armor quota; no stat buffs.
// Command cohesion: all skill levels use the same role-aware state machine.
// Only planning/decision settings differ, never production time or combat values.
const AI_COMMAND_SETTINGS={
 easy:{guardDiscipline:.80,tradeDamageTolerance:.28,reinforceUrgency:.85},
 normal:{guardDiscipline:.93,tradeDamageTolerance:.22,reinforceUrgency:1.00},
 hard:{guardDiscipline:1.00,tradeDamageTolerance:.16,reinforceUrgency:1.22,adaptiveFFA:true,adaptiveOffense:true,adaptiveExpansion:true,adaptiveWarfare:true,expansionAfter:260}
};
for(const level of Object.keys(AI_COMMAND_SETTINGS))Object.assign(AI_PROFILES[level],AI_COMMAND_SETTINGS[level]);
// v2.4.46: input latency is distinct from tactical commitment durations.
// Legacy and training revisions <=45 retain their original cadence.
Object.assign(AI_PROFILES.easy,{decisionEconomy:5.2,decisionJitter:.6,decisionTactics:4});
Object.assign(AI_PROFILES.normal,{decisionEconomy:2,decisionJitter:.8,decisionTactics:1.5});
Object.assign(AI_PROFILES.hard,{instantCommands:true,decisionEconomy:.05,decisionJitter:0,decisionTactics:.1});
// End selected policy.
    const shared={sharedIntelligence:true,adaptiveFFA:true,adaptiveOffense:true,adaptiveExpansion:true,adaptiveWarfare:true};
    Object.assign(AI_PROFILES.easy,shared,{expansionAfter:310,earlyExpansionAfter:290,offensiveRecovery:12,workerLimit:4,industryLimit:2,defenseLimit:3,paidBuffer:1,sustainedPushMinArmy:8,sustainedPushDelay:16,sustainedPushRatio:1.5,sustainedPushBatch:4});
    Object.assign(AI_PROFILES.normal,shared,{expansionAfter:260,earlyExpansionAfter:235,offensiveRecovery:6,workerLimit:7,industryLimit:3,defenseLimit:5,paidBuffer:2,sustainedPushMinArmy:6,sustainedPushDelay:12,sustainedPushRatio:1.35,sustainedPushBatch:3});
    return { AI_PROFILES, AI_DOCTRINE };
  }
}

export { AIPolicy };
