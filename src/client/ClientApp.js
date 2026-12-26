import { EmbeddedSoundBank } from "../audio/EmbeddedSoundBank.js";
import { SpatialAudioMixer } from "../audio/SpatialAudioMixer.js";
import { ClientCatalog } from "./ClientCatalog.js";
import { DesktopControls } from "./DesktopControls.js";
import { UnitFacing } from "./UnitFacing.js";
import { InfantryWeaponFacing } from "./InfantryWeaponFacing.js";
import { AttackAlertOverlay } from "./AttackAlertOverlay.js";

/** iPhone touch, Canvas renderer, HUD and Web Audio runtime. */
class ClientApp {
  static boot() {

'use strict';
// Iron Front: all presentation and controls run in a stock modern browser.
const $ = id => document.getElementById(id);
// iPhone/iPad installation: the Home Screen flow must be performed by the user in Safari.
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Offline edition: no installation prompt.
function showInstallGuide(show){
  $('installGuide').classList.toggle('hidden',!show);
  if(show) $('installCloseButton').focus();
  else $('installInfoButton').focus();
}
// Lobby fullscreen: keep the current match configuration intact.
const fullscreenButton=$('fullscreenButton'), fullscreenStatus=$('fullscreenStatus');
const fullscreenRoot=document.documentElement;
const fullscreenActive=()=>Boolean(document.fullscreenElement||document.webkitFullscreenElement);
function syncFullscreen(){
  const active=fullscreenActive();
  $('fullscreenLabel').textContent=active?'EXIT FULLSCREEN':'FULLSCREEN';
  fullscreenButton.setAttribute('aria-pressed',String(active));
}
function fullscreenMessage(message){fullscreenStatus.textContent=message;fullscreenStatus.hidden=!message;}
fullscreenButton.addEventListener('click',async()=>{
  fullscreenMessage('');
  try{
    const active=fullscreenActive();
    const target=active?document:fullscreenRoot;
    const action=active?(document.exitFullscreen||document.webkitExitFullscreen):(fullscreenRoot.requestFullscreen||fullscreenRoot.webkitRequestFullscreen);
    if(!action||(!active&&document.fullscreenEnabled===false&&!document.webkitFullscreenEnabled)){
      fullscreenMessage(isIOS?'For fullscreen on iPhone, open in Safari and use Add to Home Screen if available.':'Fullscreen is unavailable in this browser or viewer.');return;
    }
    await action.call(target);syncFullscreen();
  }catch{fullscreenMessage('Fullscreen is blocked by this browser or viewer.');}
});
document.addEventListener('fullscreenchange',syncFullscreen);
document.addEventListener('webkitfullscreenchange',syncFullscreen);
syncFullscreen();
$('installInfoButton').addEventListener('click',()=>showInstallGuide(true));
$('installCloseButton').addEventListener('click',()=>showInstallGuide(false));
$('installDoneButton').addEventListener('click',()=>showInstallGuide(false));
$('installGuide').addEventListener('click',e=>{if(e.target===$('installGuide'))showInstallGuide(false);});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('installGuide').classList.contains('hidden'))showInstallGuide(false);});
// Embedded offline sound effects: mixed with per-faction 2D positional audio. The samples are synthesized, not field recordings.
// Embedded compressed samples, created for this project; no external fetch or game assets.
const SFX = EmbeddedSoundBank.create();
const spatialAudioMixer=new SpatialAudioMixer();
let audioContext=null,audioOn=true,seenShotIds=new Set();
let soundBuffers=Object.create(null),soundReady=false,masterAudioNode=null,masterAudioGain=null;
let uiAudioBus=null,battleAudioBus=null,ambientAudioBus=null;
let activeVoices=0,lastHarvestAudio=0,soundSequence=0;
const soundStatus={recorded:new Set(),generated:new Set(),failed:[]};
const combatAudioEvents=[];
const SOUND_NAMES=['shot','cannon','rocket','laser','explode','explode-large','harvest','select','click','order','build','queue','complete','victory','defeat','sell','deploy','building-ready','unit-ready'];
const SOUND_VARIANTS={
 shot:['rifle-1','rifle-2','rifle-3'],
 cannon:['cannon-1','cannon-2'],
 rocket:['rocket-1','rocket-2'],
 laser:['laser-1','laser-2'],
 explode:['explode-1','explode-2'],
 'explode-large':['explode-large'],
 harvest:['harvest'],select:['select'],click:['ui-click-1','ui-click-2'],order:['order'],build:['build'],queue:['queue'],
 complete:['complete'],victory:['victory'],defeat:['defeat'],sell:['sell'],deploy:['deploy'],
 'building-ready':['building-ready'],'unit-ready':['unit-ready']
};
const sampleGroups=Object.create(null),importedNames=new Set();
let restoredFromDB=false;
function withSfxDB(callback){
 try{if(!window.indexedDB)return;const request=indexedDB.open('iron-front-recorded-sfx-v2',1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('clips'))request.result.createObjectStore('clips',{keyPath:'filename'});};
  request.onsuccess=()=>callback(request.result);
 }catch{}
}
function rememberSound(filename,name,data){
 withSfxDB(db=>{try{const tx=db.transaction('clips','readwrite');tx.objectStore('clips').put({filename,name,data});tx.oncomplete=()=>db.close();}catch{db.close();}});
}
function restoreSounds(){
 if(restoredFromDB||!audioContext)return;restoredFromDB=true;
 withSfxDB(db=>{try{
  const req=db.transaction('clips','readonly').objectStore('clips').getAll();
  req.onsuccess=()=>{for(const r of req.result||[]){
   if(importedNames.has(r.filename))continue;
   audioContext.decodeAudioData(r.data.slice(0)).then(buffer=>{
    if(importedNames.has(r.filename))return;
    (sampleGroups[r.name]||(sampleGroups[r.name]=[])).push(buffer);importedNames.add(r.filename);soundStatus.recorded.add(r.name);
   }).catch(()=>{});
  }db.close();};req.onerror=()=>db.close();
 }catch{db.close();}});
}
function initAudio(){
 if(!audioOn)return;
 try{
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  if(!audioContext){try{audioContext=new AC({latencyHint:'interactive'});}catch{audioContext=new AC();}}
  if(audioContext.state==='suspended'||audioContext.state==='interrupted')audioContext.resume().catch(()=>{});
  if(!masterAudioNode){
   masterAudioNode=audioContext.createDynamicsCompressor();
   masterAudioNode.threshold.value=-17;masterAudioNode.knee.value=15;masterAudioNode.ratio.value=3.2;
   masterAudioNode.attack.value=.004;masterAudioNode.release.value=.22;
   masterAudioGain=audioContext.createGain();masterAudioGain.gain.value=.82;
   masterAudioNode.connect(masterAudioGain);masterAudioGain.connect(audioContext.destination);
   uiAudioBus=audioContext.createGain();uiAudioBus.gain.value=.78;uiAudioBus.connect(masterAudioNode);
   battleAudioBus=audioContext.createGain();battleAudioBus.gain.value=.89;battleAudioBus.connect(masterAudioNode);
   ambientAudioBus=audioContext.createGain();ambientAudioBus.gain.value=.26;ambientAudioBus.connect(masterAudioNode);
  }
  restoreSounds();
  if(!soundReady){soundReady=true;
   for(const [name,b64] of Object.entries(SFX)){
    try{const bytes=atob(b64),arr=new Uint8Array(bytes.length);
     for(let i=0;i<bytes.length;i++)arr[i]=bytes.charCodeAt(i);
     audioContext.decodeAudioData(arr.buffer).then(buffer=>{
      soundBuffers[name]=buffer;soundStatus.generated.add(name);
     }).catch(()=>{soundStatus.failed.push(name);});
    }catch{soundStatus.failed.push(name);}
   }
  }
 }catch{}
}
// Unobtrusive local UI fallback while the first embedded clips finish decoding.
function playStartTick(){
 if(!audioContext||audioContext.state!=='running'||!uiAudioBus)return;
 try{const now=audioContext.currentTime,osc=audioContext.createOscillator(),gain=audioContext.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(740,now);osc.frequency.exponentialRampToValueAtTime(490,now+.065);
  gain.gain.setValueAtTime(.012,now);gain.gain.exponentialRampToValueAtTime(.001,now+.075);
  osc.connect(gain);gain.connect(uiAudioBus);osc.start(now);osc.stop(now+.08);
  osc.onended=()=>{try{osc.disconnect();gain.disconnect();}catch{}};
 }catch{}
}
function chooseSoundBuffer(name){
 const recorded=sampleGroups[name];
 if(recorded?.length)return {buffer:recorded[soundSequence++%recorded.length],source:'imported'};
 const list=SOUND_VARIANTS[name]||SOUND_VARIANTS.shot;
 const rotated=list[soundSequence++%list.length];
 const buffer=soundBuffers[rotated]||list.map(key=>soundBuffers[key]).find(Boolean);
 return {buffer,source:'original'};
}
function playSound(name,options={}){
 if(!audioOn||document.hidden)return false;
 initAudio();
 if(!audioContext)return false;
 if(audioContext.state!=='running'){
  // iOS Safari may interrupt Web Audio after foreground/background changes.
  if(options.ui&&!options.retry)audioContext.resume().then(()=>{if(audioOn)playSound(name,{...options,retry:true});}).catch(()=>{});
  return false;
 }
 const ui=options.ui??!['shot','cannon','rocket','laser','explode','explode-large','harvest'].includes(name);
 if(!ui&&activeVoices>=24)return false; // Never stops an existing voice or clips an active explosion.
 const {buffer,source}=chooseSoundBuffer(name);
 if(!buffer){if(ui)playStartTick();return false;}
 const base={shot:.39,cannon:.50,rocket:.35,laser:.29,explode:.48,'explode-large':.55,harvest:.28,
  select:.25,click:.29,order:.25,queue:.28,build:.36,complete:.36,
  'building-ready':.28,'unit-ready':.25,sell:.32,deploy:.38,victory:.45,defeat:.45}[name]||.30;
 const volume=Math.max(0,Math.min(1,Number(options.volume??1)));
 if(volume<.01)return false;
 try{
  const now=audioContext.currentTime;
  const src=audioContext.createBufferSource(),gain=audioContext.createGain();
  const pitch=source==='imported'?1:ui?1:(.965+((soundSequence%9)*.008));
  src.buffer=buffer;src.playbackRate.value=pitch;
  gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(base*volume,now+.003);
  src.connect(gain);
  let lowpass=null,tail=gain;
  if(!ui&&Number.isFinite(options.cutoff)&&typeof audioContext.createBiquadFilter==='function'){
   lowpass=audioContext.createBiquadFilter();lowpass.type='lowpass';lowpass.frequency.value=Math.max(950,Math.min(14000,options.cutoff));
   lowpass.Q.value=.55;tail.connect(lowpass);tail=lowpass;
  }
  // UI clicks stay centered. Every positional weapon is routed to true stereo.
  const spatial=!ui?spatialAudioMixer.route(audioContext,tail,options.pan):null;
  if(spatial)tail=spatial.tail;
  tail.connect(ui?uiAudioBus:name==='harvest'?ambientAudioBus:battleAudioBus);
  activeVoices++;
  src.onended=()=>{activeVoices=Math.max(0,activeVoices-1);
   try{src.disconnect();gain.disconnect();lowpass?.disconnect();for(const node of spatial?.nodes||[])node.disconnect();}catch{}
  };
  src.start(now);
  if(combatAudioEvents.length>=320)combatAudioEvents.shift();
  combatAudioEvents.push({name,team:options.side??null,pan:Number(options.pan??0),volume,
   cutoff:options.cutoff??null,source,duration:buffer.duration,when:now});
  return true;
 }catch{return false;}
}
// Gentle, non-spatial production confirmations; grouped completions share one chime.
const lastCompletionCue={building:-1e9,unit:-1e9};
function playProductionCue(kind){
 if(kind!=='building'&&kind!=='unit')return false;
 const now=performance.now();
 // A high throughput production line should not turn into a cascade of pings.
 const cooldown=kind==='building'?1700:1350;
 if(now-lastCompletionCue[kind]<cooldown)return false;
 if(kind==='unit'&&now-lastCompletionCue.building<320)return false;
 const ok=playSound(kind==='building'?'building-ready':'unit-ready',{ui:true,volume:.88});
 if(ok)lastCompletionCue[kind]=now;
 return ok;
}
function spatialMix(x,y,listener=cam,viewport=dimensions){
 return spatialAudioMixer.mix(x,y,listener,viewport);
}
function shotName(s){
 if(s.weapon==='explosion')return s.size==='large'?'explode-large':'explode';
 if(s.weapon==='sell'||s.weapon==='deploy')return s.weapon;
 if(s.weapon==='cannon')return 'cannon';
 if(s.weapon==='rocket')return 'rocket';
 if(s.weapon==='laser')return 'laser';
 return 'shot';
}
function playBattleAudio(shots){
 if(!shots?.length||!audioOn||document.hidden)return 0;
 const candidates=[];
 for(const s of shots){
  const name=shotName(s),sp=spatialMix(s.x,s.y);
  // Don't let distant battles dominate either stereo channel.
  if(sp.volume<.027)continue;
  const importance=name==='explode-large'?2.0:name==='explode'?1.4:name==='cannon'?1.25:name==='rocket'?1.13:1;
  candidates.push({name,s,...sp,score:sp.volume*importance});
 }
 // Select the loudest, most meaningful new events for this snapshot.
 // Already playing voices are never stopped; their tails finish naturally.
 candidates.sort((a,b)=>b.score-a.score);
 let played=0;const perKind=Object.create(null),limit=Math.min(9,candidates.length);
 for(const c of candidates){
  if(played>=limit)break;
  const n=perKind[c.name]||0,max=c.name==='shot'?4:c.name.startsWith('explode')?3:3;
  if(n>=max)continue;
  const strength=c.name==='explode-large'?1:1;
  if(playSound(c.name,{side:c.s.team,volume:c.volume*strength,pan:c.pan,cutoff:c.cutoff,ui:false})){
   perKind[c.name]=n+1;played++;
  }
 }
 return played;
}
function playNearbyHarvesters(){
 if(!scene||!audioOn||document.hidden)return;
 const now=performance.now();if(now-lastHarvestAudio<4200)return;
 const harvs=scene.entities.filter(e=>e.type==='harvester'&&e.harvestStatus==='HARVESTING'&&canDisplay(e));
 let best=null;
 for(const h of harvs){const sp=spatialMix(h.x,h.y);if(sp.volume>.21&&(!best||sp.volume>best.sp.volume))best={h,sp};}
 if(!best)return;
 lastHarvestAudio=now;
 playSound('harvest',{side:best.h.team,pan:best.sp.pan,volume:Math.min(.75,best.sp.volume*.55),cutoff:best.sp.cutoff,ui:false});
}
async function importSoundFiles(files){
 initAudio();if(!audioContext){toast('Audio unavailable in this browser','error');return;}
 let count=0;
 for(const f of Array.from(files||[])){
  const label=f.name.toLowerCase().replace(/\.[^.]+$/,'').replace(/[_-]/g,' ');
  let name=null;
  if(/large explosion|building explosion/.test(label))name='explode-large';
  else if(/hit|explos|destroy|detonat|impact|crash/.test(label))name='explode';
  else if(/cannon|artillery|howitzer|tank fire/.test(label))name='cannon';
  else if(/rocket|missile|launch|rpg/.test(label))name='rocket';
  else if(/laser|pulse|plasma|energy gun/.test(label))name='laser';
  else if(/rifle|gun|pistol|firearm|shot|smg|burst/.test(label))name='shot';
  else name=SOUND_NAMES.find(key=>new RegExp('(^|[ _])'+key+'([ _]|[0-9]|$)','i').test(label))||null;
  if(!name)continue;
  try{const raw=await f.arrayBuffer(),buffer=await audioContext.decodeAudioData(raw.slice(0));
   if(!sampleGroups[name])sampleGroups[name]=[];
   if(!importedNames.has(f.name)){sampleGroups[name].push(buffer);importedNames.add(f.name);count++;}
   soundStatus.recorded.add(name);
   if(raw.byteLength<12*1024*1024)rememberSound(f.name,name,raw);
  }catch{soundStatus.failed.push(f.name);}
 }
 toast(count?`Imported ${count} audio file${count===1?'':'s'}.`:'No matching audio filenames.',count?'ok':'error');
}
if(location.search.includes('iron_test=1')||location.protocol==='about:')
 window.__ironAudioTest={events:combatAudioEvents,playBattleAudio,playSound,playProductionCue,lastCompletionCue,spatialMix,shotName,
  initAudio,importSoundFiles,sampleGroups,soundStatus,SOUND_VARIANTS,available:()=>Object.keys(soundBuffers),active:()=>activeVoices};
$('soundImportButton').addEventListener('click',()=>{$('sfxFiles').click();});
$('sfxFiles').addEventListener('change',e=>{importSoundFiles(e.target.files);e.target.value='';});
$('soundButton').addEventListener('click',()=>{
 audioOn=!audioOn;$('soundButton').textContent=audioOn?'♫':'♪̸';
 $('soundButton').title=audioOn?'Mute audio':'Enable audio';
 $('soundButton').setAttribute('aria-label',$('soundButton').title);
 $('soundButton').setAttribute('aria-pressed',String(audioOn));
 if(audioOn){initAudio();playSound('select',{ui:true});}
});
// Safari can interrupt Web Audio after a call, screen lock, or app switch.
// Resume on a new user gesture without spawning duplicate AudioContexts.
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&audioOn&&audioContext)audioContext.resume().catch(()=>{});
});
window.addEventListener('pageshow',()=>{
 if(audioOn&&audioContext&&audioContext.state!=='running')audioContext.resume().catch(()=>{});
});
document.addEventListener('pointerdown',()=>{
 if(audioOn&&audioContext&&audioContext.state!=='running')audioContext.resume().catch(()=>{});
},{passive:true});

