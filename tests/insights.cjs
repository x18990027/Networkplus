const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const api = vm.createContext({URL});
vm.runInContext(fs.readFileSync(require.resolve("../insights.js"),"utf8"),api);
const plain = rows => Array.from(rows, row=>Array.from(row));
test("Diff compares nested values, ordering, missing keys and lossless IDs",()=>{
  const a = '{"order":[{"id":9223372036854775806,"a.b":null},true],"extra":[],"name":"a"}';
  const b = '{"name":"a","order":[{"id":9223372036854775807},false],"extra":{}}';
  assert.deepEqual(plain(api.diffFields(a,b)),[
    ["$.order[0].id","9223372036854775806","9223372036854775807"],
    ['$.order[0]["a.b"]',"null",undefined],["$.order[1]","true","false"],["$.extra","[]","{}"]
  ]);
  assert.deepEqual(plain(api.diffFields('{"b":1,"a":2}','{"a":2,"b":1}')),[]);
  assert.deepEqual(plain(api.diffFields("[1,2]","[2,1]")),[["$[0]","1","2"],["$[1]","2","1"]]);
  assert.deepEqual(plain(api.diffFields("abc","def")),[["$","abc","def"]]);
});
test("Trace matches complete field values only",()=>{
  const raw = '{"id":123,"size":"1234","arr":[123,"123","a\\\"b"],"123":1}';
  assert.deepEqual([...api.findValues(raw,"123")],["$.id","$.arr[0]","$.arr[1]"]);
  assert.deepEqual([...api.findValues(raw,'a"b')],["$.arr[2]"]);
});
test("duplicates use one second windows and compare payload and query",()=>{
  const row=(ms,text="a",url="https://example.org/x?a=1")=>({
    startedDateTime:new Date(ms).toISOString(), request:{method:"PATCH",url,postData:{text}}
  });
  const rows=[row(0),row(150,"z"),row(200,"a","https://example.org/x?a=2"),row(1000),row(1001)];
  const counts=api.duplicateCounts(rows);
  assert.deepEqual(rows.map(item=>counts.get(item).count),[2,1,1,2,1]);
  assert.equal(api.endpoint(rows[0].request),"PATCH https://example.org/x");
});
test("timestamps, embedded JSON and URL values",()=>{
  assert.equal(api.recognizeValue("1700000000")[1],api.recognizeValue("1700000000000")[1]);
  assert.equal(api.recognizeValue('{"x":1}')[0],"嵌套 JSON");
  assert.equal(api.recognizeValue("%E4%B8%AD")[1],"中");
  assert.equal(api.recognizeValue("%ab"),undefined);
});
test("field hints find nested, case-insensitive and escaped keys without exposing values",()=>{
  assert.equal(api.matchedField('{"x":[{"orderID":"sensitive"}]}',"orderid"),"orderID");
  assert.equal(api.matchedField('{"x":"orderId"}',"orderid"),"");
  assert.equal(api.matchedField('{"\\u0069d":1}',"id"),"id");
  assert.equal(api.matchedField('{"x":"[a]"}',"[a]"),"");
});
