import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {build,manifest,bundle} from '../tools/build.js';
test('rebuild matches published index.html',()=>assert.equal(fs.readFileSync(build(),'utf8'),fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')));
test('bundle syntax',()=>assert.doesNotThrow(()=>new Function(bundle())));
for(const p of manifest.modules)test('native import '+p,async()=>{await import(new URL('../'+p,import.meta.url));});
