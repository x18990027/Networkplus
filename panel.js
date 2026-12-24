const filter = document.querySelector("#filter");
const list = document.querySelector("#requests");
const placeholder = document.querySelector("#placeholder");
const requestBody = document.querySelector("#request");
const responseBody = document.querySelector("#response");
const entries = [];
let selected;
const decodeStatus = document.querySelector("#decode-status");
let revision = 0;

function parseJson(content) {
  if (content) {
    try {
      return JSON.parse(content);
    } catch {
      return undefined;
    }
  }
}

let failures = new WeakMap();
let inspected = new WeakSet();
const pendingChecks = new Set();
let runningChecks = 0;

function responseText(content, encoding) {
  return encoding === "base64" && content ? new TextDecoder().decode(Uint8Array.from(atob(content), char => char.charCodeAt(0))) : content;
}

function markFailed(entry, reason) {
  if (failures.has(entry)) return;
  failures.set(entry, reason);
  const button = buttons.get(entry);
  if (button) {
    button.classList.add("failed");
    button.title = reason + "\n" + button.title;
  }
}

// 限制补录历史请求时的并发量。读取失败不代表服务端报错。
async function inspectResponse(entry, project, generation = inspected) {
  const content = await readBody(entry);
  if (!content || !entries.includes(entry)) return;
  const raw = responseText(content.text,content.encoding);
  const id = PROJECTS[project]?.transformId;
  const decoded = id ? await packetTransforms.read(entry,id,raw) : null;
  const body = parseJson(decoded?.response ?? raw);
  if (generation !== inspected) return;
  const error = businessError(project, body);
  if (error) markFailed(entry, "业务失败 · " + error);
}

function checkFailures(batch) {
  for (const entry of batch) {
    if (inspected.has(entry)) continue;
    const {status, _error} = entry.response;
    if (status === 0 || status >= 400 || _error || entry._error) {
      inspected.add(entry);
      markFailed(entry, _error || entry._error || (status ? "HTTP " + status : "网络请求失败"));
      continue;
    }
    if (responseKind(entry) !== "text" || status < 200 || status >= 300) continue;
    if (!matchesFor(entry).project && !lookup) continue;
    inspected.add(entry);
    pendingChecks.add(entry);
  }
  drainChecks();
}

function drainChecks() {
  while (runningChecks < 3 && pendingChecks.size) {
    const entry = pendingChecks.values().next().value;
    pendingChecks.delete(entry);
    if (!entries.includes(entry)) continue;
    runningChecks++;
    inspectResponse(entry, matchesFor(entry).project).catch(() => {}).finally(() => {
      runningChecks--;
      drainChecks();
    });
  }
}

