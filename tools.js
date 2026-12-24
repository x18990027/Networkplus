// 仅持久化用户主动收藏或备注的接口。请求头、查询参数和报文始终留在本次会话。
const bookKey = "network-plus-plus.endpoints.v1";
function readBook() {
  try { return new Map(JSON.parse(localStorage.getItem(bookKey))); }
  catch { return new Map(); }
}
let book = readBook(), duplicates = new WeakMap(), baseline = null;
const menu = document.querySelector("#action-menu");
const inspector = document.querySelector("#inspector");
const contentBox = document.querySelector("#inspect-content");
const compareBar = document.querySelector("#compare-state");
const stateBar = document.querySelector("#search-state");
let scanState, scanTimer, renderTimer, compareId = 0;

function element(tag,text,cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function action(text,fn) {
  const button = element("button",text);
  button.onclick = () => {
    if (menu.matches(":popover-open")) menu.hidePopover();
    fn();
  };
  return button;
}
let diffWorker;
function stopComparison() {
  compareId++;
  diffWorker?.terminate();
  diffWorker = null;
}
function inspectPanel(title) {
  stopComparison();
  document.querySelector("#inspect-title").textContent = title;
  contentBox.replaceChildren();
  if (!inspector.open) inspector.showModal();
  inspector.scrollTop = 0;
}
document.querySelector("#inspect-close").onclick = () => inspector.close();
inspector.addEventListener("close",()=>{
  if (inspector.open) return;
  stopComparison();
  contentBox.replaceChildren();
});

// Chrome 较老版本没有 closedby，按下和松开都在遮罩上才关闭，避免拖选文字时误关。
if (!("closedBy" in inspector)) {
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let outside = false;
    const onBackdrop = e=>{
      const rect = dialog.getBoundingClientRect();
      return e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom);
    };
    dialog.addEventListener("pointerdown",e=>{
      outside = e.button === 0 && onBackdrop(e) && !document.querySelector(":popover-open");
    });
    dialog.addEventListener("click",e=>{
      if (outside && onBackdrop(e)) dialog.close();
      outside = false;
    });
  }
}
function inspectValue(title,raw) {
  inspectPanel(title);
  const pre = element("pre");
  display(pre,raw,parseJson(raw));
  contentBox.append(pre);
}
function popup(event,items) {
  menu.replaceChildren(...items);
  menu.style.left = menu.style.top = "0px";
  if (!menu.matches(":popover-open")) menu.showPopover();
  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.clientX || rect.left, y = event.clientY || rect.bottom;
  menu.style.left = Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-6))+"px";
  menu.style.top = Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-6))+"px";
  items[0].focus({preventScroll:true});
}
function valueMenu(event,value) {
  const items = [action("复制值",()=>copyValue(value))];
  if (value && value.length <= 4096) items.push(action("追踪此值",()=>{
    inspector.close();
    filter.value = value;
    viewDirectory(false);
    startScan(value);
  }));
  const decoded = recognizeValue(value);
  if (decoded) items.push(action(decoded[0],()=>inspectValue(...decoded)));
  popup(event,items);
}

function saveMark(key,changes) {
  const next = readBook(), mark = {...next.get(key),...changes};
  if (mark.star || mark.note) next.set(key,mark);
  else next.delete(key);
  try { localStorage.setItem(bookKey,JSON.stringify([...next])); }
  catch { inspectPanel("保存失败"); contentBox.textContent = "请检查本地存储空间"; return false; }
  book = next;
  render();
  return true;
}
window.addEventListener("storage",event=>{
  if (event.key === bookKey || !event.key) { book = readBook(); render(); }
});
function editNote(key,back) {
  inspectPanel("接口备注");
  const input = element("input");
  input.maxLength = 80;
  input.value = book.get(key)?.note || "";
  input.placeholder = "例如：查询订单。留空保存可清除备注";
  const save = action("保存",()=>{
    if (saveMark(key,{note:input.value.trim()})) back ? openBook() : inspector.close();
  });
  input.onkeydown = e=>{ if (e.key === "Enter" && !e.isComposing) save.click(); };
  contentBox.append(element("p",key),input,save);
  input.focus();
}
function openBook() {
  inspectPanel("收藏与备注");
  if (!book.size) contentBox.textContent = "右键请求或点击详情里的 ••• 添加收藏或备注。";
  for (const [key,mark] of book) {
    const row = element("div",null,"book-row");
    const latest = entries.findLast(e=>endpoint(e.request) === key);
    const open = action((mark.note ? mark.note+" · " : "")+key,()=>{
      inspector.close();
      if (!latest) { copyValue(key,"暂无本次请求，已复制接口"); return; }
      filter.value = "";
      startScan();
      viewDirectory(false);
      select(latest);
      buttons.get(latest)?.scrollIntoView({block:"nearest"});
    });
    open.title = latest ? "打开最近一条请求" : "暂无记录，点击复制接口";
    row.append(open,action(mark.star ? "取消收藏" : "收藏",()=>{
      if (saveMark(key,{star:!mark.star})) openBook();
    }),action("备注",()=>editNote(key,true)));
    contentBox.append(row);
  }
}
document.querySelector("#library").onclick = openBook;
function setBaseline(item) {
  baseline = item;
  render();
}
compareBar.lastElementChild.onclick = ()=>setBaseline(null);

