const configDialog = document.querySelector("#config");
const projectList = document.querySelector("#project-list");
const configError = document.querySelector("#config-error");

function validateConfig(items) {
  if (!Array.isArray(items)) throw Error("项目列表格式错误");
  const names = new Set();
  for (const [index,item] of items.entries()) {
    try {
    if (!item.name || item.name in Object.prototype || names.has(item.name)) throw Error("请使用唯一的项目名");
    names.add(item.name);
    if (!item.dir && !item.hosts && !item.prefixes && !item.ports && !item.suffixes) throw Error("请填写域名、路径前缀或源码目录");
    if ((item.scope || item.packageName) && !item.dir) throw Error("请先填写 IDEA 工程根目录");
    if (item.scope && (/^(?:[A-Za-z]:|[\\/])/.test(item.scope) || item.scope.split(/[\\/]/).includes(".."))) throw Error("扫描子目录请使用工程内相对路径");
    if (splitRules(item.packageName || "").some(pkg => !/^[\p{L}_$][\p{L}\d_$]*(?:\.[\p{L}_$][\p{L}\d_$]*)*$/u.test(pkg))) throw Error("请使用 Java 包名，例如 com.example.order");
    splitRules(item.hosts).forEach(hostRule);
    if (splitRules(item.ports || "").some(port => !/^[1-9]\d{0,4}$/.test(port) || Number(port)>65535)) throw Error("端口范围为 1 到 65535");
    if (splitRules(item.prefixes).some(path=>!path.startsWith("/"))) throw Error("前缀应以 / 开头");
    if (item.field && (!item.expected || item.field.split(".").some(key=>!key))) throw Error("请补全成功字段和成功值");
    } catch (error) {
      error.cardIndex = index;
      throw error;
    }
  }
  return items;
}

function readProjects() {
  const stored = localStorage.getItem(storageKey);
  if (stored === null) return [];
  const items = JSON.parse(stored);
  return validateConfig(items);
}
const backupLabel = document.querySelector("#backup-status");
const stampKey = storageKey + ".savedAt";
const presetKey = storageKey + ".preset";
let backupQueue = Promise.resolve();

function readPreset() {
  try {
    const data = JSON.parse(localStorage.getItem(presetKey));
    return data ? validateConfig(data) : null;
  } catch { return null; }
}

function validSnapshot(value) {
  if (!value || !Number.isSafeInteger(value.savedAt)) return null;
  try {
    validateConfig(value.items);
    compileProjects(value.items);
    return value;
  } catch {
    return null;
  }
}

async function nativeSettings(message) {
  if (!chrome.runtime.sendNativeMessage) return null;
  try {
    return await chrome.runtime.sendNativeMessage("local.network_plusplus",message);
  } catch {
    return null;
  }
}

function mirrorSnapshot(snapshot) {
  // 重载时保留旧键，便于兼容旧版本，并同步其他 DevTools 面板。
  localStorage.setItem(storageKey, JSON.stringify(snapshot.items));
  localStorage.setItem(stampKey, String(snapshot.savedAt));
  if (snapshot.preset) localStorage.setItem(presetKey, JSON.stringify(snapshot.preset));
}

function saveCopies(snapshot) {
  backupLabel.textContent = "正在备份…";
  backupQueue = backupQueue.then(async () => {
    let extensionSaved = false;
    try {
      if (chrome.storage?.local) {
        await chrome.storage.local.set({[storageKey]: snapshot});
        extensionSaved = true;
      }
    } catch { /* 本机备份仍可写入 */ }
    const result = await nativeSettings({action:"writeProjects",snapshot});
    backupLabel.textContent = result?.saved ? "已备份到本机" :
      extensionSaved ? "仅浏览器保存，未备份到本机" : "仅面板本地保存";
  });
  return backupQueue;
}

async function restoreProjects() {
  const button = document.querySelector("#settings");
  button.disabled = true;
  try {
    const local = localStorage.getItem(storageKey);
    let legacy = null;
    if (local !== null) {
      try {
        legacy = validSnapshot({items:JSON.parse(local),preset:readPreset(),savedAt:Number(localStorage.getItem(stampKey) || 0)});
      } catch { /* 损坏时继续读取备份 */ }
    }
    const [stored, disk] = await Promise.all([
      chrome.storage?.local?.get(storageKey).catch(()=>null),
      nativeSettings({action:"readProjects"})
    ]);
    const browser = validSnapshot(stored?.[storageKey]);
    const file = validSnapshot(disk?.snapshot);
    // Chrome 配置文件之间相互隔离，仅在浏览器配置丢失时使用系统用户目录中的备份。
    const chosen = [browser,legacy].filter(Boolean).sort((a,b)=>b.savedAt-a.savedAt)[0] || file;
    if (!chosen) {
      PROJECTS = compileProjects([]);
      backupLabel.textContent = local !== null || disk?.snapshot ? "配置异常，已保留原始数据" : "尚未配置项目";
      return;
    }
    mirrorSnapshot(chosen);
    const items = readProjects();
    PROJECTS = compileProjects(items);
    if (!browser || !file || chosen.savedAt > file.savedAt) saveCopies({...chosen,items});
    else backupLabel.textContent = "已加载本地配置";
  } finally {
    button.disabled = false;
  }
}

