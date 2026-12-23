const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let record, show, hide;
const context = vm.createContext({setTimeout,clearTimeout,chrome:{devtools:{
  network:{onRequestFinished:{addListener(fn){record=fn;}}},
  panels:{create(name,icon,url,done){done({
    onShown:{addListener(fn){show=fn;}},onHidden:{addListener(fn){hide=fn;}}
  });}}
}}});
for (const file of ['network','devtools']) vm.runInContext(fs.readFileSync(require.resolve('../'+file+'.js'),'utf8'),context);
const entry = id => ({id,request:{},response:{content:{mimeType:'application/json'}},getContent:cb=>cb(id)});
record(entry(1));
record({request:{},response:{content:{mimeType:'image/png'}}});
let ready;
const view = {addEventListener(name,fn){ready=fn;}};
show(view);
record(entry(2));
const seen=[];
view.receiveApiRequests=batch=>batch.forEach(item=>item.getContent(id=>seen.push(id)));
ready();
record(entry(3));
hide();
record(entry(4));
assert.deepEqual(seen,[1,2,3]);
show(view);
hide();
show(view);
assert.deepEqual(seen,[1,2,3,4]);
hide();
for(let i=0;i<160;i++) record(entry(i));
show(view);
assert.equal(seen.length,154);
assert.equal(seen[4],10);

hide();
for (const id of [3,1,2]) record({...entry(id),startedDateTime:new Date(id*1000).toISOString()});
show(view);
assert.deepEqual(seen.slice(-3),[1,2,3]);