function requestMenu(event,item) {
  event.preventDefault();
  const key = endpoint(item.request), mark = book.get(key);
  const items = [
    action(mark?.star ? "取消收藏" : "收藏接口",()=>saveMark(key,{star:!mark?.star})),
    action("编辑备注",()=>editNote(key,false)),
    baseline === item ? action("取消对比",()=>setBaseline(null)) :
      action(baseline ? "更换对比基准" : "设为对比基准",()=>setBaseline(item))
  ];
  if (baseline && baseline !== item) items.unshift(action("与基准对比",()=>compareEntries(baseline,item)));
  const previous = entries.slice(0,entries.indexOf(item)).findLast(e=>endpoint(e.request)===key);
  if (previous) items.push(action("与上次请求对比",()=>compareEntries(previous,item)));
  popup(event,items);
}
document.querySelector("#actions").onclick = event=>requestMenu(event,selected);

async function responseRaw(entry) {
  const kind = responseKind(entry);
  if (kind === "empty") return "";
  if (kind !== "text") return null;
  try {
    const data = await readBody(entry);
    if (data?.text) return responseText(data.text,data.encoding);
    return entry.response.content?.size === 0 ? "" : null;
  } catch { return null; }
}
function compareRows(title,rows) {
  contentBox.append(element("h3",title+" · "+rows.length+" 处变化"));
  if (!rows.length) return;
  const table = element("table");
  const head = table.createTHead().insertRow();
  for (const label of ["字段","基准","本次"]) head.append(element("th",label));
  const body = table.createTBody();
  let offset = 0;
  const more = action("继续显示",appendPage);
  function appendPage() {
    const end = Math.min(offset+100,rows.length);
    for (;offset<end;offset++) {
      const cells = rows[offset];
      const row = body.insertRow();
      for (const value of cells) {
        const td = row.insertCell();
        td.textContent = value ?? "不存在";
        if (value === undefined) td.className = "absent";
      }
    }
    more.hidden = offset === rows.length;
    more.textContent = "继续显示（剩余 "+(rows.length-offset)+" 处）";
  }
  appendPage();
  contentBox.append(table,more);
}
function comparePayload(title,left,right,id,next) {
  if (!inspector.open || compareId !== id) return;
  if (left.length+right.length < 128000) {
    compareRows(title,diffFields(left,right));
    next?.();
    return;
  }
  const loading = element("p","正在对比"+title+"…");
  contentBox.append(loading);
  function finish(rows) {
    if (compareId !== id || !inspector.open) return;
    diffWorker?.terminate();
    diffWorker = null;
    loading.remove();
    if (rows) compareRows(title,rows);
    else contentBox.append(element("p",title+"对比失败，请检查报文大小"));
    next?.();
  }
  try {
    diffWorker = new Worker("insights.js");
    diffWorker.onmessage = event=>finish(event.data);
    diffWorker.onerror = ()=>finish(null);
    diffWorker.postMessage([left,right]);
  } catch { finish(null); }
}
function compareEntries(a,b) {
  if (baseline) setBaseline(null);
  inspectPanel("请求对比");
  const id = compareId;
  for (const [label,item] of [["基准",a],["本次",b]]) {
    contentBox.append(element("p",label+" · "+item.request.method+" "+item.request.url+" · "+item.startedDateTime));
  }
  const summary = item=>JSON.stringify({接口:endpoint(item.request),状态:item.response.status,
    耗时毫秒:item.time,查询参数:JSON.parse(requestPayload({url:item.request.url}) || "{}")});
  compareRows("概览",diffFields(summary(a),summary(b)));
  const body = item=>item.request.postData ? requestPayload(item.request) : "";
  comparePayload("请求体",body(a),body(b),id,async ()=>{
    const loading = element("p","正在读取响应…");
    contentBox.append(loading);
    const [left,right] = await Promise.all([responseRaw(a),responseRaw(b)]);
    if (!inspector.open || id !== compareId) return;
    if (left == null || right == null) { loading.textContent = "响应为二进制或未能读取，无法对比响应"; return; }
    loading.remove();
    comparePayload("响应体",left,right,id);
  });
}

