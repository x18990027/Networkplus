// 固定目标和方法。仅复制可由页面设置的请求头，Cookie 由浏览器决定。
function replayDraft(request) {
  const {method, postData, headers = []} = request;
  const url = new URL(request.url);
  const header = name => headers.find(h => h.name.toLowerCase() === name)?.value;
  const type = (header("content-type") || postData?.mimeType || "").split(";")[0].trim().toLowerCase();
  const editable = !["GET", "HEAD"].includes(method);
  const target = method + " " + url.origin + url.pathname;
  const query = url.search.slice(1);
  let error = "";
  if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
      !/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method)) {
    error = "不支持此地址或请求方法";
  } else if (header("content-encoding") || (editable && type &&
      !/^(text\/[^ ]+|application\/(?:[\w.-]+\+)?(?:json|xml)|application\/x-www-form-urlencoded)$/.test(type))) {
    error = "不支持文件、压缩或此类型的请求体";
  } else if ((postData || request.bodySize > 0 || Number(header("content-length")) > 0) &&
      (!editable || typeof postData?.text !== "string")) {
    error = "未捕获完整的原始请求体，无法重发";
  }
  let source = url.origin;
  try {
    source = new URL(header("origin") || header("referer") || url.origin).origin;
  } catch {
    error = "无法确认原页面来源";
  }
  const allowed = headers.filter(h => !/^(?:[:]|sec-|proxy-|(?:cookie2?|host|origin|referer|content-length|connection|accept-encoding|user-agent|transfer-encoding|upgrade|keep-alive|te|trailer|expect|date|via|access-control-request-.*)$)/i.test(h.name))
    .map(h => [h.name, h.value]);
  if (!header("content-type") && postData?.mimeType) allowed.push(["Content-Type", postData.mimeType]);
  const credentials = header("cookie") ? "include" : "same-origin";
  return {method, target, credentials, url:url.href, source, query, editable, type, error,
    body:postData?.text ?? "", hasBody:Boolean(postData), headers:allowed};
}

function replayExpression(draft, query, body, key) {
  if (draft.error) throw new Error(draft.error);
  if (/[\r\n#]/.test(query)) throw new Error("查询参数中的换行和 # 请先进行 URL 编码");
  const url = new URL(draft.url);
  url.search = query ? "?" + query : "";
  const options = {method:draft.method, headers:draft.headers, credentials:draft.credentials, redirect:"error"};
  if (draft.editable && (body || draft.hasBody)) {
    if (/[/+]json$/.test(draft.type)) {
      try { JSON.parse(body); } catch { throw new Error("请求体不是有效的 JSON"); }
    }
    options.body = body;
  }
  return `(${runReplay})(${[draft.source,url.href,options,key].map(v=>JSON.stringify(v)).join(",")})`;
}

// 此函数在被检查的页面执行。eval 不等待 Promise，用每次独立的临时键取回结果，
// 避免把同一 URL 的并发请求误认成重发。关闭面板后未取走的结果会自动过期。
function runReplay(source, url, options, key) {
  if (location.origin !== source) return false;
  const slot = {result:null};
  Object.defineProperty(window, key, {value:slot, configurable:true});
  setTimeout(() => { if (window[key] === slot) delete window[key]; }, 65000);
  const start = performance.now();
  (async () => {
    try {
      const response = await window.fetch(url, options);
      const type = response.headers.get("content-type") || "";
      let text = "", message = "";
      if (/^(image|video|audio)\/|octet-stream|application\/pdf/i.test(type)) message = "二进制响应，请在 Network 中查看";
      else if (/text\/event-stream/i.test(type)) message = "事件流请在 Network 中查看";
      else if (response.body) {
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let size = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) { text += decoder.decode(); break; }
          size += part.value.length;
          if (size > 2000000) {
            message = "响应超过 2 MB，请在 Network 中查看";
            text = "";
            reader.cancel().catch(()=>{});
            break;
          }
          text += decoder.decode(part.value, {stream:true});
        }
      }
      if (message && response.body && !response.body.locked) response.body.cancel().catch(()=>{});
      slot.result = {status:response.status, ms:Math.round(performance.now()-start), text, message};
    } catch {
      slot.result = {error:"无法读取重发结果，请检查网络、跨域策略或重定向。重试前请确认服务端状态。"};
    }
  })();
  return true;
}

function takeReplay(key) {
  const slot = window[key];
  if (!slot) return {error:"页面已切换或结果已过期，请查看请求记录"};
  if (slot.result) delete window[key];
  return slot.result;
}

