// Only built-in byte operations. Imported records never supply JS, URLs or module names.
const packetTransforms = (() => {
  const staged = new Map();
  const encoder = new TextEncoder();
  // A small, non-looping data language. No JS evaluation, module loading or network access.
  const arities = new Map([
    ["slice",3],["concat",2],["utf8",1],["base64url",1],
    ["importKey",5],["deriveBits",3],["sign",3],["decrypt",3],["digest",2]
  ]);
  const check = valid=>{ if (!valid) throw Error("报文处理配置无效，请检查字段和步骤"); };
  const decode = s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  function encode(bytes) {
    check(bytes.length <= 32768);
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }
  function resolve(value,env,depth=0) {
    check(depth<=8);
    if (value === null || typeof value !== "object") return value;
    if (Object.hasOwn(value,"$")) {
      check(Object.keys(value).length===1 && env.has(value.$));
      return env.get(value.$);
    }
    const nested = child=>resolve(child,env,depth+1);
    if (Array.isArray(value)) return value.map(nested);
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,nested(v)]));
  }
  function validate(rule) {
    check(rule?.version===2 && typeof rule.input==="string" && rule.input.length);
    check(!rule.reply || typeof rule.reply==="string");
    const env = new Map([["input",true],["empty",true]]);
    if (rule.credential) env.set("credential",true);
    for (const section of ["request","response"]) {
      if (section==="response") {
        if (!rule.response) continue;
        check(rule.reply);
        env.set("reply",true);
      }
      const steps = rule[section];
      check(Array.isArray(steps) && steps.length>0 && steps.length<=32);
      for (const step of steps) {
        check(Array.isArray(step));
        const [name,op,...args] = step;
        check(typeof name==="string" && /^[a-z]\w{0,31}$/i.test(name) && name!=="reply" && !env.has(name));
        check(arities.get(op)===args.length);
        if (op==="importKey") check(args[3]===false && ["raw","spki"].includes(args[0]));
        if (op==="deriveBits") check(Number.isInteger(args[2]) && args[2]>0 && args[2]<=4096 &&
          ["ECDH","HKDF"].includes(args[0]?.name));
        if (op==="slice") check(Number.isSafeInteger(args[1]) && (args[2]===null || Number.isSafeInteger(args[2])));
        if (op==="utf8") check(typeof args[0]==="string" && args[0].length<=4096);
        resolve(args,env);
        env.set(name,true);
      }
    }
  }
  async function prepare(rule) {
    validate(rule);
    let credential;
    if (rule.credential) {
      const {jwk,algorithm,usages} = rule.credential;
      try { credential = await crypto.subtle.importKey("jwk",jwk,algorithm,false,usages); }
      catch { throw Error("无法加载本机凭据"); }
    }
    const id = crypto.randomUUID();
    staged.set(id,{input:rule.input,reply:rule.reply,request:rule.request,response:rule.response,credential});
    return id;
  }

  // Only an opaque reference goes into project snapshots. Keys stay non-extractable.
  function transaction(mode,work) {
    return new Promise((resolve,reject)=>{
      const open = indexedDB.open("network-plus-transforms",1);
      open.onupgradeneeded = ()=>open.result.createObjectStore("rules");
      open.onerror = ()=>reject(Error("无法打开本机报文配置库"));
      open.onsuccess = ()=>{
        const db = open.result;
        const tx = db.transaction("rules",mode);
        const request = work(tx.objectStore("rules"));
        tx.oncomplete = ()=>{db.close();resolve(request?.result);};
        tx.onabort = ()=>{db.close();reject(Error("报文配置未保存，请检查本机存储"));};
      };
    });
  }
  async function commit(items) {
    const pending = items.map(i=>i.transformId).filter(id=>staged.has(id));
    if (pending.length) await transaction("readwrite",store=>{
      for (const id of pending) store.put(staged.get(id),id);
    });
  }
  function discard(ids) {
    if (ids.length) return transaction("readwrite",store=>{for (const id of ids) store.delete(id);});
  }

  async function execute(steps,env) {
    let value, total = 0;
    for (const [name,op,...params] of steps) {
      check(arities.get(op)===params.length);
      const args = resolve(params,env);
      const [a,b,c] = args;
      switch (op) {
        case "slice": value = a.subarray(b,c ?? a.length); break;
        case "utf8": value = encoder.encode(a); break;
        case "base64url": value = encoder.encode(encode(a)); break;
        case "concat":
          check(a instanceof Uint8Array && b instanceof Uint8Array && a.length+b.length<=1048576);
          value = new Uint8Array(a.length+b.length);
          value.set(a); value.set(b,a.length); break;
        default:
          value = await crypto.subtle[op](...args);
          if (value instanceof ArrayBuffer) value = new Uint8Array(value);
      }
      total += value.byteLength || 0;
      check(total<=64*1024*1024);
      env.set(name,value);
    }
    check(value instanceof Uint8Array);
    return new TextDecoder("utf-8",{fatal:true}).decode(value);
  }
  function envelope(raw,field) {
    let body;
    try {body = JSON.parse(raw);} catch {return;}
    if (body && Object.keys(body).length===1 && Object.hasOwn(body,field) && typeof body[field]==="string") return body[field];
  }
  const cache = new WeakMap();
  async function process(entry,id,raw) {
    const rule = await transaction("readonly",store=>store.get(id));
    if (!rule) throw Error("请重新导入含报文规则的配置");
    const input = envelope(entry.request.postData?.text,rule.input);
    if (input == null) return null;
    const reply = rule.reply && envelope(raw,rule.reply);
    const bytes = new Map([["input",decode(input)],["empty",new Uint8Array()]]);
    if (rule.credential) bytes.set("credential",rule.credential);
    const request = await execute(rule.request,bytes);
    if (reply == null || !rule.response?.length) return {request};
    bytes.set("reply",decode(reply));
    return {request,response:await execute(rule.response,bytes)};
  }
  function read(entry,id,raw) {
    const existing = cache.get(entry);
    if (existing?.id === id && existing.raw === raw) return existing.result;
    const result = process(entry,id,raw);
    cache.set(entry,{id,raw,result});
    return result;
  }
  return {prepare,commit,discard,read,validate,clear:()=>staged.clear()};
})();