function locationHits(req,needle) {
  const url = new URL(req.url), hits = [];
  for (const [key,value] of url.searchParams) if (value === needle) hits.push("参数 "+key);
  for (const part of url.pathname.split("/")) {
    try { if (decodeURIComponent(part) === needle) hits.push("路径"); } catch {}
  }
  if (req.postData) for (const path of findValues(requestPayload(req),needle)) hits.push("请求 "+path);
  return hits;
}
function highlightValues(node) {
  const state = scanState;
  if (!state && !node.querySelector(".value-hit")) return;
  for (const button of node.querySelectorAll(".copy-value")) {
    let text = button.textContent;
    if (state?.exact && text.startsWith('"')) text = parseJson(text) ?? text;
    const hit = state && (state.exact
      ? !button.classList.contains("json-key") && text === state.needle
      : text.toLowerCase().includes(state.needle));
    button.classList.toggle("value-hit",Boolean(hit));
  }
}
function startScan(trace) {
  clearTimeout(scanTimer);
  const needle = trace ?? filter.value.trim().toLowerCase();
  scanState = needle && !directory ? {needle,exact:trace != null,hits:new WeakMap(),seen:new WeakSet(),queue:[],running:0,missed:0} : null;
  for (const node of [requestBody,responseBody]) highlightValues(node);
  if (scanState) scanTimer = setTimeout(queueScan,120);
  render();
}
function queueScan() {
  const state = scanState;
  if (!state) return;
  for (const item of entries) {
    if (state.seen.has(item)) continue;
    state.seen.add(item);
    state.queue.push(item);
  }
  while (state.running < 4 && state.queue.length) {
    const item = state.queue.shift();
    state.running++;
    scanEntry(state,item).catch(()=>{ state.missed++; }).finally(()=>{
      state.running--;
      if (state !== scanState) return;
      if (state.queue.length) queueScan();
      if (!renderTimer) renderTimer = setTimeout(()=>{renderTimer=null;render();},65);
    });
  }
}
async function scanEntry(state,item) {
  const {needle,exact} = state;
  const req = item.request;
  const hits = exact ? locationHits(req,needle) : [];
  if (!exact) {
    const contains = value=>String(value).toLowerCase().includes(needle);
    if (contains(req.url) || contains(requestPayload(req)) || contains(req.postData?.text || "") ||
        [...new URL(req.url).searchParams.values()].some(contains)) hits.push("请求");
    if ((req.headers || []).some(h=>contains(h.name+" "+h.value))) hits.push("请求头");
    if ((item.response.headers || []).some(h=>contains(h.name+" "+h.value))) hits.push("响应头");
  }
  state.hits.set(item,hits);
  const raw = await responseRaw(item);
  if (state !== scanState) return;
  if (raw == null) { state.missed++; return; }
  if (exact) for (const path of findValues(raw,needle)) hits.push("响应 "+path);
  else if (raw.toLowerCase().includes(needle)) hits.push("响应");
}
function updateStateBar(count) {
  const hints = [];
  compareBar.hidden = !baseline;
  if (baseline) {
    compareBar.firstElementChild.textContent = "点另一条对比 · "+new URL(baseline.request.url).pathname;
    compareBar.title = "基准 "+endpoint(baseline.request)+"，再次点击基准可取消";
  }
  if (scanState && !directory) {
    const busy = scanState.running || scanState.queue.length || entries.some(e=>!scanState.seen.has(e));
    hints.push((scanState.exact ? "追踪" : "命中")+" "+count+" 条"+(busy?" · 搜索中…":"")+
      (scanState.missed ? " · "+scanState.missed+" 条响应不可读":""));
  }
  stateBar.hidden = !hints.length;
  stateBar.firstElementChild.textContent = hints.join(" ｜ ");
}
stateBar.lastElementChild.onclick = ()=>{
  filter.value = "";
  startScan();
};
document.addEventListener("keydown",e=>{
  if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
  // 最上层先退出，一次 Esc 只处理一层。
  const popover = document.querySelector(":popover-open");
  const dialog = document.querySelector("dialog[open]");
  if (!popover && !dialog && !baseline && !filter.value && !scanState && !activeField && !selected) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.repeat) return;
  if (popover) popover.hidePopover();
  else if (dialog === configDialog && incoming) dismissImport();
  else if (dialog) dialog.close();
  else if (baseline) setBaseline(null);
  else if (filter.value || scanState) stateBar.lastElementChild.click();
  else if (activeField) { activeField = ""; showFields(); }
  else { clearSelection(); render(); }
},true);
document.addEventListener("keydown",e=>{
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="f" && !document.querySelector("dialog[open]")) {
    e.preventDefault();
    filter.focus();
    filter.select();
  }
});