const originalView = document.querySelector("#view-original");
const editRequest = document.querySelector("#edit-request");
function resetTransform() {
  originalView.hidden = true;
  originalView.onclick = null;
  editRequest.disabled = false;
  editRequest.title = "";
}
async function transformSelection(entry,raw,currentRevision) {
  const id = PROJECTS[matchesFor(entry).project]?.transformId;
  if (!id) return;
  editRequest.disabled = true;
  editRequest.title = "处理后的报文仅供查看";
  decodeStatus.textContent = "本机处理中…";
  try {
    const decoded = await packetTransforms.read(entry,id,raw);
    if (currentRevision !== revision) return;
    if (!decoded) {
      resetTransform();
      decodeStatus.textContent = "";
      return;
    }
    let original = false;
    function draw() {
      if (currentRevision !== revision) return;
      const request = original ? requestPayload(entry.request) : decoded.request;
      const response = original ? raw : decoded.response ?? raw;
      for (const [node,text] of [[requestBody,request],[responseBody,response]]) {
        display(node,text,parseJson(text));
        highlightValues(node);
      }
      originalView.hidden = false;
      originalView.textContent = original ? "查看处理结果" : "查看原文";
      decodeStatus.textContent = original ? "原始报文" : decoded.response == null ? "请求已处理" : "本机已处理";
    }
    originalView.onclick = ()=>{original = !original;draw();};
    draw();
  } catch {
    if (currentRevision === revision) decodeStatus.textContent = "处理失败，显示原文。请检查本机规则";
  }
}
function select(entry) {
  resetTransform();
  if (selected !== entry && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.querySelector(".payloads").animate(
      [{opacity:.72, transform:"translateY(3px)"},{opacity:1, transform:"none"}],
      {duration:145,easing:"ease-out"});
  }
  selected = entry;
  const currentRevision = ++revision;
  if (PROJECTS[matchesFor(entry).project]?.transformId && entry.request.postData) {
    editRequest.disabled = true;
    editRequest.title = "等待本机报文检查";
  }
  // 保留第一次单击的 DOM 节点，否则浏览器无法在同一按钮上派发双击事件。
  list.querySelector('[aria-current]')?.removeAttribute('aria-current');
  buttons.get(entry)?.setAttribute('aria-current', 'true');
  showDetails();
  decodeStatus.textContent = "正在读取报文…";
  const rawRequest = requestPayload(entry.request);
  display(requestBody, rawRequest, parseJson(rawRequest));
  highlightValues(requestBody);
  if (!rawRequest) requestBody.textContent = entry.request.method + " 无请求体或查询参数";
  responseBody.textContent = "正在读取…";
  const kind = responseKind(entry);
  if (kind !== "text") {
    responseBody.textContent = kind === "binary" ? "二进制响应" : "此请求无响应体";
    decodeStatus.textContent = "";
    return;
  }
  loadSelected(entry, currentRevision).catch(() => {
    if (currentRevision !== revision) return;
    decodeStatus.textContent = "";
    responseBody.textContent = "无法读取响应，点击请求重试";
  });
}

async function loadSelected(entry, currentRevision) {
  let result = await readBody(entry);
  if (!result?.text && currentRevision === revision) {
    const recovered = await recoverBody(entry);
    if (recovered?.text) result = recovered;
    else {
      await new Promise(resolve => setTimeout(resolve, 100));
      if (currentRevision !== revision) return;
      result = await readBody(entry) || result;
    }
  }
  if (currentRevision !== revision) return;
  if (!result?.text) {
    responseBody.textContent = result && entry.response.content?.size === 0
      ? "响应体为空" : "未能读取响应体，点击请求重试";
    decodeStatus.textContent = "";
    return;
  }
  const raw = responseText(result.text, result.encoding);
  display(responseBody, raw, parseJson(raw));
  highlightValues(responseBody);
  decodeStatus.textContent = "";
  await transformSelection(entry,raw,currentRevision);
  if (currentRevision === revision && entry.response.status >= 200 && entry.response.status < 300) {
    const error = businessError(matchesFor(entry).project, parseJson(responseBody.textContent));
    if (error) markFailed(entry, "业务失败 · " + error);
  }
}


// 以当前请求为准，未选中时使用最近可识别的请求。目录仍可在没有流量时浏览。
function activeProject() {
  const current = selected && matchesFor(selected).project;
  if (current) return current;
  for (const entry of entries.slice().reverse()) {
    const project = matchesFor(entry).project;
    if (project) return project;
  }
  return "";
}
const recent = document.querySelector("#recent");
const catalog = document.querySelector("#catalog");
const rescan = document.querySelector("#rescan");
const ideaStatus = document.querySelector("#idea-status");
const buttons = new WeakMap();
let directory = false;
let rows = [], lookup, port;
const matchesFor = entry => identify(entry.request, lookup);

