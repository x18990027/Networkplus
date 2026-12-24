const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = name=>fs.readFileSync(require.resolve("../"+name+".js"),"utf8");
function fixture() {
  const stub = {querySelectorAll:()=>[],querySelector:()=>stub,addEventListener(){},firstElementChild:{},lastElementChild:{}};
  const ctx = vm.createContext({document:stub,window:stub,URL,URLSearchParams,
    PROJECTS:{a:{transformId:"A"},b:{transformId:"B"},plain:{}},
    matchesFor:item=>({project:item.project}),responseText:text=>text,
    packetTransforms:{read:async(item,id,raw)=>{
      if (raw==="broken") throw Error("unavailable");
      return {request:JSON.stringify({sharedField:id}),response:raw?'{"found":1}':null};
    }}});
  for (const name of ["network","insights","tools"]) vm.runInContext(source(name),ctx);
  return ctx;
}
test("scan uses each entry's project even without a selected request",async()=>{
  const ctx=fixture();
  const items=["a","b","plain"].map(project=>({project,request:{url:"https://example.org",postData:{text:"{}"}},response:{status:200,content:{text:"{}"}}}));
  const state=ctx.state={needle:"sharedfield",exact:false,hits:new WeakMap(),unprocessed:0};
  vm.runInContext("scanState=state",ctx);
  await Promise.all(items.map(item=>ctx.scanEntry(state,item)));
  assert.deepEqual(items.map(i=>state.hits.get(i).length),[1,1,0]);
  state.exact=true;
  state.needle="B";
  await Promise.all(items.map(item=>ctx.scanEntry(state,item)));
  assert.deepEqual(items.map(i=>state.hits.get(i).length),[0,1,0]);
  const broken={...items[1],response:{status:200,content:{text:"broken"}}};
  await ctx.scanEntry(state,broken);
  assert.equal(state.unprocessed,1);
  assert.equal(state.hits.get(broken).length,1);
});
