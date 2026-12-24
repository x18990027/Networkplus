// 保留数字的原文。比较时对象键顺序无关，数组按下标匹配。
function jsonFields(raw) {
  const fields = new Map();
  if (!raw) return fields;
  try { JSON.parse(raw); } catch { return fields.set("$",raw); }
  const tokens = raw.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:]+/g);
  const stack = [];
  let path = "$";
  for (let i=0; i<tokens.length; i++) {
    const token = tokens[i];
    if (token === "}" || token === "]") { stack.pop(); continue; }
    if (token === ",") continue;
    const parent = stack.at(-1);
    path = parent?.path || "$";
    if (parent?.object) {
      const key = JSON.parse(token);
      path += /^[a-zA-Z_$][\w$]*$/.test(key) ? "."+key : "["+token+"]";
      i += 2;
    } else if (parent) path += "[" + parent.index++ + "]";
    const value = tokens[i];
    if (value === "{" || value === "[") {
      if (tokens[i+1] === "}" || tokens[i+1] === "]") fields.set(path,value+tokens[i+1]);
      stack.push({path,object:value === "{",index:0});
    } else fields.set(path,value);
  }
  return fields;
}

function diffFields(before,after) {
  const left = jsonFields(before), right = jsonFields(after);
  const changes = [];
  for (const path of new Set([...left.keys(),...right.keys()])) {
    if (left.get(path) !== right.get(path)) changes.push([path,left.get(path),right.get(path)]);
  }
  return changes;
}

function endpoint(req) {
  const url = new URL(req.url);
  return req.method + " " + url.origin + url.pathname;
}

function duplicateCounts(records) {
  const counts = new WeakMap(), last = new Map();
  for (const item of records) {
    const req = item.request;
    const time = Date.parse(item.startedDateTime);
    if (!Number.isFinite(time) || (req.bodySize > 0 && !req.postData) ||
        (req.postData && req.postData.text == null && !req.postData.params)) continue;
    const signature = JSON.stringify([req.method,req.url,req.postData?.text ?? req.postData?.params]);
    let group = last.get(signature);
    if (!group || time-group.start > 1000) {
      group = {start:time, count:0};
      last.set(signature,group);
    }
    group.count++;
    counts.set(item,group);
  }
  return counts;
}

function recognizeValue(value) {
  if (/^(?:[12]\d{9}|[12]\d{12})$/.test(value)) {
    return ["时间戳",new Date(Number(value)*(value.length === 10 ? 1000 : 1)).toLocaleString("zh-CN",{hour12:false})];
  }
  if (/^\s*[{[]/.test(value)) {
    try { JSON.parse(value); return ["嵌套 JSON",value]; } catch {}
  }
  if (/%[\da-f]{2}/i.test(value)) {
    try { return ["URL 解码",decodeURIComponent(value)]; } catch {}
  }
}

function findValues(raw,needle) {
  const paths = [];
  for (const [path,token] of jsonFields(raw)) {
    let value = token;
    if (token.startsWith('"')) {
      try { value = JSON.parse(token); } catch {}
    }
    if (value === needle) paths.push(path);
  }
  return paths;
}

// 大报文在独立线程计算，面板可以随时终止本次对比。
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = ({data})=>self.postMessage(diffFields(data[0],data[1]));
}

// 列表只展示匹配的字段名，不把请求头、Cookie 或正文里的值带到列表。
function matchedField(text,needle) {
  if (!text || !needle || !/^\s*[{[]/.test(text) || (!text.includes("\\u") && !text.toLowerCase().includes(needle))) return "";
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"\s*(:?)/g)) {
    if (!match[1]) continue;
    let key;
    try { key = JSON.parse(match[0].slice(0,-1)); } catch { continue; }
    if (typeof key === "string" && key.toLowerCase().includes(needle)) return key;
  }
  return "";
}