const field=$('field'),ctx=field.getContext('2d',{alpha:false}),mini=$('minimap'),mctx=mini.getContext('2d'),mobileMini=$('mobileMinimap'),mobileMctx=mobileMini.getContext('2d');
const { WORLD, COLORS, TEAM_NAMES, MAP_NAMES_UI, BUILDS, UNITS } = ClientCatalog.create();
const desktopControls=DesktopControls.create(BUILDS,UNITS);

const BUILD_ART=Object.create(null);
function buildArtwork(type){
 if(BUILD_ART[type])return BUILD_ART[type];
 const marks={
  generator:'<rect x="20" y="8" width="10" height="20" fill="#71848a"/><rect x="39" y="13" width="8" height="15" fill="#9aa8ab"/><path d="M24 8V3M43 13V7" stroke="#bad2c7" stroke-width="3"/>',
  advanced:'<rect x="15" y="5" width="9" height="21" fill="#8aa4a9"/><rect x="30" y="1" width="10" height="27" fill="#b7d4d0"/><rect x="46" y="7" width="9" height="19" fill="#8aa4a9"/>',
  factory:'<path d="M12 27h40v24H12Z" fill="#617983"/><rect x="17" y="34" width="31" height="13" fill="#142a38" stroke="#a7d1c5" stroke-width="2"/><path d="M20 38h26M20 43h26" stroke="#62978b" stroke-width="1"/>',
  barracks:'<path d="M17 17h30l8 16H9Z" fill="#798f87"/><rect x="13" y="33" width="38" height="19" fill="#334f5b"/><rect x="27" y="37" width="10" height="15" fill="#172d38" stroke="#b2d4b0" stroke-width="1"/>',
  refinery:'<ellipse cx="30" cy="26" rx="15" ry="8" fill="#a8a67c"/><path d="M15 26v20q15 14 30 0V26" fill="#6d7768"/><ellipse cx="30" cy="46" rx="15" ry="7" fill="#8f9b7d"/><rect x="45" y="24" width="10" height="23" fill="#bca470"/>',
  radar:'<path d="M30 42V17" stroke="#adc8c1" stroke-width="4"/><path d="M12 18q20 23 40-2" fill="none" stroke="#c3d9d0" stroke-width="5"/><circle cx="32" cy="17" r="5" fill="#fff2be"/>',
  tech:'<path d="M20 13h24l8 34H12Z" fill="#7d9b9f"/><rect x="25" y="18" width="14" height="27" fill="#233a4b"/><circle cx="32" cy="26" r="4" fill="#7dfce1"/><path d="M32 9V3" stroke="#c6e8d2" stroke-width="3"/>',
  bunker:'<path d="M10 35l11-15h26l9 15v12H10Z" fill="#8b917d"/><path d="M18 36h30v9H18Z" fill="#273a3d"/><path d="M12 52h40" stroke="#d0bb82" stroke-width="4"/>',
  turret:'<path d="M22 39V24h20v15" fill="#7399a0"/><path d="M32 30L53 10" stroke="#d1dac6" stroke-width="6"/><circle cx="32" cy="30" r="10" fill="#536c78"/>'
 };
 const xml=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M6 36 32 21 58 36 32 54Z" fill="#1a333c" stroke="#72988d" stroke-width="2"/><path d="M11 33 32 20 53 33 32 46Z" fill="#4a696d"/>${marks[type]||marks.tech}<path d="M7 57h50" stroke="#638d89" stroke-width="2"/></svg>`;
 return BUILD_ART[type]='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
}

const names={hq:'Command Core',...Object.fromEntries(Object.entries(BUILDS).map(([k,v])=>[k,v.name])),...Object.fromEntries(Object.entries(UNITS).map(([k,v])=>[k,v.name]))};
const attackAlertOverlay=new AttackAlertOverlay();
let ws=null,pending=null,mode='solo',team=0,scene=null,selected=new Set(),buildMode=null,attackMove=false,rallyBuildingId=null;
const unitFacing=new UnitFacing();
let cam={x:520,y:780,z:.83},pointer={x:0,y:0,wx:0,wy:0,inside:false},drag=null,keys=new Set(),pos=new Map(),lastTime=performance.now(),lastHud=0;
let productionFocus=null;
let dimensions={w:800,h:600,dpr:1}, buildSignature='',trainSignature='',hudSignature='',toastTimer=0,frame=0,hasStarted=false;
const touchPointers=new Map();
let touchMultitouch=false,mobileOrderMode=null,mobileTab='build';
// Client-side shroud remembers explored cells, recomputes line of sight every snapshot.
const FOG_CELL=45, FOG_COLS=Math.ceil(WORLD.w/FOG_CELL),FOG_ROWS=Math.ceil(WORLD.h/FOG_CELL);
const fogCanvas=document.createElement('canvas'),fogCtx=fogCanvas.getContext('2d');
fogCanvas.width=FOG_COLS;fogCanvas.height=FOG_ROWS;
let explored=new Uint8Array(FOG_COLS*FOG_ROWS),visible=new Uint8Array(FOG_COLS*FOG_ROWS);
let radarOnline=false,radarFull=false,radarStatus='NO RADAR';
let activeClientMap='fracture',clientCameraInitialized=false;
const hasTouch=()=>matchMedia('(pointer: coarse)').matches;
function visionRadius(e){if(e.kind==='unit')return ({harvester:190,mcv:240,ranger:275,rocket:295,scout:450,tank:320,shock:295,siege:410}[e.type]||280);
 return ({hq:410,radar:400,bunker:280,turret:320}[e.type]||260);}
function visibleAt(x,y){const cx=Math.floor(x/FOG_CELL),cy=Math.floor(y/FOG_CELL);return cx>=0&&cy>=0&&cx<FOG_COLS&&cy<FOG_ROWS&&visible[cy*FOG_COLS+cx]===1;}
function exploredAt(x,y){const cx=Math.floor(x/FOG_CELL),cy=Math.floor(y/FOG_CELL);return cx>=0&&cy>=0&&cx<FOG_COLS&&cy<FOG_ROWS&&explored[cy*FOG_COLS+cx]===1;}
function clientAlly(a,b){return a===b||(scene?.alliances&&scene.alliances[a]===scene.alliances[b]);}
function canDisplay(e){return clientAlly(team,e.team)||visibleAt(e.x,e.y);}
function recalcFog(){
 if(!scene)return;
 visible.fill(0);
 const friendly=scene.entities.filter(e=>clientAlly(team,e.team)&&e.hp>0&&e.progress>=1);
 for(const e of friendly){const radius=visionRadius(e),x0=Math.max(0,Math.floor((e.x-radius)/FOG_CELL)),x1=Math.min(FOG_COLS-1,Math.ceil((e.x+radius)/FOG_CELL));
   const y0=Math.max(0,Math.floor((e.y-radius)/FOG_CELL)),y1=Math.min(FOG_ROWS-1,Math.ceil((e.y+radius)/FOG_CELL));
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     if((x*FOG_CELL+FOG_CELL/2-e.x)**2+(y*FOG_CELL+FOG_CELL/2-e.y)**2<=radius*radius){visible[y*FOG_COLS+x]=1;explored[y*FOG_COLS+x]=1;}
   }
 }
 const own=scene.entities.filter(e=>e.team===team&&e.kind==='building'&&e.progress>=1&&e.hp>0);
 const dome=own.some(e=>e.type==='radar');const low=!!scene.power?.[team]?.low;
  $('tacticalRadar').classList.toggle('hidden',!dome);
  radarOnline=dome&&!low;radarFull=radarOnline&&own.some(e=>e.type==='tech');
  radarStatus=!dome?'BUILD RADAR DOME':low?'LOW POWER':radarFull?'FULL LIVE VIEW':'TACTICAL RADAR';
  if(radarFull){visible.fill(1);explored.fill(1);}
 const image=fogCtx.createImageData(FOG_COLS,FOG_ROWS);
 for(let i=0;i<visible.length;i++){image.data[i*4]=4;image.data[i*4+1]=10;image.data[i*4+2]=15;image.data[i*4+3]=visible[i]?0:explored[i]?181:252;}
 fogCtx.putImageData(image,0,0);
}