function viewDirectory(enabled) {
  if (enabled) baseline = null;
  directory = enabled;
  recent.setAttribute("aria-pressed", String(!enabled));
  catalog.setAttribute("aria-pressed", String(enabled));
  list.scrollTop = 0;
  startScan();
}
recent.onclick = () => viewDirectory(false);
catalog.onclick = () => viewDirectory(true);
function listButton(item, label, hint, onDoubleClick) {
  let button = buttons.get(item);
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    buttons.set(item, button);
    button.addEventListener("dblclick", onDoubleClick);
    button.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.repeat) {
        e.preventDefault();
        onDoubleClick();
      }
    });
    if (item.request) button.oncontextmenu = e=>requestMenu(e,item);
    if (item.request) button.onclick = event => {
      if (event.detail >= 2) return;
      if (baseline) {
        if (baseline === item) setBaseline(null);
        else compareEntries(baseline,item);
        return;
      }
      if (selected === item) {
        clearSelection();
        return;
      }
      select(item);
      copyValue(new URL(item.request.url).pathname, "已复制接口路径");
    };
  }
  // HAR time 是整次请求耗时，包含等待与下载，静态接口目录没有耗时。
  if (item.request) {
    const info = document.createElement("span");
    info.className = "request-label";
    const mark = book.get(endpoint(item.request));
    const duplicate = duplicates.get(item)?.count || 0;
    const hits = scanState?.hits.get(item);
    const needle = scanState && !scanState.exact ? scanState.needle : "";
    button.classList.toggle("query-match",Boolean(scanState));
    appendMarked(info,(mark?.star ? "★ " : "") + label,needle);
    const notes = [mark?.note, duplicate > 1 ? "疑似重复 ×"+duplicate : ""].filter(Boolean);
    if (hits?.length) {
      const sources = element("small",null,"match-sources");
      for (const source of hits.slice(0,3)) {
        const chip = element("span");
        appendMarked(chip,source,needle);
        sources.append(chip);
      }
      if (hits.length>3) sources.append("+"+(hits.length-3));
      info.append(sources);
      hint += "\n"+hits.join("\n");
    }
    if (notes.length) {
      const note = element("small",null,"request-notes");
      appendMarked(note,notes.join(" · "),needle);
      info.append(note);
    }
    if (scanState?.exact && hits?.length) {
      info.prepend(new Date(item.startedDateTime).toLocaleTimeString("zh-CN",{hour12:false})+" ");
    }
    if (duplicate > 1) hint += "\n1 秒内方法、地址和请求体相同";
    hint += "\n再次点击取消选中 · 右键收藏、备注或对比";
    button.classList.toggle("baseline",baseline === item);
    if (baseline) hint = (baseline === item ? "点击取消对比" : "点击与基准对比")+"\n"+hint;
    const duration = document.createElement("span");
    duration.className = "request-time";
    const ms = item.time;
    const known = Number.isFinite(ms) && ms >= 0;
    duration.textContent = !known ? "—" : ms >= 1000 ? (ms / 1000).toFixed(2) + " s"
      : ms > 0 && ms < 1 ? "<1 ms" : Math.round(ms) + " ms";
    if (known) {
      const [level, range] = ms < 300 ? ["fast", "低于 300 ms"]
        : ms < 1000 ? ["moderate", "300 ms 至不足 1 s"] : ["slow", "至少 1 s"];
      duration.dataset.speed = level;
      // 平方根缩放使短请求也能看清，超过 2 秒显示满格。
      duration.style.setProperty("--elapsed", Math.min(1, Math.sqrt(ms / 2000)));
      hint += "\n总耗时 " + ms.toFixed(1) + " ms（" + range + "，含等待和下载）";
    } else hint += "\n总耗时未知";
    button.replaceChildren(info, duration);
  } else {
    button.textContent = label;
  }
  const failure = failures.get(item);
  button.classList.toggle("failed", Boolean(failure));
  button.title = failure ? failure + "\n" + hint : hint;
  if (item === selected) button.setAttribute("aria-current", "true");
  else button.removeAttribute("aria-current");
  return button;
}

