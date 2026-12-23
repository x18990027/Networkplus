// 每个 DevTools 实例单独监听。保留原始 HAR 对象，点击时仍可用 getContent 读取响应。
const pending = [];
let visiblePanel;

function flushRequests() {
  if (!pending.length || !visiblePanel?.receiveApiRequests) return;
  visiblePanel.receiveApiRequests(pending.splice(0));
}

chrome.devtools.network.onRequestFinished.addListener(entry => {
  if (!isApiRequest(entry)) return;
  // 在拥有 HAR 对象的窗口读取，业务标红与面板查看共享同一份结果。
  if (responseKind(entry) === "text" && (entry.response.content?.size ?? 0) <= 2000000) {
    readBody(entry);
  }
  appendByStartTime(pending, [{...entry, startedDateTime:entry.startedDateTime, getContent:cb=>entry.getContent(cb), readCapturedBody:()=>readBody(entry)}]);
  flushRequests();
});

chrome.devtools.panels.create("Network++", "", "panel.html", panel => {
  panel.onShown.addListener(view => {
    visiblePanel = view;
    // 面板首次显示时脚本可能还在加载，等它准备好后一次性补齐。
    if (view.receiveApiRequests) flushRequests();
    else view.addEventListener("network-pp-ready", flushRequests, {once:true});
  });
  panel.onHidden.addListener(() => { visiblePanel = null; });
});