function setMobileTab(tab){
  if(tab!=='units')tab='build';
  mobileTab=tab;
  $('operations').dataset.tab=tab;
  document.querySelectorAll('[data-mobile-tab]').forEach(el=>{
    const active=el.dataset.mobileTab===tab;
    el.classList.toggle('active',active);
    el.setAttribute('aria-pressed',String(active));
  });
}
function refreshMobileActions(){
  document.querySelectorAll('[data-mobile-action]').forEach(el=>{
    el.classList.toggle('active',el.dataset.mobileAction===(mobileOrderMode==='attackmove'?'attack':mobileOrderMode));
  });
}
function resetTouchModes(){mobileOrderMode=null;attackMove=false;buildMode=null;rallyBuildingId=null;refreshMobileActions();updateHud();}
function selectArmy(){
  if(!scene)return;
  selected=new Set(scene.entities.filter(e=>e.team===team&&e.kind==='unit'&&e.type!=='harvester').map(e=>e.id));
  updateHud();toast(`${selected.size} combat units selected`);
}
function mobileTap(at){
  if(!scene||scene.ended)return;
  const p=toWorld(at.x,at.y),hit=findAt(p.x,p.y,true);
  pointer={...at,wx:p.x,wy:p.y,inside:true};
  if(rallyBuildingId!=null){
    commitRally(rallyBuildingId,p);return;
  }
  if(buildMode){send({type:'command',action:'placeBuild',x:Math.round(p.x),y:Math.round(p.y)});playSound('click',{ui:true});buildMode=null;updateHud();return;}
  if(mobileOrderMode){
    if(ownSelected().some(e=>e.kind==='unit'))submitOrder(p.x,p.y,mobileOrderMode==='move'?null:hit,mobileOrderMode);
    mobileOrderMode=null;refreshMobileActions();updateHud();return;
  }
  if(attackMove){submitOrder(p.x,p.y,hit,'attackmove');attackMove=false;updateHud();return;}
  // Friendly units/buildings always select; taps on hostile targets or free terrain issue an order.
  if(hit && hit.kind!=='ore' && hit.team===team){
    selectAt(hit,false);
    // Selection handler opens the matching unit lane automatically.
  }else if(ownSelected().some(e=>e.kind==='unit')){
    submitOrder(p.x,p.y,hit,'auto');
  }else selectAt(hit,false);
}
function touchCenter(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
function touchDistance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function mobilePointerDown(ev){
  ev.preventDefault();const at=eventPos(ev);
  touchPointers.set(ev.pointerId,{...at,startX:at.x,startY:at.y,moved:false});
  if(touchPointers.size>1)touchMultitouch=true;
  try{field.setPointerCapture(ev.pointerId);}catch{}
}
function mobilePointerMove(ev){
  const old=touchPointers.get(ev.pointerId);if(!old)return;
  ev.preventDefault();const at=eventPos(ev),list=[...touchPointers.values()];
  if(touchPointers.size>1){
    const other=[...touchPointers.entries()].find(([id])=>id!==ev.pointerId)?.[1];
    if(other){
      const prevMid=touchCenter(old,other),nextMid=touchCenter(at,other);
      const before=toWorld(prevMid.x,prevMid.y);
      const factor=clamp(touchDistance(at,other)/Math.max(1,touchDistance(old,other)),.8,1.25);
      cam.z=clamp(cam.z*factor,.49,1.8);
      const after=toWorld(nextMid.x,nextMid.y);cam.x+=before.x-after.x;cam.y+=before.y-after.y;
      constrainCamera();
    }
    touchMultitouch=true;
  }else{
    const moved=Math.hypot(at.x-old.startX,at.y-old.startY)>9;
    if(moved||old.moved){
      cam.x-=(at.x-old.x)/cam.z;cam.y-=(at.y-old.y)/cam.z;
      constrainCamera();
    }
  }
  touchPointers.set(ev.pointerId,{...old,...at,moved:old.moved||Math.hypot(at.x-old.startX,at.y-old.startY)>9});
}
function mobilePointerEnd(ev,cancelled=false){
  const t=touchPointers.get(ev.pointerId);if(!t)return;
  ev.preventDefault();
  const shouldTap=!cancelled&&!touchMultitouch&&touchPointers.size===1&&!t.moved&&Math.hypot(ev.clientX-field.getBoundingClientRect().left-t.startX,ev.clientY-field.getBoundingClientRect().top-t.startY)<12;
  touchPointers.delete(ev.pointerId);
  if(!touchPointers.size)touchMultitouch=false;
  if(shouldTap)mobileTap(eventPos(ev));
}

function safe(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function send(data){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function toast(text,kind='ok'){let el=$('toast');el.textContent=text;el.style.borderColor=kind==='error'?'#ff7c73':'#80e5d6';el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),3300);}
let eliminationTimer=null;
const eliminationQueue=[];
function showNextElimination(){
 const el=$('eliminationBanner');
 if(!eliminationQueue.length){el.classList.add('hidden');eliminationTimer=null;return;}
 const {text,color}=eliminationQueue.shift();
 el.textContent=text;el.style.borderColor=color;el.classList.remove('hidden');
 eliminationTimer=setTimeout(showNextElimination,4500);
}
function announceElimination(text,color){
 eliminationQueue.push({text,color});
 if(!eliminationTimer)showNextElimination();
}

function showError(text){if($('game').classList.contains('hidden'))$('lobbyError').textContent=text;else toast(text,'error');}
function connect(next){
  if(ws){ws.onclose=null;ws.close();}
  pending=next;const protocol=location.protocol==='https:'?'wss:':'ws:';
  $('lobbyError').textContent='ESTABLISHING COMMAND LINK…';
  ws=new WebSocket(`${protocol}//${location.host}/ws`);
  ws.onopen=()=>{send(pending);$('lobbyError').textContent='';};
  ws.onerror=()=>showError('Connection failed. Check that the server is running.');
  ws.onclose=()=>{if(!$('game').classList.contains('hidden'))toast('Connection lost. Return to menu to reconnect.','error');};
  ws.onmessage=ev=>{let msg;try{msg=JSON.parse(ev.data);}catch{return;}onMessage(msg);};
}
function onMessage(msg){
  if(msg.type==='error'){showError(msg.text);return;}
  if(msg.type==='welcome'){
    team=msg.team;mode=msg.mode;scene=null;clientCameraInitialized=false;seenShotIds.clear();pos.clear();unitFacing.reset();attackAlertOverlay.reset();selected.clear();explored.fill(0);visible.fill(0);radarOnline=false;radarFull=false;buildMode=null;attackMove=false;touchPointers.clear();mobileOrderMode=null;touchMultitouch=false;refreshMobileActions();setMobileTab('build');hasStarted=true;eliminationQueue.length=0;clearTimeout(eliminationTimer);eliminationTimer=null;$('eliminationBanner').classList.add('hidden');
    $('lobby').classList.add('hidden');$('game').classList.remove('hidden');$('endScreen').classList.add('hidden');$('statsCopyStatus').textContent='';lastMatchReport=null;
    $('factionName').textContent=TEAM_NAMES[team]||'AZURE COALITION';
    $('teamTag').textContent=TEAM_NAMES[team]||'AZURE COALITION';
    $('teamTag').style.color=COLORS[team];$('modeTag').textContent=mode==='solo'?'TEAM SKIRMISH':'LOCAL MATCH';
    $('shareButton').style.display=mode==='solo'?'none':'';
    $('shareButton').textContent='↗  INVITE';
    cam.x=310;cam.y=780;cam.z=hasTouch()?.78:.83;
    // Preserve local document URL.
    resize();
  }else if(msg.type==='state'){
    const prev=scene;
    if(prev){
      const oldIds=new Set(prev.entities.map(e=>e.id));
      // Construction finishes when the structure's job becomes ready for placement.
      const previousJob=prev.buildJobs?.[team],currentJob=msg.buildJobs?.[team];
      if(currentJob?.ready&&!previousJob?.ready)playProductionCue('building');
      // Snapshot may contain several newly produced units; use one confirmation per batch.
      const newAllied=msg.entities.filter(e=>e.team===team&&e.kind==='unit'&&!oldIds.has(e.id));
      if(newAllied.length)playProductionCue('unit');
      const fresh=msg.shots.filter(s=>!seenShotIds.has(s.id));
      if(fresh.length)playBattleAudio(fresh);
    }
    attackAlertOverlay.ingest(msg.attackAlerts,team,performance.now()/1000);
    seenShotIds=new Set(msg.shots.map(s=>s.id));
    scene=msg;if(!clientCameraInitialized||activeClientMap!==msg.mapId){activeClientMap=msg.mapId;terrain=paintTerrain(msg.mapId);$('mapSector').textContent='SECTOR / '+(MAP_NAMES_UI[msg.mapId]||'FRACTURE BASIN');} if(scene.spawns?.[team]&& !clientCameraInitialized){cam.x=scene.spawns[team][0];cam.y=scene.spawns[team][1];clientCameraInitialized=true;} recalcFog();
    const alive=new Set(scene.entities.filter(canDisplay).map(e=>e.id));for(const id of selected)if(!alive.has(id))selected.delete(id);
    playNearbyHarvesters();
    if(hasStarted){updateHud();hasStarted=false;}
  }else if(msg.type==='notice'){
    if(msg.team===team||msg.team===-1)toast(msg.text);
  }else if(msg.type==='factionEliminated'){
    const name=TEAM_NAMES[msg.team]||`CPU ${msg.team}`;
    const label=msg.reason==='surrendered'?'SURRENDERED':'ELIMINATED';
    announceElimination(`${name.toUpperCase()} · ${label}`,COLORS[msg.team]||'#dbaf79');
  }else if(msg.type==='gameover'){
    $('endScreen').classList.remove('hidden');const won=msg.loserTeam===team?false:(msg.winningAlliance!=null?msg.winningAlliance===scene?.alliances?.[team]:msg.winner===team);
    $('endEyebrow').textContent=won?'MISSION COMPLETE':'SIGNAL LOST';$('endTitle').textContent=won?'VICTORY':'DEFEAT';$('endTitle').style.color=won?'#80e5d6':'#ff7c73';
    $('endDesc').textContent=won?'All opposing teams eliminated.':'Your buildings have been destroyed. Command lost.';if(msg.stats)renderMatchReport(msg.stats);playSound(won?'victory':'defeat');
  }
}
// Render from authoritative end-of-match engine statistics; no sampling of screenshots.
let lastMatchReport=null;
const reportFormat=v=>Math.round(Number(v)||0).toLocaleString('en-US');
function addReportCell(row,content,cssClass=''){
  const cell=document.createElement('td');if(cssClass)cell.className=cssClass;
  cell.textContent=content;row.appendChild(cell);return cell;
}
function renderReportFaction(faction){
 if(!faction)return;
 $('reportTeamName').textContent=TEAM_NAMES[faction.team]||`CPU ${faction.team}`;
 const fields=[
  ['Units produced',faction.unitsProduced],['Units lost',faction.unitsLost],['Enemy units destroyed',faction.unitKills],
  ['Buildings constructed',faction.buildingsBuilt],['Buildings lost',faction.buildingsLost],['Enemy buildings destroyed',faction.buildingsDestroyed],
  ['Ore delivered',faction.oreDelivered],['Damage dealt',faction.damageDealt],['Damage taken',faction.damageTaken],
  ['Damage to units',faction.damageToUnits],['Damage to buildings',faction.damageToBuildings],
  ['Shots fired',faction.shotsFired],['Unit value destroyed',faction.unitValueDestroyed],
  ['Unit value lost',faction.unitValueLost],['Attack waves',faction.military?.attackWaves],
  ['Reinforcements',faction.military?.reinforcementsSent],['Retreats',faction.military?.retreats],
  ['Credits spent',faction.creditsSpent],['Spent on units',faction.creditsSpentUnits],
  ['Spent on buildings',faction.creditsSpentBuildings],['Repair costs',faction.repairSpent],
  ['Credits remaining',faction.creditsRemaining],['Ore deliveries',faction.harvesterDeliveries]
 ];
 const container=$('reportDetail');container.replaceChildren();
 for(const [label,value] of fields){const item=document.createElement('div');item.className='report-stat';
  const name=document.createElement('span'),number=document.createElement('b');name.textContent=label;number.textContent=reportFormat(value);
  item.append(name,number);container.appendChild(item);}
 document.querySelectorAll('#reportFactionTabs button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.team)===faction.team)));
}
function renderMatchReport(report){
 lastMatchReport=report;
 const factions=Array.isArray(report?.factions)?report.factions:[];
 const mine=factions.find(f=>f.team===team)||factions[0];
 const duration=Number(report?.durationSeconds)||0;
 const clock=`${String(Math.floor(duration/60)).padStart(2,'0')}:${String(duration%60).padStart(2,'0')}`;
 $('reportContext').textContent=clock+' · '+(MAP_NAMES_UI[report.mapId]||'SKIRMISH');
 const highlights=[['MATCH TIME',clock],['YOUR KILLS',reportFormat(mine?.unitKills)],['BUILDINGS DOWN',reportFormat(mine?.buildingsDestroyed)],['ORE DELIVERED',reportFormat(mine?.oreDelivered)]];
 const cards=$('reportHighlights');cards.replaceChildren();
 for(const [label,value] of highlights){const card=document.createElement('div');card.className='report-highlight';
  const small=document.createElement('small'),strong=document.createElement('strong');small.textContent=label;strong.textContent=value;
  card.append(small,strong);cards.appendChild(card);}
 const tbody=$('reportRows');tbody.replaceChildren();
 const tabs=$('reportFactionTabs');tabs.replaceChildren();
 for(const f of factions){
   const row=document.createElement('tr');if(f.team===team)row.className='is-human';
   const name=document.createElement('td');const wrapper=document.createElement('span');wrapper.className='report-faction';
   const dot=document.createElement('i');dot.className='report-faction-dot';dot.style.background=COLORS[f.team]||'#ddd';
   const text=document.createElement('span');text.textContent=TEAM_NAMES[f.team]||`CPU ${f.team}`;wrapper.append(dot,text);
   const result=document.createElement('small');result.className='report-outcome';result.textContent=f.result||'STANDING';name.append(wrapper,result);row.append(name);
   for(const key of ['unitsProduced','unitsLost','unitKills','buildingsDestroyed','oreDelivered'])addReportCell(row,reportFormat(f[key]));
   tbody.appendChild(row);
   const button=document.createElement('button');button.type='button';button.dataset.team=String(f.team);
   button.textContent=f.team===team?'YOU':`CPU ${f.team}`;
   button.onclick=()=>renderReportFaction(f);tabs.appendChild(button);
 }
 renderReportFaction(mine);
 $('endReport').scrollTop=0;
}

// A pasteable, self-contained report from the end-of-match engine (all factions).
function makeDetailedCopyText(report){
 if(!report)return '';
 const num=v=>Number.isFinite(Number(v))?Math.round(Number(v)).toLocaleString('en-US'):'n/a';
 const time=v=>v==null?'n/a':`${Math.floor(v/60)}m ${Math.round(v%60)}s`;
 const factionName=t=>TEAM_NAMES[t]||`CPU ${t}`;
 const lines=['IRON FRONT — COMPLETE MATCH DIAGNOSTICS',
   'Report schema: '+(report.schemaVersion||1)+' | Game: '+(report.gameVersion||'unknown'),
   'Map: '+(MAP_NAMES_UI[report.mapId]||report.mapId||'unknown'),
   'Difficulty: '+String(report.difficulty||'?').toUpperCase(),
   'Mode: '+(report.mode||'skirmish')+' | CPU count: '+(report.cpuCount??'?'),
   'Duration: '+time(report.durationSeconds)+' ('+num(report.durationSeconds)+' seconds)',
   'Player faction: '+factionName(team)+' | Initial credits per faction: '+num(report.initialCredits),
   'Alliance assignments: '+(report.alliances||[]).map((alliance,t)=>factionName(t)+'='+alliance).join(', '),
   ''];
 const fieldList=[
   ['Result','result'],['Alliance','alliance'],['Units produced','unitsProduced'],
   ['Units lost','unitsLost'],['Enemy units destroyed','unitKills'],
   ['Buildings constructed','buildingsBuilt'],['Buildings lost','buildingsLost'],
   ['Enemy buildings destroyed','buildingsDestroyed'],['Ore delivered','oreDelivered'],
   ['Harvester unloading trips','harvesterDeliveries'],
   ['Harvester traffic reroutes','harvesterTrafficReroutes'],
   ['Harvester waiting seconds (sampled)','harvesterWaitingSeconds'],
   ['Damage dealt (actual HP)','damageDealt'],['Damage received (actual HP)','damageTaken'],
   ['Damage to units','damageToUnits'],['Damage to structures','damageToBuildings'],
   ['Damage taken by units','damageTakenUnits'],['Damage taken by structures','damageTakenBuildings'],
   ['Shots fired','shotsFired'],['Shots at units','shotsAtUnits'],['Shots at structures','shotsAtBuildings'],
   ['Unit value destroyed','unitValueDestroyed'],['Unit value lost','unitValueLost'],
   ['Structure value destroyed','buildingValueDestroyed'],['Structure value lost','buildingValueLost'],
   ['Credits spent (net of refunds)','creditsSpent'],['Credits spent on units','creditsSpentUnits'],
   ['Credits spent on construction','creditsSpentBuildings'],['Repair credits','repairSpent'],
   ['Credits refunded','creditsRefunded'],['Credits earned from sales','creditsEarnedFromSales'],
   ['Structures sold','buildingsSold'],['Repair HP restored','repairHpRestored'],
   ['Completed repairs','repairsCompleted'],['Credits remaining','creditsRemaining'],
   ['Time of first shot (s)','firstShotAt'],['First received damage (s)','firstDamageTakenAt'],
   ['First unit destroyed (s)','firstUnitKillAt'],['First unit lost (s)','firstUnitLossAt'],
   ['First structure destroyed (s)','firstBuildingKillAt'],['First structure lost (s)','firstBuildingLossAt']
 ];
 const mapGroup=(label,map)=>{
   lines.push('  '+label+':');
   const entries=Object.entries(map||{}).sort((a,b)=>a[0].localeCompare(b[0]));
   if(!entries.length){lines.push('    (none recorded)');return;}
   for(const [key,value] of entries)lines.push('    '+key+': '+num(value));
 };
 for(const f of report.factions||[]){
  lines.push('============================================================',
    factionName(f.team).toUpperCase()+' / '+(f.team===team?'HUMAN':'CPU')+' / '+(f.result||''),
    '------------------------------------------------------------');
  for(const [label,key] of fieldList){const value=f[key];lines.push(label+': '+
    (value==null?'n/a':typeof value==='number'?num(value):String(value)));}
  const history=(report.timeline||[]).map(s=>s.factions?.find(r=>r.team===f.team)).filter(Boolean);
  const maxSeen=(key)=>history.length?Math.max(...history.map(r=>Number(r[key])||0)):0;
  const avgSeen=(key)=>history.length?(history.reduce((sum,r)=>sum+(Number(r[key])||0),0)/history.length).toFixed(1):'n/a';
  const idleTotal=history.reduce((n,r)=>n+(r.idleCombatUnits||0),0);
  const combatTotal=history.reduce((n,r)=>n+(r.combatUnits||0),0);
  lines.push('Sampled peak combat units: '+num(maxSeen('combatUnits')),
    'Sampled peak unused credits: '+num(maxSeen('credits')),
    'Sampled average idle combat units: '+avgSeen('idleCombatUnits'),
    'Idle share of sampled combat roster: '+(combatTotal?((idleTotal/combatTotal)*100).toFixed(1)+'%':'n/a'));
  const kd=f.unitsLost?((f.unitKills||0)/f.unitsLost).toFixed(2):'n/a (zero losses)';
  const damageRatio=f.damageTaken?((f.damageDealt||0)/f.damageTaken).toFixed(2):'n/a (zero damage taken)';
  lines.push('Unit kill/loss ratio: '+kd,'Damage dealt / received ratio: '+damageRatio,
    'Damage per lost unit: '+(f.unitsLost?((f.damageDealt||0)/f.unitsLost).toFixed(1):'n/a'),
    'Damage per produced unit: '+(f.unitsProduced?((f.damageDealt||0)/f.unitsProduced).toFixed(1):'n/a'),
    'Damage per shot: '+(f.shotsFired?((f.damageDealt||0)/f.shotsFired).toFixed(1):'n/a'),
    'Units produced per minute: '+(report.durationSeconds?((f.unitsProduced||0)/(report.durationSeconds/60)).toFixed(2):'n/a'),
    'ORE per minute: '+(report.durationSeconds?((f.oreDelivered||0)/(report.durationSeconds/60)).toFixed(1):'n/a'));
  const m=f.military||{};
  lines.push('AI tactical telemetry:',
    '  Offensive waves launched: '+num(m.attackWaves),
    '  First assault: '+time(m.firstAssaultAt),
    '  Peak wave size: '+num(m.peakWaveSize),
    '  Tactical retreats: '+num(m.retreats),
    '  Reinforcements dispatched: '+num(m.reinforcementsSent),
    '  Final tactical phase: '+(m.currentPhase||'n/a'),
    '  Last estimated engagement power ratio: '+(m.lastEngagementRatio??'n/a'),
    '  Last projected assault ratio: '+(m.lastProjectedRisk??'n/a'),
    '  Economy stalled at end: '+(m.economyStalled===true?'yes':m.economyStalled===false?'no':'n/a'),
    '  Last 42s ore income: '+(m.recentOreIncome??'n/a'),
    '  Harvester recovery actions: '+num(m.economyRecoveryActions||0),
    '  Allied relief units dispatched: '+num(m.alliedReliefDispatched||0),
    '  Relief groups dispatched / arrived: '+num(m.alliedReliefGroups||0)+' / '+num(m.alliedReliefGroupsArrived||0),
    '  Relief units arrived: '+num(m.alliedReliefArrived||0),
    '  Relief damage / combatants: '+num(m.alliedReliefDamage||0)+' / '+num(m.alliedReliefCombatants||0),
    '  Observed infantry rush alarms: '+num(m.rushAlerts||0),
    '  Infantry flood episodes / peak visible / recently sighted: '+num(m.infantryFloodEpisodes||0)+' / '+num(m.peakVisibleInfantry||0)+' / '+num(m.peakRecentInfantry||0),
    '  Opening attack decisions withheld / paid counter-Scouts queued: '+num(m.openingWaveBlocks||0)+' / '+num(m.counterScoutsQueued||0),
    '  Counterpressure waves / actual structure damage: '+num(m.counterPressureWaves||0)+' / '+num(m.counterPressureDamage||0),
    '  Economic raids / harvester damage: '+num(m.economicRaids||0)+' / '+num(m.economicRaidDamage||0),
    '  FFA target switches / recon missions / risk blocks: '+num(m.ffaRetargets||0)+' / '+num(m.reconMissions||0)+' / '+num(m.riskBlocks||0),
    '  Productive completed raids / end reasons: '+num(m.productiveRaids||0)+' / '+(Object.entries(m.raidOutcomes||{}).map(([k,v])=>k+'='+num(v)).join(', ')||'none'),
    '  Total economic/production damage / small reinforcement batches: '+num(m.economicTargetsDamaged||0)+' / '+num(m.sustainedReinforcementBatches||0),
    '  Economic HP damage by target faction: '+(Object.entries(m.economicDamageByTarget||{}).map(([team,hp])=>team+'='+num(hp)).join(', ')||'none'),
    '  Opportunistic breakthrough sorties / actual structure damage: '+num(m.breakthroughSorties||0)+' / '+num(m.breakthroughDamage||0),
    '  Defense alarms / armor alarms: '+num(m.defenseAlerts||0)+' / '+num(m.armorAlerts||0),
    '  Defense orders / damage / armor kills: '+num(m.defenseOrders||0)+' / '+num(m.defenseDamage||0)+' / '+num(m.defenseArmorKills||0),
    '  Pressure sorties launched: '+num(m.pressureSorties||0),
    '  Counter-raid units / damage: '+num(m.alliedCounterRaidUnits||0)+' / '+num(m.alliedCounterRaidDamage||0),
    '  Allied counter-raids launched: '+num(m.alliedCounterRaids||0),
    '  Coalition schedule revisions: '+num(m.coalitionReschedules||0),
    '  Late coalition departures rejected: '+num(m.coalitionLateMisses||0),
    '  Coalition predicted approach: '+time(m.coalitionExpectedContact),
    '  Coalition actual approach: '+time(m.coalitionApproachArrival),
    '  Coalition first shot: '+time(m.coalitionFirstShotAt),
    '  Coalition assault released: '+time(m.coalitionReleaseAt));
  if(m.productionLanes){
    lines.push('Production lane usage (sampled seconds):');
    for(const [type,stats] of Object.entries(m.productionLanes)){
      lines.push('  '+type+' — available / idle / affordable idle: '+num(stats.available)+' / '+num(stats.idle)+' / '+num(stats.affordableIdle));
      if(stats.afterDecisionAvailable!=null)lines.push('    After decisions — available / idle / affordable idle / investment hold / unexplained: '+[stats.afterDecisionAvailable,stats.afterDecisionIdle,stats.afterDecisionAffordableIdle,stats.reservedIdle,stats.unexplainedIdle].map(v=>num(v||0)).join(' / '));
    }
  }
  if(m.strategicCommand){
    const sc=m.strategicCommand;
    lines.push('Strategic command (one observation per simulated second):','  Samples: '+num(sc.samples));
    for(const [label,key] of [['Proposals','proposed'],['Selected','selected'],['Decision reasons','reasons'],['Funding requests','funding'],['Active investment holds','activeHold']])
      lines.push('  '+label+': '+(Object.entries(sc[key]||{}).map(([k,v])=>k+'='+num(v)).join(', ')||'none'));
  }
  if(m.strategicCommand?.last?.forecast){
    const f=m.strategicCommand.last.forecast;
    lines.push('  Latest observed / conservative / target production credits per second: '+[f.gross,f.conservative,f.demand].map(v=>num(v)).join(' / '));
    lines.push('  Production intelligence focus: '+Object.entries(m.strategicCommand.focus||{}).map(([k,v])=>k+'='+num(v)).join(', '));
  }
  if(m.investment){
    lines.push('Investment lifecycle (actual paid orders, not completed units):');
    for(const k of ['selected','paid','cancelled'])lines.push('  '+k+': '+(Object.entries(m.investment[k]||{}).map(([key,v])=>key+'='+num(v)).join(', ')||'none'));
  }
  const eng=m.engagement;
  if(eng)lines.push('AI combat opportunity sampling:',
    '  Offensive fighter-seconds: '+num(eng.offensiveUnitSeconds),
    '  In-range fighter-seconds: '+num(eng.inRangeUnitSeconds),
    '  Ready but not firing fighter-seconds (sampled): '+num(eng.readyButNotFiringSeconds),
    '  Travel before first own shot (fighter-seconds): '+num(eng.travelBeforeFirstShotSeconds),
    '  Offensive units lost before own shot: '+num(eng.lossesBeforeFirstShot),
    '  Rendezvous hold fighter-seconds: '+num(eng.rendezvousHoldSeconds),
    '  Approach arrivals: '+num(eng.approachArrivals),
    '  Coalition releases: '+num(eng.coalitionReleases));
  mapGroup('Offensive waves by target faction',m.waveTargets);
  mapGroup('AI phase transitions',m.phaseTransitions);
  mapGroup('Units produced by type',f.unitsProducedByType);
  mapGroup('Starting units',report.startingInventory?.[f.team]?.units);
  mapGroup('Starting buildings',report.startingInventory?.[f.team]?.buildings);
  mapGroup('Units lost by type',f.unitsLostByType);
  mapGroup('Enemy units killed by type',f.unitKillsByType);
  mapGroup('Buildings constructed by type',f.buildingsBuiltByType);
  mapGroup('Buildings lost by type',f.buildingsLostByType);
  mapGroup('Buildings sold by type',f.buildingsSoldByType);
  mapGroup('Enemy buildings destroyed by type',f.buildingsDestroyedByType);
  mapGroup('Damage dealt by weapon/unit type',f.damageByAttackerType);
  mapGroup('Damage dealt to target type',f.damageByVictimType);
  mapGroup('Surviving units by type',f.remainingUnitTypes);
  mapGroup('Surviving buildings by type',f.remainingBuildingTypes);
  lines.push('');
 }
 lines.push('============================================================','COMBAT BETWEEN FACTIONS');
 for(let t=0;t<(report.matchups||[]).length;t++){
  for(let j=0;j<(report.matchups[t]||[]).length;j++){
   if(t===j)continue;
   const m=report.matchups[t][j];
   lines.push(factionName(t)+' -> '+factionName(j)+': '+
     'damage='+num(m.damage)+', shots='+num(m.shots)+
     ', unit kills='+num(m.unitKills)+', structures='+num(m.buildingKills));
  }
 }
 lines.push('','============================================================','30-SECOND PERFORMANCE TIMELINE');
 for(const snapshot of report.timeline||[]){
  lines.push('T='+num(snapshot.second)+'s');
  for(const row of snapshot.factions||[]){
   lines.push('  '+factionName(row.team)+': credits='+num(row.credits)+
    ', ore='+num(row.oreDelivered)+', units='+num(row.units)+
    ', combat='+num(row.combatUnits)+', idle='+num(row.idleCombatUnits)+
    ', harvesters='+num(row.harvesters)+', buildings='+num(row.structures)+
    ', queued='+num(row.queuedUnits)+', armyValue='+num(row.armyValue)+
    ', HP='+num(row.hp)+', damage='+num(row.damageDealt)+
    ', kills='+num(row.kills)+', losses='+num(row.losses)+
    ', waves='+num(row.wave)+', waveUnits='+num(row.assaultUnits)+
    ', guards='+num(row.guardUnits));
  }
 }
 lines.push('','============================================================','IMPORTANT MATCH EVENTS');
 for(const e of report.events||[]){
  const detail=Object.entries(e).filter(([key])=>!['second','kind','team'].includes(key))
     .map(([key,value])=>key+'='+(value&&typeof value==='object'?JSON.stringify(value):value)).join(', ');
  lines.push('T='+e.second+'s '+factionName(e.team)+' / '+e.kind+(detail?' / '+detail:''));
 }
 lines.push('','METRIC DEFINITIONS / LIMITS');
 for(const note of report.notes||[])lines.push('- '+note);
 lines.push('- AI snapshots are sampled, not per-frame. Sampled idle fighters may include assigned defenders.');
 lines.push('- No hidden player inputs, phone data, or private files are exported.');
 lines.push('','RAW JSON (for analysis):',JSON.stringify(report));
 return lines.join('\n');
}
function manualStatsCopy(text){
 const overlay=$('statsCopyFallback'),area=$('statsCopyTextarea');area.value=text;
 overlay.classList.remove('hidden');area.focus();area.select();
 $('statsCopyStatus').textContent='Select and copy the report';
}
async function copyAllMatchStats(){
 if(!lastMatchReport){$('statsCopyStatus').textContent='Report not ready';return;}
 const text=makeDetailedCopyText(lastMatchReport);
 // Clipboard permissions may be restricted in iOS file viewers.
 try{
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);
   $('statsCopyStatus').textContent='COPIED — PASTE INTO CHAT';return;}
 }catch(e){}
 const field=document.createElement('textarea');
 field.value=text;field.readOnly=true;field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;';
 document.body.appendChild(field);field.focus();field.select();field.setSelectionRange(0,field.value.length);
 let ok=false;try{ok=!!document.execCommand('copy');}catch(e){}
 field.remove();
 if(ok){$('statsCopyStatus').textContent='COPIED — PASTE INTO CHAT';return;}
 manualStatsCopy(text);
}
$('copyStatsButton').addEventListener('click',copyAllMatchStats);
$('statsSelectAll').addEventListener('click',()=>{$('statsCopyTextarea').focus();$('statsCopyTextarea').select();});
$('statsCopyClose').addEventListener('click',()=>{$('statsCopyFallback').classList.add('hidden');});
if(location.search.includes('iron_test=1'))window.__ironUITest={renderMatchReport,makeDetailedCopyText,copyAllMatchStats};