function render() {
  const owner = directory && activeProject();
  const keyword = filter.value.trim().toLowerCase();
  const groups = new Map([...Object.keys(PROJECTS), ""].map(name => [name, []]));
  const ordered = [];
  for (const item of directory ? rows : entries) {
    const {project, matches} = directory ? {project:item.project, matches:[item]} : matchesFor(item);
    if (owner && project !== owner) continue;
    const path = directory ? item.path : new URL(item.request.url).pathname;
    const label = directory ? [item.verb || "ANY", path] : [item.response.status, item.request.method, path];
    const hits = !directory && scanState?.hits.get(item)?.length;
    if (!directory && scanState?.exact) {
      if (!hits) continue;
    } else if (keyword && !hits && ![...label, directory ? "" : book.get(endpoint(item.request))?.note,
        ...matches.map(r => r.method + " " + r.title)].join(" ").toLowerCase().includes(keyword)) continue;
    const hint = matches.map(r => [r.project, r.module, r.method + ":" + r.line, r.title].filter(Boolean).join(" · ")).join("\n");
    const button = listButton(item, label.join(" "), path + "\n" + (hint || "未匹配到接口"),
      item.request ? () => openEntry(item) : () => openRoute(item));
    groups.get(project).push(button);
    if (!directory) ordered.push(button);
  }
  const fragment = document.createDocumentFragment();
  const visible = [...groups].filter(([, items]) => items.length);
  const count = visible.reduce((sum, [, items]) => sum + items.length, 0);
  const shortName = name => name || "其他";
  const suffix = count ? " · " + (visible.length === 1 ? shortName(visible[0][0]) + " " : "") + count : "";
  recent.textContent = "请求记录" + (directory ? "" : suffix);
  catalog.textContent = "接口目录" + (directory ? suffix : "");
  for (const [name, items] of visible) {
    if (visible.length > 1) {
      for (const button of items) {
        const badge = document.createElement("span");
        badge.className = "project-badge";
        badge.textContent = shortName(name);
        (button.querySelector(".request-label") || button).prepend(badge);
      }
    }
    if (directory) fragment.append(...items);
  }
  if (!directory) fragment.append(...ordered);
  if (!fragment.childNodes.length) {
    fragment.append(directory && !lookup ? (port ? "等待本机接口索引…" : setupHint) : "暂无匹配记录");
  }
  list.replaceChildren(fragment);
  decorateResults(ordered);
  updateStateBar(count);
}

filter.addEventListener("input", ()=>startScan());
filter.addEventListener("keydown",event=>{
  if (!scanState || event.isComposing || !["ArrowUp","ArrowDown","Enter"].includes(event.key)) return;
  event.preventDefault();
  moveResult(event.key === "ArrowUp" || event.shiftKey ? -1 : 1);
});
list.addEventListener("click",event=>{
  if (event.target === list && selected) clearSelection();
});
function clearSelection() {
  buttons.get(selected)?.removeAttribute("aria-current");
  resetTransform();
  ++revision;
  selected = undefined;
  showDetails();
  placeholder.textContent = "选择请求，查看参数和响应";
  decodeStatus.textContent = "";
  requestBody.textContent = "";
  responseBody.textContent = "";
}
document.querySelector("#clear").addEventListener("click", () => {
  pendingChecks.clear();
  entries.length = 0;
  baseline = null;
  menu.hidePopover();
  filter.value = "";
  clearSelection();
  viewDirectory(false);
});

function receiveApiRequests(batch) {
  const previousOwner = directory && activeProject();
  const atBottom = list.scrollHeight - list.clientHeight - list.scrollTop <= 3;
  for (const old of appendByStartTime(entries, batch)) pendingChecks.delete(old);
  duplicates = duplicateCounts(entries);
  if (baseline && !entries.includes(baseline)) baseline = null;
  if (selected && !entries.includes(selected)) clearSelection();
  if (scanState) queueScan();
  checkFailures(batch);
  if (!directory || previousOwner !== activeProject()) render();
  if (!directory && !scanState && atBottom) list.scrollTop = list.scrollHeight;
}

const metadata = document.querySelector("#metadata");
const fields = document.querySelector("#fields");
const fieldTabs = document.querySelector("#field-tabs");
const routes = document.querySelector("#routes");
let activeField = "";
// 按容器实际宽度分配列数。中等长度的值可跨两列，短字段自动填补前面的空位。
function layoutFields() {
  if (fields.hidden || !fields.childElementCount) return;
  const css = getComputedStyle(fields);
  const width = fields.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const gap = parseFloat(css.columnGap);
  const columns = Math.max(1, Math.min(5, Math.floor((width + gap) / (254 + gap))));
  const stride = (width + gap) / columns;
  const label = parseFloat(css.getPropertyValue("--label-width"));
  fields.style.setProperty("--columns", columns);
  for (const row of fields.children) {
    const needed = label + Number(row.dataset.valueWidth) + 12;
    const span = Math.min(columns, Math.ceil((needed + gap) / stride));
    row.style.gridColumn = "span " + span;
  }
}
new ResizeObserver(layoutFields).observe(fields);

