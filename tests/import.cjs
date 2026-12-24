const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = vm.createContext({
  document:{querySelector:()=>({addEventListener(){}})},window:{addEventListener(){}},URL
});
for (const name of ["routes","settings"]) {
  vm.runInContext(fs.readFileSync(require.resolve("../"+name+".js"),"utf8"),ctx);
}
const parse = data=>ctx.parseProjectFile(JSON.stringify(data));
test("import normalizes snapshots and keeps same-name projects by default",()=>{
  const base = parse([{name:"shop",ports:8080}]);
  const incoming = parse({items:[{name:"shop",ports:9090},{name:"cart",prefixes:"/cart",enabled:false}],savedAt:1});
  const merged = ctx.mergeProjectLists(base,incoming,false);
  assert.equal(merged.length,2);
  assert.equal(merged[0].ports,"8080");
  assert.equal(merged[1].enabled,false);
  assert.equal(ctx.mergeProjectLists(base,incoming,true)[0].ports,"9090");
  assert.deepEqual(parse({items:merged}),merged);
});
test("reject invalid configurations before merging",()=>{
  for (const data of [[],[null],[{name:"bad",ports:65536}],[{name:"bad",dir:"/tmp",scope:"../"}],
      [{name:"bad",ports:80,enabled:"false"}],[{name:"a",ports:80},{name:" a ",ports:81}]]) {
    assert.throws(()=>parse(data));
  }
});