let selectedSkirmishMap='fracture';
function updateCPURows(){const n=Number($('cpuCount').value);document.querySelectorAll('.cpu-line').forEach(row=>row.classList.toggle('hidden',Number(row.dataset.cpu)>n));}
function updateBriefing(){
  const cpuCount=Number($('cpuCount').value||3), total=cpuCount+1;
  const forceText=total===2?'2 ARMIES':total===3?'3 ARMIES':'4 ARMIES';
  const diff=$('cpuDifficulty').value.toUpperCase()+' CPU';
  const teams=['A'];
  for(let i=1;i<=cpuCount;i++)teams.push($('cpuTeam'+i).value);
  const unique=[...new Set(teams)];
  let alignment='HOSTILE TEAMS', detail='TEAM B / C / D';
  const enemies=teams.slice(1).filter(t=>t!=='A');
  if(unique.length===2&&teams.filter(t=>t==='A').length===2&&enemies.length===2&&enemies.every(t=>t===enemies[0])){alignment='2 VS 2';detail='TEAM BATTLE';}
  else if(cpuCount===1&&unique.length===2){alignment='DUEL';detail='ONE ENEMY';}
  else if(unique.length===teams.length){alignment='FREE FOR ALL';detail='ALL ARMIES INDEPENDENT';}
  else if(enemies.length===0){alignment='NO ENEMIES';detail='ADD A HOSTILE TEAM';}
  else if(teams.slice(1).includes('A')){alignment='MIXED TEAMS';detail='TEAMS ACTIVE';}
  $('briefForce').textContent=forceText; $('briefDifficulty').textContent=diff; $('briefAlliance').textContent=alignment; $('briefAllianceType').textContent=detail;
}
$('cpuCount').addEventListener('change',()=>{updateCPURows();updateBriefing();});
document.querySelectorAll('[data-map]').forEach(btn=>btn.addEventListener('click',()=>{selectedSkirmishMap=btn.dataset.map;document.querySelectorAll('[data-map]').forEach(b=>{const active=b===btn;b.classList.toggle('chosen',active);b.setAttribute('aria-pressed',String(active));});updateBriefing();}));
$('preset2v2').onclick=()=>{$('cpuCount').value='3';updateCPURows();$('cpuTeam1').value='A';$('cpuTeam2').value='B';$('cpuTeam3').value='B';updateBriefing();};
$('presetFFA').onclick=()=>{$('cpuCount').value='3';updateCPURows();$('cpuTeam1').value='B';$('cpuTeam2').value='C';$('cpuTeam3').value='D';updateBriefing();};
['cpuDifficulty','cpuTeam1','cpuTeam2','cpuTeam3'].forEach(id=>$(id).addEventListener('change',updateBriefing));
updateCPURows();
updateBriefing();
$('soloButton').onclick=()=>{
 const cpuCount=Number($('cpuCount').value);
 const alliances=['A',...Array.from({length:cpuCount},(_,i)=>$('cpuTeam'+(i+1)).value)];
 if(alliances.every(a=>a==='A')){showError('Select at least one enemy team');return;}
 initAudio();playSound('select');connect({type:'create',mode:'solo',options:{mapId:selectedSkirmishMap,difficulty:$('cpuDifficulty').value,cpuCount,alliances}});
};
$('hostButton').onclick=()=>connect({type:'create',mode:'online'});
$('joinButton').onclick=()=>{const code=$('roomInput').value.trim().toUpperCase();if(code.length!==5){showError('Enter a five-character room code');return;}connect({type:'join',code});};
$('roomInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('joinButton').click();});
$('shareButton').onclick=async()=>{
  if(!scene)return;
  const url=`${location.origin}/?room=${scene.code}`;
  if(hasTouch()&&navigator.share){
    try{await navigator.share({title:'Iron Front — Multiplayer',text:'Join my RTS match',url});return;}
    catch(e){if(e?.name==='AbortError')return;}
  }
  try{await navigator.clipboard.writeText(url);toast('Invite link copied to clipboard');}
  catch{prompt('Copy this invite link:',url);}
};
$('exitButton').onclick=()=>location.reload();$('playAgain').onclick=()=>location.reload();
const q=(x,y)=>({x,y});const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const length=(x,y)=>Math.hypot(x,y);
function resize(){const r=field.getBoundingClientRect(),dpr=Math.min(hasTouch()?1.5:2,window.devicePixelRatio||1);if(r.width<=0||r.height<=0)return;
  dimensions={w:r.width,h:r.height,dpr};field.width=Math.round(r.width*dpr);field.height=Math.round(r.height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);constrainCamera();}
window.addEventListener('resize',resize);
function constrainCamera(){let hw=dimensions.w/(cam.z*2),hh=dimensions.h/(cam.z*2);cam.x=hw*2>WORLD.w?WORLD.w/2:clamp(cam.x,hw,WORLD.w-hw);cam.y=hh*2>WORLD.h?WORLD.h/2:clamp(cam.y,hh,WORLD.h-hh);}
function toScreen(x,y){return {x:(x-cam.x)*cam.z+dimensions.w/2,y:(y-cam.y)*cam.z+dimensions.h/2};}
function toWorld(x,y){return{x:(x-dimensions.w/2)/cam.z+cam.x,y:(y-dimensions.h/2)/cam.z+cam.y};}
function currentPos(e){return pos.get(e.id)||e;}
function project(e){const p=currentPos(e);return toScreen(p.x,p.y);}
function findAt(x,y,touch=false){if(!scene)return null;let hit=null,nearness=Infinity;
  for(const e of scene.entities){if(!canDisplay(e))continue;const p=currentPos(e),d=length(x-p.x,y-p.y);if(d<(e.r||20)+(touch?25:12)&&d<nearness){hit=e;nearness=d;}}
  if(hit)return hit;
  for(const ore of scene.ore)if(ore.amount>0&&visibleAt(ore.x,ore.y)&&length(x-ore.x,y-ore.y)<(touch?62:52))return {...ore,type:'ore',kind:'ore',name:'Ore Field'};
  return null;
}
function ownSelected(){if(!scene)return[];return scene.entities.filter(e=>selected.has(e.id)&&e.team===team);}
function selectedRallyTarget(){return DesktopControls.rallyTarget((scene?.entities||[]).filter(e=>selected.has(e.id)&&canDisplay(e)),team);}
function submitOrder(x,y,target,mod){const units=ownSelected().filter(e=>e.kind==='unit');if(!units.length){toast('Select one or more units first','error');return;}
  send({type:'command',action:'order',ids:units.map(e=>e.id),x,y,targetId:target?.id||null,mode:mod||'auto'});playSound('order');
  selected=new Set(units.map(e=>e.id));
}
function selectAt(hit,shift){if(!shift)selected.clear();if(hit&&hit.kind!=='ore'){if(shift&&selected.has(hit.id))selected.delete(hit.id);else selected.add(hit.id);}
  if(hit&&hit.team===team&&hit.kind==='building') {
    productionFocus=['barracks','factory'].includes(hit.type)?hit.type:null;
    setMobileTab(productionFocus?'units':'build');
  } else if(!hit||hit.kind==='unit')productionFocus=null;
  trainSignature='';updateHud();if(hit)playSound(hit.kind==='building'?'click':'select',{ui:true});}
function selectRect(a,b,shift){if(!shift)selected.clear();const x1=Math.min(a.x,b.x),y1=Math.min(a.y,b.y),x2=Math.max(a.x,b.x),y2=Math.max(a.y,b.y);
  for(const e of scene?.entities||[])if(e.team===team&&e.kind==='unit'){const p=project(e);if(p.x>=x1&&p.x<=x2&&p.y>=y1&&p.y<=y2)selected.add(e.id);}
  updateHud();
}
function eventPos(ev){const r=field.getBoundingClientRect();return{x:ev.clientX-r.left,y:ev.clientY-r.top};}
field.addEventListener('pointerdown',ev=>{
  if(!scene||scene.ended)return;
  if(ev.pointerType==='touch'){mobilePointerDown(ev);return;}
  ev.preventDefault();const at=eventPos(ev),p=toWorld(at.x,at.y);pointer={...at,wx:p.x,wy:p.y,inside:true};
  if(ev.button===2){
    if(buildMode){resetTouchModes();return;}
    const b=selectedRallyTarget();
    if(b){commitRally(b.id,p);return;}
    const hit=findAt(p.x,p.y);submitOrder(p.x,p.y,hit,attackMove?'attackmove':'auto');attackMove=false;updateHud();return;
  }
  if(ev.button!==0)return;drag={...at,shift:ev.shiftKey};field.setPointerCapture(ev.pointerId);
});
field.addEventListener('pointermove',ev=>{if(ev.pointerType==='touch'){mobilePointerMove(ev);return;}const at=eventPos(ev),p=toWorld(at.x,at.y);pointer={...at,wx:p.x,wy:p.y,inside:true};$('coordinate').textContent=`X: ${String(Math.round(p.x)).padStart(4,'0')}  Y: ${String(Math.round(p.y)).padStart(4,'0')}`;
  const hit=findAt(p.x,p.y),tip=$('worldTip');
  if(hit){tip.textContent=(hit.type==='ore'?'ORE DEPOSIT':names[hit.type]||hit.type)+ (hit.kind==='ore'?'':` · ${hit.team===team?'FRIENDLY':'HOSTILE'}`);tip.style.left=Math.min(dimensions.w-180,at.x+17)+'px';tip.style.top=Math.max(12,at.y-35)+'px';tip.classList.remove('hidden');}else tip.classList.add('hidden');
});
field.addEventListener('pointerleave',()=>{pointer.inside=false;$('worldTip').classList.add('hidden');});
field.addEventListener('pointerup',ev=>{
  if(ev.pointerType==='touch'){mobilePointerEnd(ev);return;}
  if(!drag||ev.button!==0)return;const start=drag;drag=null;const at=eventPos(ev),p=toWorld(at.x,at.y);
  if(rallyBuildingId!=null){
    commitRally(rallyBuildingId,p);return;
  }
  if(buildMode){send({type:'command',action:'placeBuild',x:Math.round(p.x),y:Math.round(p.y)});playSound('click',{ui:true});buildMode=null;updateHud();return;}
  if(attackMove){submitOrder(p.x,p.y,null,'attackmove');attackMove=false;updateHud();return;}
  if(length(at.x-start.x,at.y-start.y)>8)selectRect(start,at,start.shift);else selectAt(findAt(p.x,p.y),start.shift);
});
field.addEventListener('pointercancel',ev=>{if(ev.pointerType==='touch')mobilePointerEnd(ev,true);else drag=null;});
field.addEventListener('contextmenu',e=>e.preventDefault());
$('mobileActionbar').addEventListener('click',e=>{
  const btn=e.target.closest('[data-mobile-action]');if(!btn)return;
  const act=btn.dataset.mobileAction;
  if(act==='army'){selectArmy();return;}
  if(act==='home'){cam.x=scene?.spawns?.[team]?.[0]||310;cam.y=scene?.spawns?.[team]?.[1]||780;constrainCamera();return;}
  if(act==='cancel'){resetTouchModes();return;}
  if(!ownSelected().some(e=>e.kind==='unit')){toast('Select a unit or tap ARMY first','error');return;}
  buildMode=null;attackMove=false;mobileOrderMode=mobileOrderMode===(act==='attack'?'attackmove':'move')?null:(act==='attack'?'attackmove':'move');
  refreshMobileActions();updateHud();
});
$('rallyButton').addEventListener('click',()=>startRallyPlacement());
$('desktopRallyButton').addEventListener('click',()=>startRallyPlacement());
function commitRally(id,p){
  send({type:'command',action:'setRally',buildingId:id,x:Math.round(p.x),y:Math.round(p.y)});
  rallyBuildingId=null;attackMove=false;mobileOrderMode=null;playSound('order');updateHud();
}
function startRallyPlacement(){
 const b=selectedRallyTarget();
 if(!b)return;
 rallyBuildingId=b.id;buildMode=null;mobileOrderMode=null;attackMove=false;
 refreshMobileActions();setMobileTab('units');updateHud();toast(hasTouch()?'RALLY: tap the map to set where new units move':'RALLY: click land to set destination · ESC to cancel');
}
$('contextAction').addEventListener('click',()=>performContextAction());
$('repairButton').addEventListener('click',()=>toggleSelectedRepair());
function toggleSelectedRepair(){
 const chosen=ownSelected(),b=chosen.length===1?chosen[0]:null;
 if(!b||b.kind!=='building'||b.progress<1)return;
 send({type:'command',action:'toggleRepair',buildingId:b.id});
 playSound('select');
}

$('selectionPanel').addEventListener('click',e=>{if(e.target.closest('[data-set-rally]'))startRallyPlacement();else if(e.target.closest('[data-toggle-repair]'))toggleSelectedRepair();else if(e.target.closest('[data-entity-action]'))performContextAction();});
function performContextAction(){
 const arr=ownSelected(),e=arr.length===1?arr[0]:null;
 if(!e)return;
 if(e.type==='mcv')send({type:'command',action:'deploy',unitId:e.id});
 else if(e.kind==='building'){
   if(e.type==='hq'&& !confirm('Sell this Command Center? You will lose construction access unless another one is deployed.'))return;
   send({type:'command',action:'sell',buildingId:e.id});
 }
 else return;
 playSound(e.type==='mcv'?'deploy':'sell');
 selected.clear();updateHud();
}
$('operations').addEventListener('click',e=>{
  const btn=e.target.closest('[data-mobile-tab]');if(btn){if(btn.dataset.mobileTab==='units')productionFocus=null;trainSignature='';setMobileTab(btn.dataset.mobileTab);updateHud();}
});
field.addEventListener('wheel',ev=>{ev.preventDefault();const at=eventPos(ev),before=toWorld(at.x,at.y);cam.z=clamp(cam.z*(ev.deltaY<0?1.12:.89),.49,1.55);const after=toWorld(at.x,at.y);cam.x+=before.x-after.x;cam.y+=before.y-after.y;constrainCamera();},{passive:false});
for(const map of [mini,mobileMini])map.addEventListener('pointerdown',e=>{e.preventDefault();if(!radarOnline){toast('Build a powered Radar Dome to enable tactical map','error');return;}const r=map.getBoundingClientRect();cam.x=clamp((e.clientX-r.left)/r.width*WORLD.w,0,WORLD.w);cam.y=clamp((e.clientY-r.top)/r.height*WORLD.h,0,WORLD.h);constrainCamera();});
document.addEventListener('keydown',e=>{
  if($('game').classList.contains('hidden')||!scene||scene.ended||e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;
  const binding=desktopControls.resolve(e);
  if(!binding)return;
  e.preventDefault();
  const {action,type}=binding;
  if(desktopControls.isHeld(action)){keys.add(e.key.toLowerCase());return;}
  if(action==='cancel')resetTouchModes();
  else if(action==='context')performContextAction();
  else if(action==='rally')startRallyPlacement();
  else if(action==='attackMove'){attackMove=!attackMove;buildMode=null;rallyBuildingId=null;mobileOrderMode=null;toast(attackMove?'Attack-move: left click destination':'Attack-move cancelled');updateHud();}
  else if(action==='home'){cam.x=scene?.spawns?.[team]?.[0]||280;cam.y=scene?.spawns?.[team]?.[1]||780;constrainCamera();}
  else if(action==='selectArmy'){selected=new Set(scene.entities.filter(u=>u.team===team&&u.kind==='unit').map(u=>u.id));rallyBuildingId=null;updateHud();}
  else if(action==='build'){
    const job=scene.buildJobs?.[team];
    if(job?.type===type&&job.ready){buildMode=type;playSound('click',{ui:true});}
    else if(!job){send({type:'command',action:'prepareBuild',unitType:type});playSound('click',{ui:true});}
    attackMove=false;rallyBuildingId=null;mobileOrderMode=null;updateHud();
  }else if(action==='train')tryTrain(type);
});
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('focusin',e=>{if(e.target?.closest?.('input,textarea,select,[contenteditable]'))keys.clear();});
$('buildCards').addEventListener('click',e=>{
  if(e.target.closest('[data-cancel-build]')){send({type:'command',action:'cancelBuild'});buildMode=null;return;}
  const btn=e.target.closest('[data-build]');if(!btn||btn.disabled)return;
  const typ=btn.dataset.build,job=scene?.buildJobs?.[team];
  if(job&&job.type===typ&&job.ready){buildMode=buildMode===typ?null:typ;playSound('click',{ui:true});toast('Select a deployment location');}
  else if(!job){send({type:'command',action:'prepareBuild',unitType:typ});playSound('click',{ui:true});buildMode=null;}
  attackMove=false;mobileOrderMode=null;rallyBuildingId=null;refreshMobileActions();updateHud();
});
$('trainCards').addEventListener('click',e=>{if(e.target.closest('[data-show-all]')){productionFocus=null;trainSignature='';updateHud();return;}const btn=e.target.closest('[data-train]');if(btn&&!btn.disabled)tryTrain(btn.dataset.train,Number(btn.dataset.count)||1);});
function tryTrain(typ,count=1){const spec=UNITS[typ],building=productionLanes().find(l=>l.type===spec.from)?.building;if(!building){toast((BUILDS[spec.from]?.name||spec.from)+' required','error');return;}if(!techAvailable(spec)){toast('Tech Center required','error');return;}
  send({type:'command',action:'train',unitType:typ,buildingId:building.id,count});playSound('queue');}
function hasBuilding(type){return scene?.entities.some(e=>e.team===team&&e.kind==='building'&&e.type===type&&e.hp>0&&e.progress>=1)||false;}
function techAvailable(def){return !def.requires||hasBuilding(def.requires);}
function updateHud(){if(!scene)return;
  const money=Math.floor(scene.credits[team]),buildJob=scene.buildJobs?.[team]||null;$('credits').textContent=money.toLocaleString('en-US');
  const power=scene.power?.[team]||{supply:130,load:0,low:false};
  $('powerText').textContent=`${power.load}/${power.supply}`;
  $('powerStatus').textContent=power.low?'LOW':'OK';
  $('powerMeter').classList.toggle('low-power',power.low);
  $('powerMeter').title=power.low?'LOW POWER: Production and construction 30% speed. Defenses OFF.':'Grid: '+power.load+' used / '+power.supply+' generated';$('matchClock').textContent=`${String(Math.floor(scene.elapsed/60)).padStart(2,'0')}:${String(scene.elapsed%60).padStart(2,'0')}`;
  $('battleStatus').textContent=scene.mode==='solo'?`TEAM ${scene.alliances[team]} · ${scene.cpuCount} CPU · ${scene.difficulty.toUpperCase()}`:'LOCAL MATCH';
  const myUnits=scene.entities.filter(e=>e.team===team&&e.kind==='unit'),myBuildings=scene.entities.filter(e=>e.team===team&&e.kind==='building');
  $('unitCount').textContent=String(myUnits.length).padStart(2,'0');$('buildingCount').textContent=String(myBuildings.length).padStart(2,'0');
  const hostileStructures=scene.entities.filter(e=>!clientAlly(team,e.team)&&e.kind==='building'&&canDisplay(e)).length;
  $('enemyStatus').textContent=scene.ended?'SECTOR CLEARED':`${hostileStructures} ENEMY STRUCTURES SPOTTED`;
  const hasCommand=myBuildings.some(e=>e.type==='hq'&&e.progress>=1);
  if(!hasCommand&&buildMode){buildMode=null;toast('No Command Center. Deploy an MCV to restore construction.','error');}
  const bs=money+':'+buildMode+':'+power.low+':'+hasCommand+':'+hasBuilding('generator')+':'+hasBuilding('radar')+':'+hasBuilding('tech')+':'+(buildJob?buildJob.type+':'+buildJob.remaining.toFixed(1)+':'+buildJob.ready:'');
  if(rallyBuildingId!=null&&selectedRallyTarget()?.id!==rallyBuildingId)rallyBuildingId=null;
  $('buildNotice').classList.toggle('hidden',!buildMode&&!attackMove&&!mobileOrderMode&&rallyBuildingId==null);
  $('mobileHelp').textContent=rallyBuildingId!=null?'RALLY POINT · TAP LAND TO SET DESTINATION':buildMode?'Tap empty ground to place the completed structure':mobileOrderMode?'Tap a destination':power.low?'LOW POWER · BUILD A POWER PLANT':'';
  $('mobileHelp').classList.toggle('hidden',rallyBuildingId==null&&!buildMode&&!mobileOrderMode&&!power.low);
  const chosenForMobile=scene.entities.filter(e=>selected.has(e.id)&&canDisplay(e));
  const label=chosenForMobile.length===0?'NO SELECTION':chosenForMobile.length>1?`${chosenForMobile.length} UNITS SELECTED`:names[chosenForMobile[0].type]||chosenForMobile[0].type;
  $('mobileSelection').textContent=label.toUpperCase();
  const contextEntity=chosenForMobile.length===1&&chosenForMobile[0].team===team?chosenForMobile[0]:null;
  const action=contextEntity?.type==='mcv'?'DEPLOY':contextEntity?.kind==='building'?'SELL':null;
  const rallyAllowed=!!DesktopControls.rallyTarget(chosenForMobile,team);
  $('rallyButton').classList.toggle('hidden',!rallyAllowed);
  $('desktopRallyButton').classList.toggle('hidden',!rallyAllowed);
  $('desktopRallyButton').setAttribute('aria-pressed',String(rallyBuildingId!=null));
  const repairEntity=contextEntity?.kind==='building'&&contextEntity.progress>=1&&
      (contextEntity.repairing||contextEntity.hp<contextEntity.maxHp-.001)?contextEntity:null;
  const repairBtn=$('repairButton');
  repairBtn.classList.toggle('hidden',!repairEntity);
  repairBtn.textContent=repairEntity?.repairing?'STOP REPAIR':'REPAIR';
  repairBtn.dataset.repairing=String(!!repairEntity?.repairing);
  repairBtn.setAttribute('aria-pressed',String(!!repairEntity?.repairing));
  if(repairEntity)repairBtn.title=`Estimated repair cost: ${Math.ceil((repairEntity.maxHp-repairEntity.hp)*((BUILDS[repairEntity.type]?.cost||1800)*.70)/repairEntity.maxHp)} credits`;
  const actionBtn=$('contextAction');actionBtn.classList.toggle('hidden',!action);
  actionBtn.textContent=action||'';actionBtn.dataset.kind=action||'';

  $('buildNotice').textContent=rallyBuildingId!=null?(hasTouch()?'RALLY POINT · TAP LAND · CANCEL TO EXIT':'RALLY POINT · CLICK LAND · ESC CANCEL'):buildMode?`PLACE ${BUILDS[buildMode].name.toUpperCase()} · ${hasTouch()?'TAP MAP · CANCEL TO EXIT':'LEFT CLICK MAP · ESC CANCEL'}`:mobileOrderMode?`${mobileOrderMode==='move'?'MOVE':'ATTACK MOVE'} · TAP MAP TO ORDER`: 'ATTACK MOVE · LEFT CLICK TARGET AREA · ESC CANCEL';
  if(buildSignature!==bs){buildSignature=bs;$('buildCards').innerHTML=Object.entries(BUILDS).map(([typ,b])=>{
    const isJob=buildJob?.type===typ,progress=isJob?Math.max(0,Math.min(100,100*(1-buildJob.remaining/buildJob.total))):0;
    const disabled=!hasCommand||(!isJob&&(!!buildJob||money<b.cost||!techAvailable(b)))||(isJob&&(!buildJob.ready||!techAvailable(b)));
    return `<button class="build-card ${buildMode===typ?'active':''} ${isJob?'constructing':''}" data-build="${typ}" ${disabled?'disabled':''} title="${b.name}"><span class="card-emblem construction-icon" style="--progress:${isJob?progress:100}%"><img class="build-art-ghost" alt="" src="${buildArtwork(typ)}"><img class="build-art-progress" alt="" src="${buildArtwork(typ)}"></span><span class="card-data"><strong>${b.name}</strong><small>${isJob?(buildJob.ready?'READY · TAP TO PLACE':buildJob.remaining.toFixed(1)+'s · CONSTRUCTING'):(buildJob?'CONSTRUCTION BUSY':!techAvailable(b)?'REQUIRES '+names[b.requires]:b.desc)} · ${b.hot}</small></span><span class="card-cost">${isJob?(buildJob.ready?'PLACE':Math.round(progress)+'%'):'⬡ '+b.cost}</span></button>`;
  }).join('')+(buildJob?`<div class="construction-info">${buildJob.ready?'BUILDING READY':`CONSTRUCTING ${Math.round(100*(1-buildJob.remaining/buildJob.total))}%`} <button type="button" data-cancel-build>CANCEL · REFUND</button></div>`:'');}
  const chosen=scene.entities.filter(e=>selected.has(e.id)&&canDisplay(e));
  const selectionSignature=chosen.map(e=>`${e.id}:${Math.round(e.hp)}:${Math.round(e.progress*10)}:${e.queue?.map(q=>q.type+':'+Math.ceil(q.remaining)).join(',')||''}:${Math.round(e.carry)}:${e.rally?.x||0}:${e.rally?.y||0}:${!!e.repairing}`).join('|');
  const hs=selectionSignature+':'+money+':'+power.low+':'+hasCommand+':'+hasBuilding('tech');
  if(hudSignature!==hs){hudSignature=hs;renderSelection(chosen);}
  const building=chosen.length===1&&chosen[0].team===team&&chosen[0].kind==='building'?chosen[0]:null;
  // Product lines belong to your entire faction, not just the currently selected building.
  const lanes=productionLanes();
  const ts=`${productionFocus}:${money}:${power.low}:${hasBuilding('tech')}:${lanes.map(l=>l.status+':'+l.multiplier+':'+l.queue?.map(j=>j.type+':'+Math.ceil(j.remaining*4)).join(',')).join('|')}`;
  if(trainSignature!==ts){trainSignature=ts;renderTrain(lanes,money);}
  renderProductionOverlay(lanes);
}
function renderSelection(chosen){const el=$('selectionPanel');if(!chosen.length){el.innerHTML='<div class="empty-selection"><div class="empty-icon">⌗</div><p>NO UNITS SELECTED</p><small>Select a building or drag across units to view intel.</small></div>';return;}
  if(chosen.length>1){const total=chosen.reduce((s,e)=>s+e.hp,0),max=chosen.reduce((s,e)=>s+e.maxHp,0),pct=Math.round(total/max*100);
    el.innerHTML=`<div class="entity-type">MULTI-UNIT SELECTION</div><div class="group-count">${chosen.length.toString().padStart(2,'0')}</div><p class="group-desc">Units under direct control. Right-click to issue coordinated movement and attack orders.</p><div class="entity-health-head"><span>GROUP INTEGRITY</span><span>${pct}%</span></div><div class="hp-track"><div class="hp-fill ${pct<35?'danger':''}" style="width:${pct}%"></div></div><div class="detail-grid"><div><span>INFANTRY / VEHICLE</span><strong>${chosen.filter(e=>e.kind==='unit').length}</strong></div><div><span>BUILDINGS</span><strong>${chosen.filter(e=>e.kind==='building').length}</strong></div></div>`;return;}
  const e=chosen[0],pct=Math.round(e.hp/e.maxHp*100),isMine=e.team===team;
  el.innerHTML=`<div class="entity-title">${safe(names[e.type]||e.type)}</div><div class="entity-type" style="color:${isMine?'#83ebe0':'#ff7c73'}">${isMine?'ALLIED':'ENEMY'} ${e.kind.toUpperCase()}</div><div class="entity-health-head"><span>STRUCTURAL INTEGRITY</span><span>${Math.ceil(e.hp)} / ${e.maxHp}</span></div><div class="hp-track"><div class="hp-fill ${pct<35?'danger':''}" style="width:${pct}%"></div></div><div class="detail-grid"><div><span>STATUS</span><strong>${e.progress<1?'BUILDING':(e.kind==='building'&&scene.power?.[e.team]?.low?'LOW POWER':'OPERATIONAL')}</strong></div><div><span>INTEGRITY</span><strong>${pct}%</strong></div><div><span>POSITION X</span><strong>${Math.round(e.x)}</strong></div><div><span>POSITION Y</span><strong>${Math.round(e.y)}</strong></div></div>${e.type==='harvester'?`<div class="queued">ORE LOAD: ${Math.floor(e.carry)} / 240<br/>STATUS: ${safe(e.harvestStatus||'AUTO HARVEST')}<br/>Auto-mining stays on your side and avoids enemy fire.</div>`:''}${isMine&&['barracks','factory'].includes(e.type)?`<div class="queued">RALLY: ${e.rally?`${Math.round(e.rally.x)}, ${Math.round(e.rally.y)}`:'DEFAULT EXIT'}<button class="context-action sidebar-context" data-set-rally="1">⚑ SET RALLY POINT (Q)</button><small class="rally-hint">Right-click land to set rally directly.</small></div>`:''}${e.queue?.length?`<div class="queued">QUEUE ${e.queue.length} · CURRENT: ${safe(names[e.queue[0].type])} · ${e.queue[0].remaining.toFixed(1)}s${progressBar(e.queue[0])}</div>`:''}${isMine&&e.kind==='building'&&e.progress>=1&&(e.repairing||e.hp<e.maxHp-.001)?`<button class="context-action repair-sidebar" data-toggle-repair="1">${e.repairing?'STOP REPAIR':'REPAIR BUILDING'}</button><div class="repair-cost-label">${e.repairing?'REPAIRING · ':''}ESTIMATED REMAINING COST: ⬡ ${Math.ceil(Math.max(0,e.maxHp-e.hp)*((BUILDS[e.type]?.cost||1800)*.70)/e.maxHp)}<br/>Credits are deducted as integrity is restored.${e.repairing&&scene.credits[team]<.001?'<br/>WAITING FOR CREDITS':''}</div>`:''}${isMine&&(e.kind==='building'||e.type==='mcv')?`<button class="context-action sidebar-context" data-entity-action="${e.type==='mcv'?'deploy':'sell'}">${e.type==='mcv'?'DEPLOY COMMAND CENTER':'SELL BUILDING · +'+Math.floor((BUILDS[e.type]?.cost||0)*0.60*(e.hp/e.maxHp))+' CREDITS'} (V)</button>`:''}`;
}
function productionLanes(){
  return [['barracks','INFANTRY'],['factory','VEHICLES']].map(([type,label])=>{
    const buildings=(scene?.entities||[]).filter(e=>e.team===team&&e.kind==='building'&&e.type===type&&e.hp>0&&e.progress>=1);
    const busy=buildings.find(b=>b.queue?.length>0);
    return {type,label,building:busy||buildings[0]||null,job:busy?.queue?.[0]||null,queue:busy?.queue||[],status:busy?'active':buildings.length?'ready':'locked',multiplier:1+(1-Math.pow(.5,Math.max(0,buildings.length-1)))};
  });
}
function progressBar(job){const pct=Math.max(0,Math.min(100,100*(1-job.remaining/job.total)));
  return `<div class="production-progress" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct.toFixed(1)}%"></div></div>`;
}
function renderProductionOverlay(lanes){
  for(const [id,lane] of [['infStatus',lanes[0]],['vehStatus',lanes[1]]]){
    const el=$(id);if(!el)continue;
    const newText=lane.status==='active'?`${lane.type==='barracks'?'INF':'VEH'} ${lane.job.remaining.toFixed(1)}s · ${lane.queue.length} Q${scene.power?.[team]?.low?' · SLOW':''}`:'';
    el.textContent=newText;
    el.classList.toggle('active',lane.status==='active');el.classList.toggle('hidden',lane.status!=='active');
  }
}
function renderTrain(lanes,money){
  $('productionLanes').innerHTML=lanes.map(l=>`<div class="production-lane ${l.status}"><div class="lane-head"><strong>${l.label} · ${Number(l.multiplier.toFixed(3))}×</strong><span>${l.job?`${safe(names[l.job.type])} · ${l.job.remaining.toFixed(1)}s · ${l.queue.length} queued`:l.status==='locked'?'NOT BUILT':'READY'}</span></div>${l.job?progressBar(l.job):'<div class="production-progress empty"><div></div></div>'}</div>`).join('');
  $('trainCards').innerHTML=(productionFocus?`<button class="show-all-production" data-show-all>← ALL UNITS</button>`:'')+Object.entries(UNITS).filter(([typ,u])=>!productionFocus||u.from===productionFocus).map(([typ,u])=>{
    const lane=lanes.find(l=>l.type===u.from),job=lane?.job,isJob=job?.type===typ,busy=!!job;
    const inQueue=lane?.queue?.filter(q=>q.type===typ).length||0;
    const free=(lane?.queue?.length||0)<15,unlocked=techAvailable(u),canSingle=!!lane?.building&&free&&unlocked&&money>=u.cost;
    const canFive=!!lane?.building&&free&&unlocked&&money>=u.cost*2;
    const sub=!unlocked?'REQUIRES TECH CENTER':!lane?.building?'REQUIRES '+(BUILDS[u.from]?.name||u.from).toUpperCase():
      `${inQueue} QUEUED · ${busy?job.remaining.toFixed(1)+'s LEFT':'READY'}${scene.power?.[team]?.low?' · LOW POWER':''}`;
    return `<div class="train-card ${isJob?'training':''}" data-unit="${typ}"><span class="card-emblem">${u.icon}</span><span class="card-data"><strong>${u.name}</strong><small>${sub}<span class="desktop-unit-key"> · ${u.key}</span></small>${isJob?progressBar(job):''}</span><div class="train-actions"><button class="queue-add" data-train="${typ}" data-count="1" ${canSingle?'':'disabled'} aria-label="Queue one ${safe(u.name)}">+1</button><button class="queue-add queue-bulk" data-train="${typ}" data-count="5" ${canFive?'':'disabled'} aria-label="Queue up to five ${safe(u.name)}">+5</button></div><span class="card-cost">⬡ ${u.cost}</span></div>`;
  }).join('');
}

function random(seed){let x=Math.sin(seed*127.1+seed*seed*.017)*43758.5453;return x-Math.floor(x);}
function paintTerrain(mapId='fracture'){
  const canvas=document.createElement('canvas');canvas.width=WORLD.w;canvas.height=WORLD.h;const c=canvas.getContext('2d');
  // Paint in original-map design coordinates, uniformly stretched to FULL world size.
  // Without this transform the old 2400×1550 terrain appeared as a big rectangle.
  c.scale(WORLD.w/2400,WORLD.h/1550);
  // An original, procedurally painted battlefield: dry highlands, fractured rock and industrial roads.
  const ground=c.createLinearGradient(0,0,2400,1550);
  if(mapId==='drylands'){ground.addColorStop(0,'#928361');ground.addColorStop(.5,'#7e8059');ground.addColorStop(1,'#797d58');}else{ground.addColorStop(0,'#596b50');ground.addColorStop(.37,'#55634b');ground.addColorStop(.54,'#5f6a4e');ground.addColorStop(1,'#3e5847');}
  c.fillStyle=ground;c.fillRect(0,0,2400,1550);
  // Broad rock shelves with irregular layered contours.
  const patches=[[-60,260,560,320,'#78805b'],[310,-75,840,270,'#717653'],[1650,90,930,470,'#747855'],[-80,1180,1050,420,'#7e7655'],[1460,1240,1050,420,'#67694f'],[940,475,570,650,'#424c43']];
  for(const [x,y,w,h,color] of patches){c.save();c.translate(x+w/2,y+h/2);c.rotate(.12*Math.sin(x+1));c.fillStyle=color;c.beginPath();c.ellipse(0,0,w/2,h/2,0,0,Math.PI*2);c.fill();c.lineWidth=18;c.strokeStyle='#303e3260';c.stroke();c.restore();}
  // Canyon / riverbed creates a recognizable diagonal divide on the full-map radar.
  if(mapId!=='drylands'){
  c.beginPath();c.moveTo(1090,-70);c.bezierCurveTo(1210,280,1020,460,1255,752);c.bezierCurveTo(1465,1000,1190,1260,1350,1625);
  c.lineTo(1520,1625);c.bezierCurveTo(1410,1270,1660,950,1430,728);c.bezierCurveTo(1260,500,1420,235,1240,-70);c.closePath();
  c.fillStyle='#364c4b';c.fill();c.lineWidth=12;c.strokeStyle='#b2a881';c.stroke();
  c.save();c.clip();for(let i=0;i<85;i++){const y=random(i*39+20)*1600,x=1000+random(i*9+40)*600;c.strokeStyle=i%2?'#8ba49a46':'#24353c53';c.lineWidth=2+random(i+85)*7;c.beginPath();c.moveTo(x,y);c.lineTo(x+60,y-13);c.stroke();}c.restore();
  }
  // Convoy route, road bed with distressed borders and lane markings.
  c.save();c.lineCap='round';
  c.beginPath();c.moveTo(-100,810);c.bezierCurveTo(640,710,960,770,1250,767);c.bezierCurveTo(1680,725,1900,790,2500,710);
  c.strokeStyle='#26372e';c.lineWidth=108;c.stroke();
  c.strokeStyle='#58594b';c.lineWidth=92;c.stroke();
  c.strokeStyle='#777767';c.lineWidth=3;c.stroke();
  c.setLineDash([30,40]);c.strokeStyle='#cfbf8a79';c.lineWidth=3;c.stroke();c.setLineDash([]);c.restore();
   // Armoured bridge struts make the only river crossing unmistakable.
   if(mapId!=='drylands')for(let x=1100;x<=1500;x+=55){c.fillStyle='#233437';c.fillRect(x,707,11,18);c.fillRect(x,805,11,18);}
   if(mapId==='twin'){
    c.beginPath();c.moveTo(965,384);c.bezierCurveTo(1135,379,1300,375,1550,385);
    c.strokeStyle='#233b39';c.lineWidth=105;c.stroke();c.strokeStyle='#747160';c.lineWidth=91;c.stroke();c.strokeStyle='#c1b388';c.lineWidth=3;c.stroke();
    for(let x=1070;x<=1480;x+=48){c.fillStyle='#233437';c.fillRect(x,330,10,18);c.fillRect(x,426,10,18);}
   }
  // Texture: sand, scrub, pebbles and scorch marks. Drawn once, not every frame.
  for(let i=0;i<3400;i++){
    const x=random(i*17+4)*2400,y=random(i*19+6)*1550,k=random(i*13+100);
    if(k<.25){c.strokeStyle='#c1b78a36';c.lineWidth=.7+random(i*13)*1.6;c.beginPath();c.moveTo(x-3,y+3);c.lineTo(x,y-3-k*12);c.lineTo(x+3,y+2);c.stroke();}
    else if(k<.69){c.fillStyle=i%2?'#a9b08421':'#172b3024';c.beginPath();c.ellipse(x,y,2+k*7,1+k*3,random(i)*6,0,Math.PI*2);c.fill();}
    else{c.fillStyle='#2c4035a0';c.fillRect(x,y,1+random(i+12)*3,1+random(i+47)*2);}
  }
  for(let i=0;i<180;i++){
    const x=random(i*71+11)*2400,y=random(i*29+22)*1550,r=4+random(i*14+2)*13;
    c.beginPath();c.ellipse(x+3,y+5,r,r*.48,0,0,Math.PI*2);c.fillStyle='#182b2a66';c.fill();
    c.beginPath();c.moveTo(x-r,y);c.lineTo(x-r*.25,y-r*.6);c.lineTo(x+r*.65,y-r*.3);c.lineTo(x+r,y+2);c.lineTo(x-r,y);c.fillStyle=i%2?'#999b7c':'#606f61';c.fill();
  }
  // Base compounds: sandbag defenses and landing paint.
  for(const [sx,sy] of (scene?.spawns||[[420,1170],[3180,1170]])){
    const x=sx/1.5,y=sy/1.5;
    c.beginPath();c.ellipse(x,y,250,230,0,0,Math.PI*2);c.strokeStyle='#d6ce9a31';c.lineWidth=4;c.stroke();
    c.setLineDash([11,12]);c.beginPath();c.ellipse(x,y,208,185,0,0,Math.PI*2);c.strokeStyle='#f4d9994d';c.lineWidth=2;c.stroke();c.setLineDash([]);
    for(let k=0;k<8;k++){const a=k*Math.PI/4;c.fillStyle='#2d3c36';c.save();c.translate(x+Math.cos(a)*225,y+Math.sin(a)*190);c.rotate(a);c.fillRect(-25,-6,50,12);c.restore();}
  }
  return canvas;
}
let terrain=paintTerrain();
// The building preview uses exactly the same terrain test as the game simulation.
function clientWater(x,y){return window.__ironWaterAt(x,y,activeClientMap);}
function poly(c,pts,fill,stroke,line=1){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke();}}
function ellipse(c,x,y,rx,ry,fill,stroke){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}}
function line(c,x1,y1,x2,y2,color,width=2){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function hex(r){return Array.from({length:6},(_,i)=>[Math.cos(i*Math.PI/3)*r,Math.sin(i*Math.PI/3)*r*.76]);}
function drawOre(o,t){
  const c=ctx,{x,y}=o;
  ellipse(c,x+6,y+12,65,36,'#12252188');
  ellipse(c,x,y,55,28,'#584d32','#8a784c');
  for(let i=0;i<8;i++){
    const a=i*2.4+o.id*.74,r=11+(i%4)*10,h=20+((o.id+i*7)%4)*8,bx=x+Math.cos(a)*r,by=y+Math.sin(a)*r;
    c.save();c.translate(bx,by);
    poly(c,[[-10,6],[-7,-h*.55],[0,-h],[12,-h*.15],[9,11]],'#e0a74d','#fff0a9',1.5);
    poly(c,[[-7,-h*.55],[0,-h],[2,5],[-10,6]],'#fff2ab99');
    poly(c,[[2,5],[0,-h],[12,-h*.15],[9,11]],'#a76d39');
    c.restore();
  }
  c.fillStyle='#f7e6ad';c.textAlign='center';c.font='bold 10px monospace';c.fillText(o.amount>0?`ORE ${Math.ceil(o.amount/100)*100}`:'DEPLETED',x,y+51);
}
function drawBuilding(e,p,t){
  const c=ctx,col=COLORS[e.team]||COLORS[0],r=e.r,allied=clientAlly(team,e.team);
  const roof=allied?'#60777a':'#80665a',wall=allied?'#30494b':'#64463d',edge=allied?'#c1d6cb':'#e2c0ab';
  c.save();c.translate(p.x,p.y);
  // Extruded concrete foundation and directional shadow.
  ellipse(c,15,23,r+23,r*.79+12,'#09150ebb');
  poly(c,hex(r+13).map(([x,y])=>[x+1,y+10]),'#14272a','#15292c',2);
  poly(c,hex(r+13),'#788072','#c0ba9177',2);
  c.save();c.translate(0,-13);
  if(e.type==='hq'){
    poly(c,[[-54,18],[-54,-26],[-26,-47],[30,-47],[58,-26],[58,18],[26,39],[-25,39]],wall,edge,2);
    poly(c,[[-55,-26],[-24,-52],[29,-52],[55,-26],[25,-9],[-29,-9]],roof,edge,2);
    poly(c,[[-30,-9],[24,-9],[24,32],[-30,32]],'#1f3438',col,2);
    c.fillStyle='#101d21';for(let i=0;i<4;i++)c.fillRect(-24+i*13,-1,8,14);
    for(let i=-1;i<=1;i++){poly(c,[[i*21-9,-51],[i*21+9,-51],[i*21+14,-62],[i*21-14,-62]],'#c3cab2','#edf2c9',1);}
    c.fillStyle=col;c.fillRect(-38,16,76,9);
    c.strokeStyle='#d4e4b5';c.lineWidth=2;c.beginPath();c.moveTo(0,-59);c.lineTo(0,-83);c.stroke();c.fillStyle=col;c.fillRect(-6,-80,12,6);
  }else if(e.type==='refinery'){
    poly(c,[[-39,-24],[27,-24],[43,-9],[43,31],[-39,31]],wall,edge,2);
    poly(c,[[-39,-24],[-18,-42],[28,-42],[43,-9],[9,-2],[-39,-2]],roof,'#bfd3c3',2);
    for(let k=0;k<3;k++){const xx=-25+k*17;poly(c,[[xx,3],[xx+12,3],[xx+12,22],[xx,22]],'#161f20','#b3bd9d',1);}
    ellipse(c,33,-24,14,10,'#be8846','#fbdb81');ellipse(c,33,-24,5,4,'#635039');
    c.fillStyle='#e1bd68';c.fillRect(-8,-11,23,5);
    c.fillStyle=col;c.fillRect(-35,26,66,6);
  }else if(e.type==='barracks'){
    poly(c,[[-35,-12],[-35,-25],[-18,-42],[29,-42],[38,-23],[38,21],[-35,21]],wall,edge,2);
    poly(c,[[-35,-25],[-14,-48],[25,-48],[39,-22],[1,-14]],roof,'#d0d1b9',2);
    for(let x=-25;x<=21;x+=23){c.fillStyle='#0d1e21';c.fillRect(x,0,14,15);c.fillStyle='#b6a272';c.fillRect(x,17,14,3);}
    c.fillStyle=col;c.fillRect(-35,-5,71,7);
    c.fillStyle='#f4df9e';c.fillRect(25,-35,4,15);
  }else if(e.type==='factory'){
    poly(c,[[-48,-25],[-45,-40],[42,-40],[52,-22],[52,32],[-48,32]],wall,edge,2);
    poly(c,[[-46,-39],[-23,-54],[32,-54],[49,-39],[39,-25],[-44,-25]],roof,'#bbcfc4',2);
    for(let i=0;i<6;i++){c.fillStyle=i%2?'#40585b':'#708782';c.fillRect(-36+i*12,-34,8,8);}
    c.fillStyle='#0a1c21';c.fillRect(-28,-5,56,37);
    c.fillStyle='#5b716d';for(let i=0;i<4;i++)c.fillRect(-23+i*14,-4,4,36);
    c.fillStyle=col;c.fillRect(-40,24,80,8);
    c.fillStyle='#192429';c.fillRect(-15,20,31,15);
    for(let i=0;i<3;i++){c.fillStyle='#c0a66a';c.fillRect(-45+i*40,-38,7,6);}
  }else if(e.type==='generator'){
    poly(c,hex(34).map(([x,y])=>[x,y+6]),wall,edge,2);
    poly(c,hex(32),roof,col,2);
    ellipse(c,0,0,21,20,'#152f35','#adcabe');
    c.save();c.rotate(t*.55);for(let i=0;i<3;i++){c.rotate(2*Math.PI/3);poly(c,[[-5,-5],[6,-22],[10,-5]],'#a9bd8d','#c6d7b4');}c.restore();
    ellipse(c,0,0,6,6,'#f9e3a4');
  }else if(e.type==='advanced'){
    poly(c,hex(39).map(([x,y])=>[x,y+9]),wall,edge,2);poly(c,hex(38),roof,col,2);
    for(let i=-1;i<=1;i++){ellipse(c,i*19,-12,10,20,'#344e53','#c3ded2');ellipse(c,i*19,-15,5,13,'#9df4d0');}
    c.strokeStyle='#fff3b1';c.lineWidth=3;c.beginPath();c.moveTo(-22,-24);c.lineTo(-8,-36);c.lineTo(8,-21);c.lineTo(25,-43);c.stroke();
    ellipse(c,0,8,18,11,'#182b32',col);
  }else if(e.type==='radar'){
    poly(c,[[-35,-14],[-31,-30],[26,-30],[39,-10],[37,29],[-35,29]],wall,edge,2);
    poly(c,[[-32,-30],[-12,-47],[21,-47],[34,-29]],roof,col,2);
    c.strokeStyle='#d4e6d4';c.lineWidth=4;c.beginPath();c.moveTo(0,-29);c.lineTo(0,-65);c.stroke();
    c.save();c.translate(0,-65);c.rotate(t*.6);c.strokeStyle='#dcefc6';c.lineWidth=3;c.beginPath();c.ellipse(0,0,31,12,0,Math.PI*.15,Math.PI*.85);c.stroke();
    c.beginPath();c.moveTo(-29,0);c.lineTo(29,0);c.stroke();c.restore();
    ellipse(c,0,-65,7,7,'#87e9d9');
  }else if(e.type==='tech'){
    poly(c,[[-42,28],[-42,-24],[-24,-42],[27,-42],[42,-23],[42,28]],wall,edge,2);
    poly(c,[[-42,-23],[-22,-55],[26,-55],[42,-23]],roof,col,2);
    poly(c,[[-21,-30],[18,-30],[24,12],[-26,12]],'#17343a','#8ee7df',2);
    c.fillStyle='#82fcdd';for(let i=-1;i<=1;i++)c.fillRect(i*13-4,-24,7,31);
    c.fillStyle='#f7cf7d';c.fillRect(-33,16,66,7);
  }else if(e.type==='bunker'){
    poly(c,[[-28,-18],[22,-21],[32,-8],[31,24],[-28,24]],'#293e3a',edge,3);
    poly(c,[[-33,-21],[-18,-37],[17,-37],[35,-18],[22,-4],[-30,-4]],'#718077','#c6d1bd',2);
    c.fillStyle='#121e22';c.fillRect(-24,0,48,13);
    c.save();c.rotate(e.turretAngle??0);
    for(let k=0;k<4;k++){const y=(k-1.5)*7;c.fillStyle='#121f20';c.fillRect(0,y-2,33,4);c.fillStyle='#d4d3b5';c.fillRect(20,y-1,15,2);}
    c.restore();
  }else if(e.type==='turret'){
    poly(c,hex(26).map(([x,y])=>[x,y+6]),wall,edge,2);
    poly(c,hex(27),roof,col,2);
    ellipse(c,0,0,18,16,'#162a32','#cfddc5');
    // Building's gun is independent of the base and aims at its target.
    c.save();c.rotate(e.turretAngle??e.angle??0);
    c.fillStyle='#1e3338';c.fillRect(0,-6,37,12);
    c.fillStyle='#d2dbc5';c.fillRect(15,-3,28,6);
    c.fillStyle=col;c.fillRect(34,-5,9,10);
    ellipse(c,-2,0,13,12,'#4f6566',edge);c.restore();
  }
  // V2.4.12 INDUSTRIAL RESTRAINT — compact, low-profile function-first details.
  // Preserve distinct types and original sprite footprints; avoid ornamental domes or spires.
  c.save();
  if(e.type==='hq'){
    // Low command bridge, horizontal antenna and roof-top identification stripe.
    poly(c,[[-27,-45],[25,-45],[32,-34],[-33,-34]],'#334b50','#aabdb5',1.5);
    c.fillStyle='#12272d';c.fillRect(-22,-42,44,5);
    c.fillStyle=col;c.fillRect(-16,-41,32,3);
    line(c,-32,-49,31,-49,'#b1c5bf',3);
    for(const x of [-29,29]){c.fillStyle='#4b6867';c.fillRect(x-3,-55,6,8);}
  }else if(e.type==='barracks'){
    // Two compact flat-roofed sections with clear infantry doors.
    for(const x of [-19,19]){
      poly(c,[[x-13,-31],[x+13,-31],[x+16,-25],[x-16,-25]],'#87938b','#ccd1c1',1.5);
      c.fillStyle='#15282d';c.fillRect(x-9,0,18,19);
      c.fillStyle='#78887e';c.fillRect(x-10,0,2,19);
    }
    c.fillStyle=col;c.fillRect(-33,19,65,5);
  }else if(e.type==='factory'){
    // One identifiable vehicle hangar, not a monumental double-portal facade.
    c.fillStyle='#111e22';c.fillRect(-26,-7,52,37);
    c.strokeStyle='#a4b5a9';c.lineWidth=2;c.strokeRect(-26,-7,52,37);
    for(let i=0;i<4;i++){c.fillStyle='#4f6663';c.fillRect(-23,-1+i*8,46,2);}
    c.fillStyle='#c9ae66';for(let i=0;i<5;i++)c.fillRect(-35+i*16,26,8,5);
    line(c,-39,-43,39,-43,'#7d9994',4);
  }else if(e.type==='refinery'){
    // Compact settling tanks, ore pipe and marked unload bay.
    for(const x of [-24,26]){
      c.fillStyle='#6e6147';c.fillRect(x-10,-40,20,19);
      ellipse(c,x,-40,10,6,'#c39b55','#e6cc91');
      c.fillStyle='#3e4844';c.fillRect(x-12,-27,24,4);
    }
    line(c,-13,-25,19,-25,'#d2ac61',5);
    c.fillStyle='#cb9b52';c.fillRect(22,23,23,6);
  }else if(e.type==='generator'){
    // Two short vents flank the original spinning power rotor.
    for(const x of [-27,27]){
      c.fillStyle='#384e50';c.fillRect(x-7,-19,14,21);
      c.fillStyle='#a4b8aa';c.fillRect(x-8,-20,16,5);
    }
  }else if(e.type==='advanced'){
    // Squat power modules; retain three-reactor identity without tall glass cylinders.
    for(const x of [-23,0,23]){
      c.fillStyle='#354e50';c.fillRect(x-9,-38,18,21);
      c.fillStyle='#81d4bc';c.fillRect(x-6,-34,12,9);
      c.fillStyle='#bac9bb';c.fillRect(x-9,-39,18,4);
    }
  }else if(e.type==='radar'){
    // Keep the original directional rotating dish as the recognizable silhouette.
    c.fillStyle='#192a2d';c.fillRect(-23,16,46,8);
    c.fillStyle=col;c.fillRect(-20,16,40,3);
  }else if(e.type==='tech'){
    // Three small screens instead of a research spire or glowing halo.
    for(let i=-1;i<=1;i++){
      c.fillStyle='#102d34';c.fillRect(i*15-6,-34,12,21);
      c.fillStyle='#76cbd0';c.fillRect(i*15-4,-30,8,11);
    }
    c.fillStyle='#9aafaa';c.fillRect(-33,23,66,4);
  }else if(e.type==='bunker'){
    // Flush firing slits and a restrained sandbag lip.
    for(let i=0;i<4;i++){c.fillStyle='#10191d';c.fillRect(-23+i*13,2,9,5);}
    for(let i=0;i<5;i++){ellipse(c,-29+i*14,25,8,4,'#817e66','#b8b397');}
  }else if(e.type==='turret'){
    // Single rotating gun; add one tactical collar, not a second turret on top.
    c.save();c.rotate(e.turretAngle??e.angle??0);
    c.fillStyle='#283d42';c.fillRect(13,-8,10,16);
    c.fillStyle='#aab6ab';c.fillRect(20,-4,10,8);
    c.restore();
  }
  c.restore();
  // Metal panel reflection creates stronger 3/4 top-down depth.
  c.restore();
  if((e.type==='turret'||e.type==='radar'||e.type==='tech') && scene.power?.[e.team]?.low && e.progress>=1){
    c.fillStyle='#ff8866';c.textAlign='center';c.font='bold 11px monospace';c.fillText('OFFLINE',0,-r-29);
  }
  if(e.progress<1){c.fillStyle='#030a0cd8';c.fillRect(-r,-r-16,r*2,r*2+15);c.strokeStyle='#e9d08b';c.lineWidth=2;c.strokeRect(-r,-r-16,r*2,r*2+15);
    c.fillStyle='#e9c169';c.fillRect(-r,-r-23,r*2*e.progress,6);
    c.fillStyle='#fff0c5';c.font='bold 13px monospace';c.textAlign='center';c.fillText(Math.round(e.progress*100)+'%',0,0);
  }
  c.restore();
}
function drawUnit(e,p,t){
  const c=ctx,col=COLORS[e.team];
  const infantry=InfantryWeaponFacing.isInfantry(e.type);
  const desiredWeaponAngle=infantry ? InfantryWeaponFacing.target(e) : (e.turretAngle??e.angle??0);
  const facing=unitFacing.sample(e.id,e.angle??0,desiredWeaponAngle,t);
  const a=facing.body, turretAngle=facing.turret;
  const allied=clientAlly(team,e.team),armor=allied?'#506c62':'#826451',armor2=allied?'#7f9680':'#ac8370',dark='#17272b';
  c.save();c.translate(p.x,p.y);
  // Visual scale only: all infantry retain the same simulation radius, selection and hitbox.
  if(['ranger','rocket','shock'].includes(e.type))c.scale(.79,.79);
  ellipse(c,4,8,e.r+11,e.r*.72+6,'#0d211db3');
  c.rotate(a);
  if(e.type==='shock'){
    // Top-down SHOCK TROOPER: broad angular heavy armour, compact square blaster,
    // lateral energy packs. Nothing extends as a long, rounded forward barrel.
    c.rotate(turretAngle-a);
    ellipse(c,-5,5,17,12,'#101f29');
    // Sturdy boots make the trooper recognisably infantry, not a vehicle.
    for(const y of [-11,11]){
      poly(c,[[-20,y-6],[-6,y-6],[-5,y+5],[-20,y+5]],'#31464b','#abcac3',1.5);
    }
    // Angular shoulder pads and short side-mounted power cells.
    for(const side of [-1,1]){
      poly(c,[[-10,side*8],[-6,side*20],[11,side*20],[13,side*9]],'#466a77',col,2.3);
      c.fillStyle='#7efaff';c.fillRect(-2,side===1?15:-19,10,4);
      c.fillStyle='#143a48';c.fillRect(-9,side===1?20:-25,16,4);
    }
    poly(c,[[-13,-10],[8,-11],[16,-5],[16,6],[8,12],[-13,10]],'#1c3d4a','#d3e7e0',2.6);
    c.fillStyle=col;c.fillRect(-8,-8,9,16);
    c.fillStyle='#8afaff';c.fillRect(0,-6,8,12);
    // Distinct helmet and transverse visor behind the weapon.
    ellipse(c,-12,0,7.5,8,'#bdc7b9','#273e47',2);
    c.fillStyle='#78eaf7';c.fillRect(-12,-5,3,10);
    // Boxy, compact plasma blaster; short squared muzzle and two lateral rails.
    poly(c,[[11,-8],[23,-8],[27,-4],[27,4],[23,8],[11,8]],'#243b49','#cdeee7',2);
    c.fillStyle='#80f3ff';c.fillRect(20,-5,6,10);
    c.fillStyle='#0f313d';c.fillRect(27,-4,5,8);
  }else if(e.type==='ranger'||e.type==='rocket'){
    // Infantry rotates entirely toward its target (not just a muzzle).
    c.rotate(turretAngle-a);
    ellipse(c,-3,4,12,7,'#182521');
    c.fillStyle='#28393b';c.fillRect(-5,-6,9,13);
    ellipse(c,0,0,8.5,8,armor,col);
    ellipse(c,-3,-3,5,5,'#d5c6a7');
    c.fillStyle='#141f23';c.fillRect(5,-4,e.type==='rocket'?22:17,e.type==='rocket'?8:4);
    c.fillStyle=e.type==='rocket'?'#ddbb81':'#cfdbcb';c.fillRect(8,-2,e.type==='rocket'?18:13,e.type==='rocket'?4:2);
    if(e.type==='rocket'){c.fillStyle='#f9db8c';c.fillRect(26,-5,5,10);}
  }else if(e.type==='tank'){
    // Hull follows movement, turret follows the firing direction.
    for(const yy of [-20,11]){
      c.fillStyle='#111c1e';c.fillRect(-23,yy,47,11);
      for(let k=0;k<6;k++){c.fillStyle=k%2?'#5f6754':'#323c34';c.fillRect(-21+k*7,yy+2,5,7);}
    }
    poly(c,[[-24,-13],[13,-16],[26,-9],[26,12],[12,17],[-24,13]],armor,col,2);
    poly(c,[[-17,-10],[9,-13],[18,-7],[8,0],[-17,0]],armor2,'#aec3b6',1);
    c.fillStyle='#1f3333';c.fillRect(-16,3,31,6);
    c.save();c.rotate(turretAngle-a);
    c.fillStyle='#192d30';c.fillRect(-1,-6,43,12);
    c.fillStyle='#d3d5c1';c.fillRect(14,-3,39,6);
    c.fillStyle='#222e2b';c.fillRect(42,-6,10,12);
    poly(c,[[-15,-10],[4,-15],[17,-8],[18,8],[4,14],[-15,10]],armor2,col,2);
    ellipse(c,-1,0,6,5,'#314a46','#c5d3bf');c.restore();
    c.fillStyle='#e8c77b';c.fillRect(-20,-4,6,8);
  }else if(e.type==='siege'){
    // Six articulated legs distinguish artillery from tracked battle tanks.
    for(const xx of [-24,0,24])for(const side of [-1,1]){
      const y=side*14,footY=side*42;
      c.strokeStyle='#142529';c.lineWidth=10;c.lineCap='round';c.beginPath();c.moveTo(xx,y);c.lineTo(xx+(xx===0?0:Math.sign(xx)*10),side*29);c.lineTo(xx+(xx===0?0:Math.sign(xx)*18),footY);c.stroke();
      c.strokeStyle='#b2c1ab';c.lineWidth=4;c.beginPath();c.moveTo(xx,y);c.lineTo(xx+(xx===0?0:Math.sign(xx)*10),side*29);c.lineTo(xx+(xx===0?0:Math.sign(xx)*18),footY);c.stroke();
      ellipse(c,xx+(xx===0?0:Math.sign(xx)*10),side*29,5,5,'#1a2e32','#96e2d4',1.5);
      c.fillStyle='#263c3d';c.fillRect(xx+(xx===0?0:Math.sign(xx)*18)-7,footY-4,14,9);
    }
    c.lineCap='butt';
    poly(c,[[-32,-17],[21,-20],[37,-8],[37,12],[22,21],[-32,17]],armor,col,3);
    poly(c,[[-21,-13],[12,-13],[22,0],[12,13],[-21,13]],armor2,'#d2dcc9',2);
    c.save();c.rotate(turretAngle-a);c.fillStyle='#14252c';c.fillRect(-4,-10,52,20);c.fillStyle='#d5d5be';c.fillRect(20,-5,58,10);
    c.fillStyle='#82e3dc';c.fillRect(69,-7,9,14);poly(c,[[-17,-13],[20,-16],[28,0],[20,17],[-17,13]],armor2,col,2);c.restore();
  }else if(e.type==='scout'){
    c.fillStyle='#111e20';for(const [x,y] of [[-14,-13],[-14,13],[17,-13],[17,13]])ellipse(c,x,y,6,6,'#111817');
    poly(c,[[-19,-10],[10,-12],[25,-5],[25,6],[10,13],[-19,10]],armor,col,2);
    poly(c,[[-9,-8],[6,-9],[12,0],[4,9],[-9,8]],'#243739','#c8d7bd',1);
    c.save();c.rotate(turretAngle-a);
    c.fillStyle='#e1ddc6';c.fillRect(0,-2,34,4);ellipse(c,-2,0,9,9,armor2,col);c.restore();
  }else if(e.type==='mcv'){
    for(const yy of [-25,17]){c.fillStyle='#141e21';c.fillRect(-31,yy,62,11);for(let k=0;k<8;k++){c.fillStyle=k%2?'#57685c':'#36443b';c.fillRect(-28+k*8,yy+2,6,7);}}
    poly(c,[[-32,-19],[22,-21],[36,-10],[36,17],[-32,17]],armor,col,2);
    poly(c,[[-23,-15],[14,-16],[23,-6],[13,8],[-23,7]],'#81978a','#c6d2c2',1);
    c.fillStyle=col;c.fillRect(-6,-14,18,17);c.fillStyle='#f4d67e';c.fillRect(21,3,12,7);
    c.strokeStyle='#b5c2bc';c.lineWidth=3;c.beginPath();c.moveTo(-13,-10);c.lineTo(-13,-32);c.lineTo(3,-41);c.stroke();
  }else if(e.type==='harvester'){
    for(const yy of [-20,12]){c.fillStyle='#1a2728';c.fillRect(-24,yy,49,10);for(let k=0;k<6;k++){c.fillStyle='#677066';c.fillRect(-21+k*8,yy+3,4,4);}}
    poly(c,[[-25,-13],[16,-16],[29,-4],[29,15],[-25,14]],armor,col,2);
    poly(c,[[-18,-10],[6,-12],[13,8],[-18,10]],'#243b3e',armor2,1);
    c.fillStyle='#c7d0ba';c.fillRect(19,-10,15,20);
    c.fillStyle='#edc66f';c.fillRect(23,-8,5,16);
    if(e.carry>0){c.fillStyle='#f8c66b';c.fillRect(-11,-8,12,13);c.fillStyle='#fff2b2';c.fillRect(-8,-12,6,5);}
  }
  // APPROVED VISUAL REDESIGN — unit class is recognizable from its outline at low zoom.
  c.save();
  if(e.type==='ranger'){
    // Pointed helmet and rifle with visible barrel / stock.
    poly(c,[[-12,-5],[-8,-12],[2,-17],[11,-9],[8,-1]],'#b9c6b0',col,2);
    c.fillStyle='#17272b';c.fillRect(4,-5,9,7);
    c.fillStyle='#ddd4ae';c.fillRect(9,-2,28,3);
    c.fillStyle='#c5dccf';c.fillRect(27,-3,15,2);
    c.fillStyle=col;c.fillRect(-8,3,7,10);
  }else if(e.type==='rocket'){
    // Tall shoulder-mounted launcher, thick open muzzle and boxed ammunition pack.
    poly(c,[[-17,-11],[-17,-24],[-5,-24],[-5,-10]],'#394e42','#e5cf9a',2);
    c.fillStyle='#26363a';c.fillRect(-4,-17,42,13);
    c.fillStyle='#d9b879';c.fillRect(3,-13,31,5);
    ellipse(c,39,-11,6,8,'#1c292d','#eed18d',3);
    c.fillStyle='#fbe3a0';c.fillRect(-19,-17,3,6);
  }else if(e.type==='scout'){
    // Exposed wheels and tubular safety cage — no armored tank silhouette.
    for(const [x,y] of [[-19,-18],[-19,18],[18,-18],[18,18]])ellipse(c,x,y,9,9,'#111d1f','#889181',2);
    c.strokeStyle='#e2dcaf';c.lineWidth=3;c.beginPath();c.moveTo(-18,-14);c.lineTo(-5,-24);c.lineTo(18,-14);c.lineTo(19,15);c.lineTo(-14,15);c.closePath();c.stroke();
    c.fillStyle='#253c42';c.fillRect(-6,-6,15,12);
    c.fillStyle=col;c.fillRect(11,14,11,4);
  }else if(e.type==='tank'){
    // Extra side armor, angular turret and heavy short recoil collar.
    for(const y of [-20,18]){c.fillStyle='#a5af9d';for(let k=0;k<5;k++)c.fillRect(-20+k*9,y,6,3);}
    c.save();c.rotate(turretAngle-a);
    poly(c,[[-19,-14],[9,-20],[26,-10],[26,9],[9,19],[-19,13]],armor2,'#e0e0c4',3);
    c.fillStyle='#2b4448';c.fillRect(13,-8,34,16);
    c.fillStyle='#e7d6ad';c.fillRect(28,-4,31,8);
    c.fillStyle=col;c.fillRect(-14,-11,12,6);
    c.restore();
  }else if(e.type==='siege'){
    c.fillStyle=col;c.fillRect(-18,-12,26,6);
    c.save();c.rotate(turretAngle-a);
    poly(c,[[-12,-20],[15,-20],[29,-8],[29,10],[11,19],[-12,16]],'#4d7071','#d6e8d7',2);
    c.fillStyle='#d0d4bd';c.fillRect(20,-8,59,15);
    c.fillStyle='#aaf9f2';c.fillRect(75,-12,11,22);
    c.restore();
  }else if(e.type==='harvester'){
    // High open ore container and toothed front intake.
    poly(c,[[-18,-18],[10,-20],[20,-8],[12,13],[-18,11]],'#3c3930','#e9bf61',2);
    for(let k=0;k<3;k++){ellipse(c,-11+k*9,-8+(k%2)*3,6,5,'#daae4b','#ffe4a4',1);}
    poly(c,[[27,-22],[43,-18],[47,16],[30,20]],'#4c5250','#f6cd75',3);
    for(let y=-13;y<=13;y+=9){poly(c,[[35,y-4],[52,y],[35,y+4]],'#c5b688','#fce7a3',1);}
    c.fillStyle='#dfb34d';c.fillRect(-20,19,49,5);
  }else if(e.type==='mcv'){
    // Folded industrial crane, outriggers and command cab.
    poly(c,[[-15,-15],[11,-15],[20,7],[-15,7]],'#294e56','#9de5e5',2);
    c.strokeStyle='#e1c078';c.lineWidth=6;c.beginPath();c.moveTo(-21,-30);c.lineTo(22,-42);c.lineTo(39,-30);c.stroke();
    for(const x of [-26,29]){
      c.fillStyle='#8c968b';c.fillRect(x-6,-30,12,59);
      c.fillStyle='#e1c977';c.fillRect(x-9,-31,18,7);
    }
    c.fillStyle=col;c.fillRect(-13,-22,29,9);
  }
  c.restore();
  c.restore();
}

function drawMarkers(e,p,t){const c=ctx,col=COLORS[e.team],r=e.r||17,s=selected.has(e.id),hover=pointer.inside&&length(pointer.wx-e.x,pointer.wy-e.y)<r+8;
  if(s||hover){c.save();c.translate(p.x,p.y);c.strokeStyle=s?'#fff4c7':col;c.lineWidth=2/cam.z;
    const rad=r+9;for(let i=0;i<4;i++){const a=i*Math.PI/2;c.beginPath();c.arc(0,0,rad,a-.35,a+.35);c.stroke();}
    c.restore();}
  if(s||e.hp<e.maxHp*.82){const barW=Math.max(39,e.r*1.6),pct=Math.max(0,e.hp/e.maxHp);const bx=p.x-barW/2,by=p.y-e.r-23;
    c.fillStyle='#081b22';c.fillRect(bx,by,barW,5);c.fillStyle=pct<.3?'#ff7c73':COLORS[e.team];c.fillRect(bx,by,barW*pct,5);
  }
  if(s){const text=(names[e.type]||e.type).toUpperCase();c.textAlign='center';c.font='700 9px monospace';c.fillStyle='#d8e7df';c.fillText(text,p.x,p.y+e.r+23);}
}
function drawShots(s){const c=ctx;
  if(s.weapon==='sell'||s.weapon==='deploy'){const rad=95*(1-s.ttl/.45);c.strokeStyle=s.weapon==='deploy'?'#7cfce1':'#e4c18a';c.lineWidth=5;c.beginPath();c.arc(s.x,s.y,rad,0,Math.PI*2);c.stroke();return;}
  if(s.weapon==='explosion'){const rad=44*(1-s.ttl/.45);c.strokeStyle=`rgba(255,191,110,${s.ttl/.45})`;c.lineWidth=4;c.beginPath();c.arc(s.x,s.y,rad,0,Math.PI*2);c.stroke();return;}
  const endAlpha=clamp(s.ttl/.32,0,1),col=s.weapon==='rocket'?'#ffb772':s.weapon==='cannon'?'#fff0a9':s.weapon==='laser'?'#8affea':'#ecf4dc';
  c.globalAlpha=endAlpha;c.strokeStyle=col;c.lineWidth=s.weapon==='cannon'?5:2;c.shadowBlur=12;c.shadowColor=col;
  c.beginPath();c.moveTo(s.x,s.y);c.lineTo(s.tx,s.ty);c.stroke();c.shadowBlur=0;c.globalAlpha=1;
}
function drawMap(t){
  if(!scene)return;
  const c=ctx;c.setTransform(dimensions.dpr,0,0,dimensions.dpr,0,0);c.fillStyle='#15252b';c.fillRect(0,0,dimensions.w,dimensions.h);
  c.save();c.translate(dimensions.w/2,dimensions.h/2);c.scale(cam.z,cam.z);c.translate(-cam.x,-cam.y);
  c.drawImage(terrain,0,0,WORLD.w,WORLD.h);
  for(const ore of scene.ore)if(ore.amount>0&&visibleAt(ore.x,ore.y))drawOre(ore,t);
  // Shroud covers unexplored ground; previously seen ground remains dimmed.
  c.save();c.imageSmoothingEnabled=true;c.drawImage(fogCanvas,0,0,WORLD.w,WORLD.h);c.restore();
  const all=scene.entities.filter(canDisplay).slice().sort((a,b)=>a.y-b.y);
  for(const e of all){const p=currentPos(e);if(e.kind==='building')drawBuilding(e,p,t);else drawUnit(e,p,t);}
  for(const e of all)drawMarkers(e,currentPos(e),t);
  for(const e of all){
    if(e.team!==team||e.kind!=='building'||!['barracks','factory'].includes(e.type)||!e.rally)continue;
    if(!selected.has(e.id))continue;
    c.save();c.strokeStyle='#8bffdc';c.lineWidth=2;c.setLineDash([9,7]);c.beginPath();c.moveTo(e.x,e.y);c.lineTo(e.rally.x,e.rally.y);c.stroke();c.setLineDash([]);
    c.fillStyle='#76e9c4';c.beginPath();c.arc(e.rally.x,e.rally.y,8,0,Math.PI*2);c.fill();
    c.font='bold 16px monospace';c.textAlign='left';c.fillText('⚑ RALLY',e.rally.x+12,e.rally.y-12);c.restore();
  }
  if(rallyBuildingId!=null&&pointer.inside){c.save();c.strokeStyle='#83ffe0';c.lineWidth=2;c.beginPath();c.arc(pointer.wx,pointer.wy,17,0,Math.PI*2);c.stroke();c.restore();}
  for(const s of scene.shots)if(s.team===team||visibleAt(s.x,s.y))drawShots(s);
  for(const u of all){if(!selected.has(u.id)||u.team!==team||u.kind!=='unit'||!u.order)continue;const target=u.order.type==='attack'?scene.entities.find(e=>e.id===u.order.targetId):u.order;if(!target)continue;
    c.save();c.strokeStyle='#9bf8c099';c.lineWidth=1.5;c.setLineDash([7,6]);c.beginPath();c.moveTo(u.x,u.y);c.lineTo(target.x,target.y);c.stroke();c.setLineDash([]);c.beginPath();c.arc(target.x,target.y,9,0,Math.PI*2);c.stroke();c.restore();}
  if(buildMode && scene.buildJobs?.[team]?.ready && pointer.inside){const b=BUILDS[buildMode],r=b.r,there={x:pointer.wx,y:pointer.wy};
    const valid=visibleAt(there.x,there.y)&&scene.entities.some(e=>e.team===team&&e.type==='hq'&&e.progress>=1)&&there.x>70&&there.x<WORLD.w-70&&there.y>70&&there.y<WORLD.h-70&&
      !scene.entities.some(e=>length(e.x-there.x,e.y-there.y)<e.r+r+16)&&!scene.ore.some(o=>length(o.x-there.x,o.y-there.y)<r+55)&&![[0,0],[r*.64,0],[-r*.64,0],[0,r*.64],[0,-r*.64]].some(([dx,dy])=>clientWater(there.x+dx,there.y+dy))&&
      scene.entities.some(e=>e.team===team&&e.kind==='building'&&e.progress>=1&&length(e.x-there.x,e.y-there.y)<360);
    c.globalAlpha=.25;ellipse(c,there.x,there.y,r+10,r+10,valid?'#6bedd1':'#ff6767');c.globalAlpha=1;
    c.lineWidth=3;c.strokeStyle=valid?'#84ffdb':'#ff7c73';c.beginPath();c.arc(there.x,there.y,r+10,0,Math.PI*2);c.stroke();
    c.fillStyle=valid?'#96fff3':'#ff8880';c.textAlign='center';c.font='700 14px monospace';c.fillText(valid?'DEPLOY':'BLOCKED',there.x,there.y-r-25);
  }
  c.restore();
  if(drag){const x1=drag.x,y1=drag.y,x2=pointer.x,y2=pointer.y;if(length(x2-x1,y2-y1)>8){c.strokeStyle='#a3fff0';c.lineWidth=1;c.setLineDash([5,4]);c.strokeRect(x1,y1,x2-x1,y2-y1);c.setLineDash([]);c.fillStyle='#8ffff015';c.fillRect(x1,y1,x2-x1,y2-y1);}}
}
function drawMinimap(){
 if(!scene)return;
 for(const canvas of [mini,mobileMini]){
   const c=canvas===mini?mctx:mobileMctx,sw=canvas.width,sh=canvas.height,sx=sw/WORLD.w,sy=sh/WORLD.h;
   c.clearRect(0,0,sw,sh);
   if(!radarOnline){
     c.fillStyle='#08151b';c.fillRect(0,0,sw,sh);
     c.strokeStyle='#31505b';c.lineWidth=.6;
     for(let x=0;x<sw;x+=16){c.beginPath();c.moveTo(x,0);c.lineTo(x,sh);c.stroke();}
     for(let y=0;y<sh;y+=16){c.beginPath();c.moveTo(0,y);c.lineTo(sw,y);c.stroke();}
     c.strokeStyle='#547a7b';c.lineWidth=1.4;c.beginPath();c.arc(sw/2,sh/2,23,0,Math.PI*2);c.stroke();
     c.strokeStyle='#e1ae67';c.beginPath();c.moveTo(sw/2-12,sh/2-12);c.lineTo(sw/2+12,sh/2+12);c.stroke();
     c.fillStyle='#dfc69a';c.font='700 11px monospace';c.textAlign='center';c.fillText(radarStatus,sw/2,sh/2+42);
   }else{
     c.drawImage(terrain,0,0,sw,sh);
     c.drawImage(fogCanvas,0,0,sw,sh);
     c.fillStyle='#b88335';
     for(const ore of scene.ore){if(ore.amount<=0||!visibleAt(ore.x,ore.y))continue;c.beginPath();c.arc(ore.x*sx,ore.y*sy,2.8,0,Math.PI*2);c.fill();}
     for(const e of scene.entities){if(!canDisplay(e))continue;c.fillStyle=COLORS[e.team];const r=e.kind==='building'?3.8:2;c.fillRect(e.x*sx-r,e.y*sy-r,r*2,r*2);}
     const bx=cam.x-dimensions.w/(2*cam.z),by=cam.y-dimensions.h/(2*cam.z);
     c.strokeStyle='#fff4bb';c.lineWidth=2;c.strokeRect(bx*sx,by*sy,dimensions.w/cam.z*sx,dimensions.h/cam.z*sy);
   }
   attackAlertOverlay.drawMinimap(c,performance.now()/1000,sx,sy);
   c.strokeStyle='#e6e0bc70';c.lineWidth=1;c.strokeRect(.5,.5,sw-1,sh-1);
 }
 const header=document.querySelector('.radar-heading span:last-child');if(header)header.textContent=!radarOnline?'LOW POWER':radarFull?'FULL':'LIVE';
 const status=document.querySelector('.radar-live');if(status)status.textContent=radarOnline?'● LIVE':'● OFFLINE';
}

function animate(now){const dt=clamp((now-lastTime)/1000,0,.07);lastTime=now;
  if(!$('game').classList.contains('hidden')&&scene){
    const cameraSpeed=(keys.has('shift')?1000:670)*dt/cam.z;
    if(keys.has('w')||keys.has('arrowup'))cam.y-=cameraSpeed;if(keys.has('s')||keys.has('arrowdown'))cam.y+=cameraSpeed;
    if(keys.has('a'))cam.x-=cameraSpeed;
    if(keys.has('arrowleft'))cam.x-=cameraSpeed;if(keys.has('d')||keys.has('arrowright'))cam.x+=cameraSpeed;
    constrainCamera();
    const alive=new Set();for(const e of scene.entities){alive.add(e.id);const p=pos.get(e.id);if(!p)pos.set(e.id,{x:e.x,y:e.y});else{const k=1-Math.pow(.0001,dt);p.x+=(e.x-p.x)*k;p.y+=(e.y-p.y)*k;}}
    for(const id of pos.keys())if(!alive.has(id))pos.delete(id);
    unitFacing.prune(alive);
    drawMap(now/1000);
    if(frame++%3===0)drawMinimap();
    if(now-lastHud>270){lastHud=now;updateHud();}
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
if(location.search.includes('iron_test=1')||location.protocol==='about:')window.__ironDesktopTest={camera:()=>({...cam}),project:(x,y)=>toScreen(x,y),selected:()=>[...selected],rallyMode:()=>rallyBuildingId};
if(location.search.includes('iron_test=1')||location.protocol==='about:')window.__ironFogTest={visibleAt,exploredAt,canDisplay,recalcFog,explored,visible,get radarOnline(){return radarOnline;},get radarFull(){return radarFull;},get radarStatus(){return radarStatus;},techAvailable,drawMinimap,clientWater,paintTerrain};
const fromURL=null; // Standalone offline edition: solo play only.
if(fromURL&&/^[A-Z2-9]{5}$/i.test(fromURL)){const code=fromURL.toUpperCase();$('roomInput').value=code;connect({type:'join',code});}
  }
}

export { ClientApp };
