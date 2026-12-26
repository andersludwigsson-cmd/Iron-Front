/** Authoritative gameplay statistics; Defense Turret upgraded in v2.4.25. */
class RuleCatalog {
  static create() {
const BUILDINGS = {
  hq:       {name:'Command Core',hp:1900,cost:0,r:70,build:0,powerGen:130},
  refinery: {name:'Ore Refinery',hp:850,cost:750,r:49,build:9,powerUse:40},
  barracks: {name:'Barracks',hp:700,cost:480,r:43,build:7,powerUse:55},
  factory:  {name:'War Factory',hp:1050,cost:1050,r:58,build:13,powerUse:115},
  turret:   {name:'Defense Turret',hp:850,cost:650,r:30,build:9,range:300,damage:30,cooldown:0.7,powerUse:50},
  generator:{name:'Power Plant',hp:620,cost:450,r:37,build:8,powerGen:165},
  radar:    {name:'Radar Dome',hp:650,cost:720,r:43,build:11,powerUse:75,requires:'generator',sight:400},
  bunker:   {name:'Defense Bunker',hp:490,cost:390,r:32,build:7,range:225,damage:64,cooldown:.65,powerUse:0,sight:280},
  tech:     {name:'Tech Center',hp:850,cost:1450,r:49,build:17,powerUse:110,requires:'radar'},
  advanced:{name:'Advanced Power Plant',hp:940,cost:1100,r:44,build:16,powerGen:425,requires:'tech'}
};
const UNITS = {
  harvester:{name:'Harvester',hp:970,cost:500,r:17,speed:82,build:8,range:0,damage:0,cooldown:1},
  ranger:   {name:'Rifle Squad',hp:135,cost:160,r:11,speed:126,build:4,range:200,damage:16,cooldown:0.65},
  rocket:   {name:'Rocket Trooper',hp:125,cost:300,r:12,speed:104,build:6,range:275,damage:41,cooldown:1.65},
  scout:    {name:'Recon Buggy',hp:230,cost:360,r:16,speed:166,build:6,range:205,damage:20,cooldown:0.6},
  tank:     {name:'Battle Tank',hp:470,cost:620,r:21,speed:94,build:11,range:255,damage:66,cooldown:1.4},
  mcv:      {name:'Mobile Construction Vehicle',hp:920,cost:1450,r:29,speed:69,build:19,range:0,damage:0,cooldown:1},
  shock:    {name:'Shock Trooper',hp:215,cost:540,r:12,speed:114,build:9,range:215,damage:54,cooldown:1.0,requires:'tech',sight:295},
  siege:    {name:'Siege Walker',hp:790,cost:1380,r:27,speed:67,build:20,range:370,damage:135,cooldown:2.8,requires:'tech',sight:410}
};
const TRAINING = {barracks:['ranger','rocket','shock'],factory:['scout','tank','mcv','siege','harvester']};
    return { BUILDINGS, UNITS, TRAINING };
  }
}

export { RuleCatalog };
