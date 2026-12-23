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
  const code = replayExpression(draft,'a=1&a=2',body,'job');
  assert.equal(vm.runInNewContext(code,{location:{origin:'https://other.example'}}),false);
  const page = vm.createContext({location:{origin},window:{fetch},performance,TextDecoder,
    setTimeout:(fn,ms)=>setTimeout(fn,ms).unref()});
  async function replay(expression) {
    assert.equal(vm.runInContext(expression,page),true);
    for (let i=0;i<100;i++) {
      const result = vm.runInContext(`(${ctx.takeReplay})("job")`,page);
      if (result) {
        assert.equal(result.status,200);
        assert.equal(result.text,'ok');
        assert.equal(page.window.job,undefined);
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.fail('missing response');
  }
  await replay(code);
  const get = replayDraft({method:'GET',url:request.url});
  await replay(replayExpression(get,'','','job'));
  const form = replayDraft({...request,postData:{mimeType:'application/x-www-form-urlencoded',text:'x=1'}});
  await replay(replayExpression(form,'','x=a+b','job'));
  assert.deepEqual(requests,[['/api?a=1&a=2',body,undefined,'ok'],['/api','',undefined,undefined],['/api','x=a+b',undefined,'ok']]);
  assert.ok(replayDraft({...request,postData:{mimeType:'multipart/form-data'}}).error);
  assert.ok(replayDraft({...request,postData:undefined,bodySize:5}).error);
});
