/** The player-visible unit and building catalogue, distinct from engine stats. */
class ClientCatalog {
  static create() {
const WORLD={w:3600,h:2325}, COLORS=['#83ebe0','#f4ca73','#ff7c73','#bc9df7'];
const TEAM_NAMES=['AZURE COALITION','AMBER GUARD','CRIMSON DIRECTORATE','VIOLET UNION'];
const MAP_NAMES_UI={fracture:'FRACTURE BASIN',drylands:'IRON FLATS',twin:'TWIN CROSSING'};
const BUILDS={
  generator:{name:'Power Plant',cost:450,hot:'P',icon:'ϟ',desc:'+165 POWER · NO GRID',r:37},
  barracks:{name:'Barracks',cost:480,hot:'B',icon:'♜',desc:'INFANTRY · 55ϟ',r:43},
  factory:{name:'War Factory',cost:1050,hot:'F',icon:'▣',desc:'VEHICLES · 115ϟ',r:58},
  refinery:{name:'Ore Refinery',cost:750,hot:'R',icon:'◇',desc:'INCLUDES 1 HARVESTER · 40ϟ',r:49},
  turret:{name:'Defense Turret',cost:650,hot:'T',icon:'✣',desc:'DEFENSE · 50ϟ',r:30},
  bunker:{name:'Defense Bunker',cost:390,hot:'U',icon:'▤',desc:'4× RIFLE DAMAGE · NO POWER',r:32},
  radar:{name:'Radar Dome',cost:720,hot:'M',icon:'◎',desc:'FOG / FULL MAP WITH TECH · 75ϟ',r:43,requires:'generator'},
  tech:{name:'Tech Center',cost:1450,hot:'C',icon:'⬡',desc:'ADVANCED UNITS · 110ϟ',r:49,requires:'radar'},
  advanced:{name:'Advanced Power Plant',cost:1100,hot:'L',icon:'Ϟ',desc:'+425 POWER · TECH REQUIRED',r:44,requires:'tech'}
};
const UNITS={
  harvester:{name:'Harvester',cost:500,icon:'⬡',key:'H',from:'factory'},
  ranger:{name:'Rifle Squad',cost:160,icon:'♟',key:'1',from:'barracks'},
  rocket:{name:'Rocket Trooper',cost:300,icon:'➶',key:'2',from:'barracks'},
  scout:{name:'Recon Buggy',cost:360,icon:'▷',key:'3',from:'factory'},
  tank:{name:'Battle Tank',cost:620,icon:'⬢',key:'4',from:'factory'},
  mcv:{name:'Mobile Construction Vehicle',cost:1450,icon:'▰',key:'5',from:'factory'},
  shock:{name:'Shock Trooper',cost:540,icon:'ϟ',key:'6',from:'barracks',requires:'tech'},
  siege:{name:'Siege Walker',cost:1380,icon:'◈',key:'7',from:'factory',requires:'tech'}
};
    return { WORLD, COLORS, TEAM_NAMES, MAP_NAMES_UI, BUILDS, UNITS };
  }
}

export { ClientCatalog };
