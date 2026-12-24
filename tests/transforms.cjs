const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const api = vm.runInNewContext(fs.readFileSync(require.resolve("../transforms.js"),"utf8")+"\npacketTransforms",
  {TextEncoder,TextDecoder,crypto:require("node:crypto").webcrypto});
const fixture = {version:2,input:"value",request:[["out","slice",{$:"input"},0,null]]};
test("local instructions accept only known operations with backward references",()=>{
  api.validate(fixture);
  for (const step of [["a","script","input"],["b","slice",{$:"unknown"},0,4],
    ["input","utf8","text"],["test","constructor","input"],["test","concat",{$:"reply"},{$:"input"}]]) {
    assert.throws(()=>api.validate({...fixture,request:[step,...fixture.request]}));
  }
  assert.throws(()=>api.validate({...fixture,request:[]}));
  assert.throws(()=>api.validate({...fixture,request:[["bad","importKey","raw",{$:"input"},"x",true,[]]]}));
});
test("malformed credentials cannot be staged",async()=>{
  await assert.rejects(api.prepare({...fixture,credential:{jwk:{}}}));
});
