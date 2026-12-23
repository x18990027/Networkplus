let noticeTimer;
async function copyValue(value, message = "已复制") {
  const notice = document.querySelector("#notice");
  try {
    await navigator.clipboard.writeText(value);
    notice.textContent = message;
  } catch {
    notice.textContent = "复制失败，请检查剪贴板权限";
  }
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.textContent = "", 1500);
}

function copyButton(label, getValue) {
  const button = document.createElement("button");
  button.className = "copy-value";
  button.textContent = label;
  button.title = "点击复制值";
  button.onclick = () => {
    if (!window.getSelection()?.toString()) copyValue(getValue());
  };
  return button;
}

// 按原文的 JSON 词元排版，避免长整型主键经 JS Number 转换后丢失精度。
function display(node, content, value) {
  node.replaceChildren();
  if (value === undefined) {
    node.textContent = content || "无报文";
    if (content) node.replaceChildren(copyButton(content, () => content));
    return;
  }
  const fragment = document.createDocumentFragment();
  const stack = [];
  let previous = "", key;
  const indent = () => "\n" + "  ".repeat(Math.min(stack.length, 48));
  // 只在 JSON.parse 校验通过后使用；对象和数组按原始区间复制。
  for (const match of content.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g)) {
    const token = match[0];
    if (token === "}" || token === "]") {
      const group = stack.pop();
      group.end = match.index + 1;
      if (previous !== "{" && previous !== "[") fragment.append(indent());
      fragment.append(token);
    } else if (token === ",") fragment.append(",", indent());
    else if (token === ":") { previous = token; continue; }
    else {
      if (previous === "{" || previous === "[") fragment.append(indent());
      if (stack.at(-1)?.object && (previous === "{" || previous === ",")) {
        key = token;
      } else {
        const start = match.index;
        const group = {end:start + token.length, object:token === "{"};
        const container = group.object || token === "[";
        const read = () => token.startsWith('"') ? JSON.parse(token) : content.slice(start, group.end);
        if (key) {
          const name = copyButton(key, read);
          name.classList.add("json-key");
          fragment.append(name);
          key = null;
        }
        // 冒号紧跟字段名，字段名和字段值均可复制。
        if (previous === ":") fragment.append(": ");
        fragment.append(copyButton(token, read));
        if (container) stack.push(group);
      }
    }
    previous = token;
  }
  node.append(fragment);
}

for (const title of document.querySelectorAll("[data-body]")) {
  const body = document.getElementById(title.dataset.body);
  title.onclick = () => {
    if (body.querySelector(".copy-value")) copyValue(body.textContent);
  };
}