function showFields() {
  fields.replaceChildren();
  fieldTabs.replaceChildren();
  fields.hidden = true;
  if (!selected) return;
  const {request:req, response:res} = selected;
  const pairs = values => (values || []).map(p => [p.name, p.value ?? p.fileName ?? ""]);
  const post = req.postData;
  const form = post?.params?.length ? pairs(post.params) :
    /application\/x-www-form-urlencoded/i.test(post?.mimeType) ? [...new URLSearchParams(post.text)] : [];
  const groups = [
    ["请求头", pairs(req.headers)], ["响应头", pairs(res.headers)],
    ["URL 参数", req.queryString?.length ? pairs(req.queryString) : [...new URL(req.url).searchParams]],
    ["表单", form], ["请求 Cookie", pairs(req.cookies)], ["响应 Cookie", pairs(res.cookies)],
    ["概览", [["方法",req.method],["URL",req.url],["状态",res.status + " " + (res.statusText || "")],
      ["协议",res.httpVersion],["服务器",selected.serverIPAddress],["重定向",res.redirectURL],
      ["耗时",Number.isFinite(selected.time) && selected.time >= 0 ? selected.time.toFixed(1) + " ms" : ""]].filter(([,v]) => v)]
  ];
  for (const [name, values] of groups) {
    if (!values.length && !name.endsWith("头")) continue;
    const tab = document.createElement("button");
    tab.textContent = name === "概览" ? name : name + " " + values.length;
    tab.setAttribute("aria-expanded", String(name === activeField));
    tab.onclick = () => {
      activeField = activeField === name ? "" : name;
      showFields();
    };
    fieldTabs.append(tab);
    if (activeField !== name) continue;
    fields.hidden = false;
    if (!values.length) fields.textContent = "无记录";
    // 按实际文字宽度对齐标签，超长字段名换行，避免单个字段撑宽所有列。
    const metrics = document.createElement("canvas").getContext("2d");
    metrics.font = "bold 12px system-ui";
    let labelWidth = 0;
    for (const [key] of values) labelWidth = Math.max(labelWidth, metrics.measureText(key + ":").width);
    fields.style.setProperty("--label-width", Math.min(124, Math.ceil(labelWidth) + 3) + "px");
    metrics.font = "12px system-ui";
    for (const [key, value] of values) {
      const row = copyButton("", () => String(value));
      row.dataset.valueWidth = String(value).includes("\n") ? Infinity :
        Math.ceil(metrics.measureText(String(value ?? "") || "（空值）").width);
      const label = document.createElement("b");
      label.textContent = key + ": ";
      const text = document.createElement("span");
      text.textContent = value || "（空值）";
      row.append(label, text);
      fields.append(row);
    }
    layoutFields();
  }
}
function showDetails() {
  placeholder.hidden = Boolean(selected);
  metadata.hidden = !selected;
  if (!selected) activeField = "";
  showFields();
  showRoutes();
}
function openRoute(row) {
  if (port && lookup && rows[row.id] === row) {
    ideaStatus.textContent = "";
    port.postMessage({action:"open", id:row.id});
  }
  else ideaStatus.textContent = "索引不可用，请重新扫描";
}

