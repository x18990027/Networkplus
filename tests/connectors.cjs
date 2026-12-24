const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const src = fs.readFileSync(require.resolve("../connectors.js"),"utf8");
function probe(sendNativeMessage) {
  return vm.runInNewContext(src+"\nconnectors",{chrome:{runtime:{sendNativeMessage}},setTimeout,clearTimeout});
}
test("prefer current host, fall back only on failure",async()=>{
  const calls=[];
  const api=probe(async(host,msg)=>{
    assert.equal(msg.action,"ping");
    calls.push(host);
    return {connected:true};
  });
  assert.equal((await api.detect()).host,api.primary);
  assert.deepEqual(calls,[api.primary]);
  assert.equal((await api.detect(true)).legacy,true);
  assert.equal(calls[1],"local.network_plus");
});
test("old host can answer after a missing, broken or hanging current host",async()=>{
  for (const failed of [()=>{throw Error("not found")},()=>({connected:false}),()=>new Promise(()=>{})]) {
    const api=probe(host=>host===api.primary?failed():{connected:true});
    assert.equal((await api.detect(false,10)).legacy,true);
  }
});
test("distinguish missing registration from denied access",async()=>{
  const invalid=probe(()=>{throw Error("Specified native messaging host not found.")});
  assert.equal((await invalid.detect()).missing,true);
  const denied=probe(()=>{throw Error("Access to the specified native messaging host is forbidden.")});
  assert.equal((await denied.detect()).needsAccess,true);
});