// 只在放下时调整卡片顺序，沿用表单的保存、预设与取消流程。
let dragging;
function endSort() {
  dragging?.classList.remove("sorting");
  dragging = null;
  projectList.querySelector("[data-drop]")?.removeAttribute("data-drop");
}
function dropPosition(y) {
  for (const card of projectList.children) {
    const rect = card.querySelector("summary").getBoundingClientRect();
    if (y < rect.top + rect.height / 2) return card;
  }
  return null;
}
projectList.ondragover = event => {
  if (!dragging) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  const before = dropPosition(event.clientY);
  projectList.querySelector("[data-drop]")?.removeAttribute("data-drop");
  if (before === dragging || before === dragging.nextElementSibling) return;
  (before || projectList.lastElementChild).dataset.drop = before ? "before" : "after";
};
projectList.ondrop = event => {
  if (!dragging) return;
  event.preventDefault();
  const before = dropPosition(event.clientY);
  if (before !== dragging && before !== dragging.nextElementSibling) {
    projectList.insertBefore(dragging, before);
  }
  endSort();
};
configDialog.addEventListener("close", endSort);

function addProject(item = {}) {
  const card = document.querySelector("#project-template").content.firstElementChild.cloneNode(true);
  for (const input of card.querySelectorAll("input")) {
    if (input.type === "checkbox") input.checked = input.name === "enabled" ? item.enabled !== false : Boolean(item[input.name]);
    else input.value = item[input.name] || "";
  }
  const name = card.querySelector("[name=name]");
  const title = card.querySelector("summary span");
  const enabled = card.querySelector("[name=enabled]");
  const remove = card.querySelector(".remove-project");
  const grip = card.querySelector(".grip");
  grip.onclick = event => event.preventDefault();
  grip.ondragstart = event => {
    dragging = card;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-network-plus-plus-sort", "project");
    event.dataTransfer.setDragImage(card.querySelector("summary"), 14, 14);
    card.classList.add("sorting");
  };
  grip.ondragend = endSort;
  grip.onkeydown = event => {
    if (!["ArrowUp","ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const up = event.key === "ArrowUp";
    const sibling = up ? card.previousElementSibling : card.nextElementSibling;
    if (!sibling) return;
    projectList.insertBefore(card, up ? sibling : sibling.nextElementSibling);
    grip.focus({preventScroll:true});
    grip.scrollIntoView({block:"nearest"});
  };
  function updateTitle() {
    title.textContent = name.value.trim() || "新项目";
    title.title = title.textContent;
    grip.setAttribute("aria-label", "上下移动 " + title.textContent);
    enabled.setAttribute("aria-label", "启用 " + title.textContent);
    enabled.title = enabled.checked ? "已启用，点击停用" : "已停用，点击启用";
    remove.setAttribute("aria-label", "移除 " + title.textContent);
  }
  updateTitle();
  enabled.onchange = updateTitle;
  enabled.onclick = event => event.stopPropagation();
  name.oninput = updateTitle;
  const dir = card.querySelector("[name=dir]");
  dir.onchange = () => {
    if (!name.value.trim() && dir.value.trim()) {
      name.value = dir.value.trim().split(/[\\/]/).filter(Boolean).at(-1) || "";
      updateTitle();
    }
  };
  name.oninvalid = () => { card.open = true; };
  card.open = !item.name;
  remove.onclick = event => {
    event.preventDefault();
    card.remove();
  };
  projectList.append(card);
}
function fillConfig(items) {
  configError.textContent = "";
  projectList.replaceChildren();
  items.forEach(addProject);
}
document.querySelector("#settings").onclick = () => {
  try { fillConfig(readProjects()); } catch { fillConfig([]); }
  document.querySelector("#factory-projects").hidden = !readPreset();
  configDialog.showModal();
  projectList.scrollTop = 0;
};
document.querySelector("#cancel-config").onclick = () => configDialog.close();
// 恢复只调整编辑中的卡片，取消时不改变正在使用的项目。
document.querySelector("#reset-projects").onclick = () => fillConfig(readPreset() || []);
document.querySelector("#factory-projects").onclick = () => fillConfig([]);
document.querySelector("#add-project").onclick = () => {
  addProject();
  projectList.lastElementChild.scrollIntoView({block:"nearest"});
  projectList.lastElementChild.querySelector("[name=dir]").focus();
};
document.querySelector("#config-form").onsubmit = event => {
  event.preventDefault();
  const items = Array.from(projectList.children, card => Object.fromEntries(
    Array.from(card.querySelectorAll("input"), input =>
      [input.name, input.type === "checkbox" ? input.checked : input.value.trim()])));
  try {
    const savePreset = event.submitter?.id === "save-preset";
    const snapshot = {items:validateConfig(items),savedAt:Date.now(),preset:savePreset ? items : readPreset()};
    if (savePreset && readPreset() && !window.confirm("用当前所有项目替换已保存的个人预设？")) return;
    mirrorSnapshot(snapshot);
    saveCopies(snapshot);
  } catch (error) {
    const invalid = projectList.children[error.cardIndex];
    if (invalid) {
      invalid.open = true;
      invalid.querySelector(".advanced").open = true;
      invalid.scrollIntoView({block:"nearest"});
    }
    configError.textContent = error.message;
    return;
  }
  configDialog.close();
  applyProjects(items);
};
window.addEventListener("storage", event => {
  if (event.key === storageKey) applyProjects(readProjects());
});