const setupHint = "点击「安装助手」启用 IDEA 跳转和磁盘备份";
const setup = document.querySelector("#setup");
const installer = document.querySelector("#installer");
const result = document.querySelector("#setup-result");
const checkHost = document.querySelector("#check-host");
let probeTimer;
let setupSession = 0;
let needsAccess = false;
function showSetupMode(legacy) {
  needsAccess = legacy;
  setup.textContent = legacy ? "授权复用" : "安装助手";
  setup.title = legacy ? "查看旧版连接器授权步骤" : "安装 IDEA 连接器";
  document.querySelector("#setup-title").textContent = legacy ? "复用旧版 IDEA 连接器" : "安装 IDEA 连接器";
  document.querySelector("#compat-hint").hidden = !legacy;
  document.querySelector("#install-hint").hidden = legacy;
}
window.addEventListener("focus",()=>{
  if (installer.open) probeHost();
  else if (needsAccess && !rescan.disabled) scan();
});

async function probeHost() {
  if (!installer.open || checkHost.disabled) return;
  const session = setupSession;
  checkHost.disabled = true;
  const reply = await connectors.detect();
  if (session !== setupSession || !installer.open) return;
  checkHost.disabled = false;
  if (!reply.host) {
    showSetupMode(Boolean(reply.needsAccess));
    result.textContent = reply.needsAccess ? "正在等待授权…" : reply.error;
    return;
  }
  clearInterval(probeTimer);
  installer.close();
  setup.hidden = true;
  if (!reply.legacy) await restoreProjects();
  scan();
}

setup.onclick = async () => {
  const session = ++setupSession;
  installer.showModal();
  result.textContent = "";
  document.querySelector("#setup-steps").hidden = true;
  const label = document.querySelector("#setup-platform");
  label.textContent = "正在识别系统…";
  let os;
  try { os = (await chrome.runtime.getPlatformInfo()).os; }
  catch { os = /win/i.test(navigator.platform) ? "win" : /mac/i.test(navigator.platform) ? "mac" : ""; }
  if (session !== setupSession || !installer.open) return;
  if (os !== "win" && os !== "mac") {
    label.textContent = "连接器暂支持 macOS 和 Windows。查看请求、复制和标红仍可使用。";
    return;
  }
  const mac = os === "mac";
  showSetupMode(needsAccess);
  const script = mac ? "setup/install-mac.command" : "setup/install-windows.cmd";
  label.textContent = "已识别 " + (mac ? "macOS" : "Windows");
  document.querySelector("#setup-steps").hidden = false;
  document.querySelector("#copy-script code").textContent = script;
  document.querySelector("#copy-script").onclick = () => copyValue(script,"已复制安装脚本文件名");
  document.querySelector("#setup-note").textContent = needsAccess ? "旧版仅用于源码定位。需要磁盘备份时请选择安装新版。" : mac
    ? "发布版使用 IDEA 自带的 Java。多窗口置前可另行授权 Network++ Focus.app。"
    : "发布版使用 IDEA 自带的 Java，按当前用户安装。";
  checkHost.disabled = false;
  probeHost();
  probeTimer = setInterval(probeHost, 3000);
};
checkHost.onclick = probeHost;
document.querySelector("#setup-close").onclick = () => installer.close();
installer.onclose = () => { setupSession++; clearInterval(probeTimer); };
document.querySelector("#extension-page").onclick = async () => {
  try {
    await chrome.tabs.create({url:"chrome://extensions/?id=" + chrome.runtime.id});
    result.textContent = "在扩展详情中查看加载来源。";
  } catch {
    result.textContent = "请打开 chrome://extensions，在 Network++ 详情中查看加载来源。";
  }
};
let projectIssues = {};
function missingRoute(project) {
  const reason = project && projectIssues[project];
  if (reason) return project + " · " + reason + "。请在 ⚙ 中填写本机后端工程路径";
  if (project && !PROJECTS[project]?.dir) return "请在 ⚙ 中设置本机后端工程目录";
  return "未匹配到接口，请在接口目录搜索";
}
function openEntry(entry) {
  if (selected !== entry) select(entry);
  if (!port) { ideaStatus.textContent = needsAccess ? "点击「授权复用」查看步骤" : setupHint; return; }
  const {matches,project} = matchesFor(entry);
  if (matches.length === 1) openRoute(matches[0]);
  else if (lookup) ideaStatus.textContent = matches.length ? "匹配到多个位置，请在右侧选择" : missingRoute(project);
}

