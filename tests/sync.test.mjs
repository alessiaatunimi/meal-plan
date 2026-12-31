import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/sync.js',import.meta.url),'utf8');
function setup(){
 const elements=new Map();const store=new Map();
 const context=vm.createContext({document:{querySelector(id){if(!elements.has(id))elements.set(id,{close(){},hidden:true});return elements.get(id)}},window:{addEventListener(){}},localStorage:{setItem(k,v){store.set(k,v)},getItem(k){return store.get(k)},removeItem(k){store.delete(k)}},setTimeout(){},clearTimeout(){},TextEncoder,console});
 vm.runInContext(source.slice(0,source.indexOf('(async()=>')),context);
 vm.runInContext(`let state={template:[{id:'a',name:'Food',target:2,icon:'x',tint:'#fff',grams:null}],weeks:{}};let storageKey='test';`,context);
 return {context,store,run:code=>vm.runInContext(code,context)};
}
test('validates backup structure and plan entries',()=>{
 const {run}=setup();assert.equal(run('validState(state)'),true);
 assert.equal(run("validState({...state,weeks:{'2026-11-23':{foods:state.template,ticks:{a:[true,null]},plan:[{id:'p',foodId:'a',day:0,meal:'lunch'}]}}})"),true);
 for(const code of ['null','{template:[],weeks:[]}',"{...state,template:[{...state.template[0],target:0}]}","{...state,weeks:{bad:{foods:[],ticks:{}}}}"]){assert.equal(run(`validState(${code})`),false)}
});
test('transaction rejects stale revisions without writing',async()=>{
 const {run,context}=setup();let writes=0;
 context.fake={runTransaction:async(db,fn)=>fn({get:async()=>({exists:()=>true,data:()=>({revision:4})}),set:()=>writes++}),serverTimestamp:()=>0};
 run('sdk=fake;cloudReady=true;cloudRevision=3;planRef={};');
 await run('pushCloud()');assert.equal(writes,0);assert.equal(run('cloudConflict'),true);assert.equal(run("document.querySelector('main').inert"),true);
});
test('successful save advances revision and clears pending flag',async()=>{
 const {run,context,store}=setup();let written;
 context.fake={runTransaction:async(db,fn)=>fn({get:async()=>({exists:()=>false}),set:(ref,data)=>written=data}),serverTimestamp:()=>123};
 run('sdk=fake;cloudReady=true;cloudRevision=0;planRef={};queueCloudSave();');assert.equal(store.get('test-pending'),'true');
 await run('pushCloud()');assert.equal(written.revision,1);assert.equal(run('cloudRevision'),1);assert.equal(store.has('test-pending'),false);
});
test('failed saves preserve pending changes',async()=>{
 const {run,context,store}=setup();context.fake={runTransaction:async()=>{throw Error('offline')}};
 run('sdk=fake;cloudReady=true;planRef={};queueCloudSave();');await run('pushCloud()');
 assert.equal(store.get('test-pending'),'true');assert.equal(run('retry.hidden'),false);
});
