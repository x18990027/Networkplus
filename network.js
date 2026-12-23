function isJsonRequest(entry) {
  return [entry.request.postData?.mimeType, entry.response.content?.mimeType]
    .some(type => /(?:\/|\+)json(?:\s*;|$)/i.test(type ?? ""));
}

function isApiRequest(entry) {
  const type = entry._resourceType || entry.response._resourceType;
  const dest = entry.request.headers?.find(h=>h.name.toLowerCase()==="sec-fetch-dest")?.value;
  return isJsonRequest(entry) || ["xhr", "fetch"].includes(type) ||
    (!type && (dest === "empty" || Boolean(entry.request.postData)));
}

function responseKind(entry) {
  const status = entry.response.status;
  if (entry.request.method === "HEAD" || [204,205,304].includes(status)) return "empty";
  const type = entry.response.content?.mimeType || "";
  if (/^(image|audio|video|font)\/|^application\/(octet-stream|pdf|zip|vnd\.ms-|vnd\.openxmlformats)/i.test(type)) return "binary";
  return "text";
}

// DevTools 的响应体可能在切换面板或页面跳转后被回收。只读已捕获的请求，绝不重发接口。
function readCaptured(entry) {
  const inline = entry.response.content;
  if (inline?.text) return Promise.resolve({text:inline.text, encoding:inline.encoding});
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 4500);
    try {
      entry.getContent((text, encoding) => {
        clearTimeout(timer);
        const error = chrome.runtime?.lastError;
        resolve(typeof text === "string" && (text || !error) ? {text, encoding} : null);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

const bodyReads = new WeakMap();
function readBody(entry) {
  if (entry.readCapturedBody) return entry.readCapturedBody();
  if (!bodyReads.has(entry)) {
    const read = readCaptured(entry).then(result => {
      // 空结果不长期缓存，允许下一次选择重新读取。
      if (!result?.text || result.text.length > 2000000) bodyReads.delete(entry);
      return result;
    });
    bodyReads.set(entry, read);
  }
  return bodyReads.get(entry);
}

async function recoverBody(entry) {
  const network = chrome.devtools.network;
  if (!entry.startedDateTime || !network.getHAR) return null;
  const original = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 2500);
    network.getHAR(log => {
      clearTimeout(timer);
      const matches = log?.entries?.filter(other =>
        other.startedDateTime === entry.startedDateTime &&
        other.request.method === entry.request.method && other.request.url === entry.request.url &&
        other.response.status === entry.response.status);
      resolve(matches?.length === 1 ? matches[0] : null);
    });
  });
  return original ? readCaptured(original) : null;
}

function requestPayload(req) {
  const post = req.postData;
  const form = /(?:urlencoded|multipart\/form-data)/i.test(post?.mimeType || "");
  if (post?.text && !form) return post.text;
  let pairs;
  if (post?.params?.length) pairs = post.params.map(p => [p.name,p.value ?? p.fileName ?? ""]);
  else if (post?.text && /urlencoded/i.test(post.mimeType)) pairs = new URLSearchParams(post.text);
  else if (post?.text) return post.text;
  else pairs = req.queryString?.length ? req.queryString.map(p=>[p.name,p.value]) : new URL(req.url).searchParams;
  const values = Object.create(null);
  for (const [key,value] of pairs) {
    values[key] = Object.hasOwn(values,key) ? [].concat(values[key],value) : value;
  }
  return Object.keys(values).length ? JSON.stringify(values) : "";
}

// DevTools 在请求完成时回调，按发起时间插入，避免慢请求排到后面。
function appendByStartTime(list, batch) {
  list.push(...batch);
  list.sort((a,b) => (Date.parse(a.startedDateTime) || 0) - (Date.parse(b.startedDateTime) || 0));
  return list.splice(0, Math.max(0, list.length - 150));
}