if (typeof document !== "undefined") {
  const get = id => document.getElementById("replay-" + id);
  const dialog = document.getElementById("replay");
  const query = get("query"), body = get("body"), status = get("status"), send = get("send");
  const output = get("output"), info = get("info"), copy = get("copy");
  let draft, original, latest, current, project, timer, key;

  function show(result) {
    current = result;
    get("original").setAttribute("aria-pressed",String(result === original));
    get("latest").setAttribute("aria-pressed",String(result === latest));
    copy.disabled = !result.text;
    copy.textContent = "复制";
    const value = result.text && parseJson(result.text);
    const error = value && businessError(project, value);
    info.classList.toggle("failed", Boolean(error || result.error || result.status >= 400));
    info.textContent = result.error || (result.status != null
      ? [result.status ? "HTTP " + result.status : "无 HTTP 响应", Number.isFinite(result.ms) && result.ms >= 0 ? Math.round(result.ms)+" ms" : "", error].filter(Boolean).join(" · ")
      : result.title);
    if (result.text && result.text.length < 100000 && value !== undefined) {
      const formatted = document.createElement("pre");
      display(formatted,result.text,value);
      output.textContent = formatted.textContent;
    } else output.textContent = result.message || result.text || "响应体为空";
    output.scrollTop = 0;
  }
  function reset() {
    query.value = draft.query;
    body.value = draft.body;
    status.textContent = draft.error;
    send.disabled = Boolean(draft.error);
  }
  document.getElementById("edit-request").onclick = async () => {
    if (!selected || dialog.open) return;
    const entry = selected;
    project = matchesFor(entry).project;
    draft = replayDraft(entry.request);
    get("target").textContent = draft.target;
    get("type").textContent = draft.type;
    get("body-label").hidden = !draft.editable;
    reset();
    latest = {title:"尚未发送",message:"点击「发送请求」后，新响应会显示在这里。"};
    const kind = responseKind(entry);
    const initial = original = {status:entry.response.status,ms:entry.time,
      message:kind === "text" ? "正在读取…" : kind === "binary" ? "二进制响应" : "响应体为空"};
    show(initial);
    dialog.showModal();
    dialog.scrollTop = 0;
    (draft.body ? body : query).focus();
    if (kind !== "text") return;
    try {
      const data = await readBody(entry);
      initial.text = data?.text ? responseText(data.text,data.encoding) : "";
      initial.message = initial.text || entry.response.content?.size === 0 ? "" : "未能读取原始响应";
    } catch { initial.message = "未能读取原始响应"; }
    if (current === initial) show(initial);
  };
  get("original").onclick = () => show(original);
  get("latest").onclick = () => show(latest);
  copy.onclick = async () => {
    const result = current;
    try {
      await navigator.clipboard.writeText(result.text);
      if (current === result) copy.textContent = "已复制";
    } catch { copy.textContent = "复制失败"; }
  };
  get("reset").onclick = reset;
  get("close").onclick = () => dialog.close();
  function pending(value) {
    send.disabled = get("reset").disabled = body.readOnly = query.readOnly = value;
    send.textContent = value ? "发送中…" : "发送请求";
  }
  dialog.onclose = () => {
    clearTimeout(timer);
    key = draft = current = latest = original = null;
    pending(false);
    query.value = body.value = output.textContent = info.textContent = get("target").textContent = "";
  };
  send.onclick = () => {
    if (send.disabled || !draft) return;
    const id = "__networkpp_" + crypto.randomUUID();
    let expression;
    try { expression = replayExpression(draft,query.value,body.value,id); }
    catch (error) { status.textContent = error.message; return; }
    key = id;
    pending(true);
    status.textContent = "";
    show(latest = {title:"等待响应…",message:"关闭窗口不会撤销已发出的请求。"});
    output.scrollIntoView({block:"nearest"});
    const deadline = Date.now()+60000;
    function check(code, first) {
      chrome.devtools.inspectedWindow.eval(code,(value,exception) => {
        if (key !== id) return;
        if (exception) latest = {error:"页面执行失败，请检查控制台和请求记录"};
        else if (first && !value) latest = {error:"请回到原页面来源后重发"};
        else if (!first && value) latest = value;
        else if (Date.now() >= deadline) latest = {error:"等待超过 60 秒，请先查看请求记录，避免重复提交"};
        else {
          timer = setTimeout(()=>check(`(${takeReplay})(${JSON.stringify(id)})`,false),150);
          return;
        }
        pending(false);
        show(latest);
      });
    }
    check(expression,true);
  };
}
