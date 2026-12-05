import {parse} from '@babel/parser';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,resolve,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const core=resolve(root,'src/core');
const approvedPureServices=new Set(['src/services/cloud-core.js','src/services/sync-durability.js'].map(p=>resolve(root,p)));
const inside=(dir,path)=>path.startsWith(dir+sep);
function walk(node,fn){
 if(!node||typeof node!=='object')return;
 if(Array.isArray(node)){for(const x of node)walk(x,fn);return}
 if(node.type)fn(node);
 for(const [k,v] of Object.entries(node))if(!['loc','start','end','comments','leadingComments','trailingComments','innerComments','tokens'].includes(k))walk(v,fn);
}
export function inspectCoreImports(source,file){
 const violations=[];
 const fail=(node,reason)=>violations.push({file:relative(root,file),line:node.loc?.start.line??1,reason});
 const ast=parse(source,{sourceType:'module',plugins:/\.[cm]?tsx?$/.test(file)?(file.endsWith('.tsx')?['typescript','jsx']:['typescript']):['jsx'],createImportExpressions:true});
 const check=(node,spec)=>{
  if(spec?.type!=='StringLiteral'){fail(node,'nonliteral module dependency');return}
  const value=spec.value;
  if(!value.startsWith('.')){fail(node,'domain code must not import external UI/runtime dependencies');return}
  const target=resolve(dirname(file),value);
  if(!inside(core,target)&&!approvedPureServices.has(target))fail(node,'domain dependency outside approved core/pure services: '+value);
 };
 walk(ast,node=>{
  if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(node.type)&&node.source)check(node,node.source);
  if(node.type==='ImportExpression')check(node,node.source);
  if(node.type==='TSImportType')check(node,node.argument??node.source);
  if(node.type==='TSImportEqualsDeclaration'&&node.moduleReference.type==='TSExternalModuleReference')check(node,node.moduleReference.expression);
  if(node.type==='CallExpression'&&(node.callee.type==='Import'||node.callee.type==='Identifier'&&node.callee.name==='require'))check(node,node.arguments[0]);
 });
 return violations;
}
export function checkAgentContracts(){
 const violations=[];
 const scan=dir=>{for(const ent of readdirSync(dir,{withFileTypes:true})){
  const path=resolve(dir,ent.name);
  if(ent.isSymbolicLink()){violations.push({file:relative(root,path),line:1,reason:'symlink not allowed in core'});continue}
  if(ent.isDirectory())scan(path);
  else if(/\.[cm]?[jt]sx?$/.test(ent.name)){violations.push(...inspectCoreImports(readFileSync(path,'utf8'),path))}
 }};
 scan(core);
 return violations;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const failures=checkAgentContracts();
 for(const f of failures)console.error(f.file+':'+f.line+' '+f.reason);
 if(failures.length)process.exitCode=1;else console.log('Domain import boundaries passed');
}
