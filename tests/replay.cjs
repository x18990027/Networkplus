const assert = require('node:assert/strict');
const vm = require('node:vm');
const http = require('node:http');
const test = require('node:test');
const ctx = vm.createContext({URL});
vm.runInContext(require('node:fs').readFileSync(require.resolve('../replay.js'),'utf8'), ctx);
const {replayDraft, replayExpression} = ctx;
test('replay only explicit edits on the original page', async t => {
  const requests = [];
  const server = http.createServer(async (req,res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push([req.url,body,req.headers.cookie,req.headers['x-test']]);
    res.end('ok');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = {url:origin+'/api?page=1',method:'POST',headers:[
    {name:'Cookie',value:'old=1'}, {name:'X-Test',value:'ok'}, {name:':authority',value:'bad'}
  ],postData:{mimeType:'application/json',text:'{}'}};
  const draft = replayDraft(request);
  const body = '{"id":9223372036854775807,"text":"`$'+'{oops}"}';
  assert.throws(()=>replayExpression(draft,'','{'),/JSON/);
  const code = replayExpression(draft,'a=1&a=2',body);
  assert.equal(vm.runInNewContext(code,{location:{origin:'https://other.example'}}),false);
  let sent;
  const page = {location:{origin},window:{fetch:(...args)=>sent=fetch(...args)}};
  assert.equal(vm.runInNewContext(code,page),true);
  await (await sent).text();
  const get = replayDraft({method:'GET',url:request.url});
  vm.runInNewContext(replayExpression(get,'',''),page);
  await (await sent).text();
  const form = replayDraft({...request,postData:{mimeType:'application/x-www-form-urlencoded',text:'x=1'}});
  vm.runInNewContext(replayExpression(form,'','x=a+b'),page);
  await (await sent).text();
  assert.deepEqual(requests,[['/api?a=1&a=2',body,undefined,'ok'],['/api','',undefined,undefined],['/api','x=a+b',undefined,'ok']]);
  assert.ok(replayDraft({...request,postData:{mimeType:'multipart/form-data'}}).error);
  assert.ok(replayDraft({...request,postData:undefined,bodySize:5}).error);
});
