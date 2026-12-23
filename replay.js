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

function replayExpression(draft, query, body) {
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
  // eval 不等待 Promise。只返回启动状态，响应仍走现有的网络捕获流程。
  return `(() => {
    if (location.origin !== ${JSON.stringify(draft.source)}) return false;
    window.fetch(${JSON.stringify(url.href)}, ${JSON.stringify(options)}).catch(() => {});
    return true;
  })()`;
}

if (typeof document !== "undefined") {
  const get = id => document.getElementById("replay-" + id);
  const dialog = document.getElementById("replay");
  const query = get("query"), body = get("body"), status = get("status"), send = get("send");
  let draft, busy = false;
  function reset() {
    query.value = draft.query;
    body.value = draft.body;
    status.textContent = draft.error;
    send.disabled = Boolean(draft.error);
  }
  document.getElementById("edit-request").onclick = () => {
    if (!selected || busy) return;
    draft = replayDraft(selected.request);
    get("target").textContent = draft.target;
    get("type").textContent = draft.type;
    get("body-label").hidden = !draft.editable;
    reset();
    dialog.showModal();
    (draft.body ? body : query).focus();
  };
  get("reset").onclick = reset;
  get("close").onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    draft = null;
    query.value = body.value = get("target").textContent = "";
  };
  function pending(value) {
    busy = send.disabled = get("reset").disabled = get("close").disabled = value;
    body.readOnly = query.readOnly = value;
  }
  send.onclick = () => {
    if (busy || !draft) return;
    try {
      const expression = replayExpression(draft, query.value, body.value);
      pending(true);
      status.textContent = "正在发起请求…";
      chrome.devtools.inspectedWindow.eval(expression, (started, exception) => {
        pending(false);
        if (exception || !started) {
          status.textContent = exception ? "页面执行失败，请检查控制台和请求记录" : "请回到原页面来源后重发";
          return;
        }
        dialog.close();
        filter.value = "";
        viewDirectory(false);
        const notice = document.querySelector("#notice");
        clearTimeout(noticeTimer);
        notice.textContent = "已发起重发，请在请求记录中查看结果";
        noticeTimer = setTimeout(() => notice.textContent = "", 3000);
      });
    } catch (error) {
      pending(false);
      status.textContent = error.message;
    }
  };
}
