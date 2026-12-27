import test from 'node:test';
import assert from 'node:assert/strict';
import { ConstructionSystem } from '../src/engine/ConstructionSystem.js';
function setup(ready=true,reach=true){
 const errors=[];const g={players:[{}],credits:[1000],buildJobs:[{type:'barracks',ready,remaining:ready?0:5,total:5}],entities:[],matchStats:[{buildingsBuilt:0,buildingsBuiltByType:{}}]};
 const system=new ConstructionSystem({BUILDINGS:{barracks:{cost:480,r:30,name:'Barracks'}},hasHQ:()=>false,unlocked:()=>false,asType:()=>true,occupied:()=>false,nearOre:()=>false,hasConstructionReach:()=>reach,makeEntity:(type,team,x,y)=>({type,team,x,y}),statCount:()=>{},msg:()=>{},send:(_,m)=>errors.push(m),W:2000,H:2000});
 return {system,g,errors};
}
test('paid ready building survives loss of HQ and prerequisite',()=>{const {system,g}=setup();system.placeBuild(g,0,{x:300,y:300});assert.equal(g.entities.length,1);assert.equal(g.buildJobs[0],null);assert.equal(g.credits[0],1000);});
test('ready building still needs valid reach',()=>{const {system,g,errors}=setup(true,false);system.placeBuild(g,0,{x:300,y:300});assert.equal(g.entities.length,0);assert.ok(g.buildJobs[0]);assert.equal(errors.length,1);});
test('unfinished construction pauses without HQ',()=>{const {system,g}=setup(false);system.advance(g,10);system.placeBuild(g,0,{x:300,y:300});assert.equal(g.buildJobs[0].remaining,5);assert.equal(g.entities.length,0);});
test('new construction still requires HQ',()=>{const {system,g,errors}=setup();g.buildJobs[0]=null;system.prepareBuild(g,0,{unitType:'barracks'});assert.equal(g.buildJobs[0],null);assert.equal(g.credits[0],1000);assert.equal(errors.length,1);});