function showRoutes() {
  routes.replaceChildren();
  if (!selected || !lookup) return;
  const {matches,project} = matchesFor(selected);
  if (!matches.length) routes.append(missingRoute(project));
  for (const row of matches) {
    const open = document.createElement("button");
    open.textContent = "IDEA ↗ " + (matches.length > 1 ? (row.module || row.project) + " · " : "") + row.method + ":" + row.line;
    open.title = ["IDEA ↗", row.project, row.module, row.method + ":" + row.line, row.title].filter(Boolean).join(" · ");
    open.onclick = () => openRoute(row);
    routes.append(open);
  }
}

let scanGeneration = 0;
function scan(manualScan = false) {
  const generation = ++scanGeneration;
  const previous = port;
  port = lookup = null;
  previous?.disconnect();
  rows = [];
  projectIssues = {};
  refreshSearch();
  showRoutes();
  rescan.disabled = true;
  ideaStatus.textContent = "正在检测连接器…";

  function unavailable(message) {
    setup.hidden = false;
    rescan.disabled = false;
    rows = [];
    ideaStatus.textContent = message;
    render();
    showRoutes();
  }

  async function connect(primaryError) {
    const target = await connectors.detect(primaryError !== undefined);
    if (generation !== scanGeneration) return;
    showSetupMode(Boolean(target.needsAccess));
    if (!target.host) {
      unavailable(target.needsAccess ? target.error : primaryError || (target.missing ? (manualScan ? setupHint : "") : target.error));
      return;
    }
    let connection;
    try {
      connection = port = chrome.runtime.connectNative(target.host);
    } catch (error) {
      if (!target.legacy) return connect(error.message || "新版连接失败");
      unavailable(error.message || "旧版连接失败");
      return;
    }
    const status = target.legacy ? "已连接旧版 · 仅源码定位" : "";
    ideaStatus.textContent = "正在扫描接口…";
    const timer = setTimeout(()=>disconnected("扫描超时，请检查工程目录后重试"),90000);
    function disconnected(reason) {
      clearTimeout(timer);
      if (generation !== scanGeneration || port !== connection) return;
      const retry = !target.legacy && !lookup;
      port = lookup = null;
      rows = [];
      connection.disconnect();
      if (retry) connect(reason || "新版连接中断");
      else unavailable(reason || "本机连接已断开，请重新扫描");
    }
    connection.onMessage.addListener(msg => {
      if (port !== connection) return;
      if (msg.rows) rows.push(...msg.rows);
      if (msg.ready) {
        clearTimeout(timer);
        projectIssues = msg.issues || {};
        setup.hidden = true;
        const previous = selected && matchesFor(selected).project;
        lookup = projectIndexes(rows);
        failures = new WeakMap();
        inspected = new WeakSet();
        pendingChecks.clear();
        checkFailures(entries);
        rescan.disabled = false;
        ideaStatus.textContent = msg.warning || status;
        refreshSearch();
        showRoutes();
        if (selected && previous !== matchesFor(selected).project) select(selected);
      }
      if (msg.opened) ideaStatus.textContent = msg.warning || status;
      if (msg.error) {
        if (lookup) ideaStatus.textContent = msg.error;
        else disconnected(msg.error);
      }
    });
    connection.onDisconnect.addListener(() => {
      disconnected(chrome.runtime.lastError?.message);
    });
    const projects = Object.values(PROJECTS).filter(p=>p.dir).map(({name,dir,scope,packageName})=>({name,dir,scope,packageName}));
    try { connection.postMessage({action:"index",projects}); }
    catch (error) { disconnected(error.message); }
  }
  return connect();
}
function applyProjects(items) {
  PROJECTS = compileProjects(items);
  pendingChecks.clear();
  failures = new WeakMap();
  inspected = new WeakSet();
  scan();
  checkFailures(entries);
  if (selected) select(selected);
}
rescan.onclick = () => scan(true);
rescan.disabled = true;
restoreProjects().catch(() => {
  backupLabel.textContent = "恢复失败，原配置未覆盖";
}).finally(scan);
window.dispatchEvent(new Event("network-pp-ready"));
