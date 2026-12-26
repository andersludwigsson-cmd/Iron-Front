import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
export const manifest=JSON.parse(read('manifest.json'));
export function bundle(){
 const seen=new Set();
 const modules=manifest.modules.map(p=>{
  let s=read(p).replace(/^import \{ (.*?) \} from "(.*?)";$/gm,(_,names,rel)=>{
   const target=path.posix.normalize(path.posix.join(path.posix.dirname(p),rel));
   if(!seen.has(target))throw Error('Missing or out-of-order dependency '+target);
   return 'const { '+names+' } = __ironModules["'+target+'"];';
  }).replace(/^export \{ (\w+) \};$/gm,(_,name)=>'__ironExports.'+name+' = '+name+';');
  if(/^(import|export)\s/m.test(s))throw Error('Unsupported module syntax: '+p);
  seen.add(p);
  return '// '+p+'\n__ironModules["'+p+'"] = (() => {\n  const __ironExports = Object.create(null);\n'+s+'  return Object.freeze(__ironExports);\n})();\n'+(p===manifest.modules.at(-1)?'':'\n');
 });
 return read('shell/preamble.js')+modules.join('')+read('shell/entry.js');
}
export function build(){const html=read('shell/before.html')+bundle()+read('shell/after.html');const out=path.join(root,'dist',manifest.output);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html);return out;}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(build());
