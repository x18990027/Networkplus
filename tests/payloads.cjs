const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const network = {};
const context = vm.createContext({chrome:{devtools:{network}}, URL,URLSearchParams,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync(require.resolve('../network.js'),'utf8'),context);
const {requestPayload,readBody,recoverBody,responseKind}=context;
const url = 'https://api.example.com/items';
assert.equal(requestPayload({method:'GET',url}),'');
assert.deepEqual(JSON.parse(requestPayload({url:url+'?page=1&x=1&x=2'})),{page:'1',x:['1','2']});
assert.deepEqual(JSON.parse(requestPayload({url,postData:{mimeType:'application/x-www-form-urlencoded',text:'a=1&a=2'}})),{a:['1','2']});
assert.equal(requestPayload({url,postData:{text:'{"id":9007199254740993}'}}),'{"id":9007199254740993}');
let calls=0;
const entry={startedDateTime:'2026-01-01T00:00:00.000Z',request:{url,method:'GET'},response:{status:200,content:{}},
 getContent(cb){calls++;cb(calls===1?'{"code":200}':'')}};
(async()=>{
 assert.equal(responseKind(entry),'text');
 assert.equal((await readBody(entry)).text,'{"code":200}');
 assert.equal((await readBody(entry)).text,'{"code":200}');
 assert.equal(calls,1);
 const alternate={...entry,response:{status:200,content:{text:'{"id":1}'}}};
 network.getHAR=cb=>cb({entries:[alternate]});
 assert.equal((await recoverBody(entry)).text,'{"id":1}');
 network.getHAR=cb=>cb({entries:[alternate,entry]});
 assert.equal(await recoverBody(entry),null);
 assert.equal(responseKind({...entry,response:{status:204}}),'empty');
 console.log('payloads PASS');
})()
