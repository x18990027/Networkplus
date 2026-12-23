const defaults = [];
const storageKey = "network-plus-plus.projects.v1";
const splitRules = text => text.split(/[,，\s]+/).filter(Boolean);
// 同一开发机的三个回环地址共享端口规则。显式写 IP 或域名时也可附带协议。
const loopback = host => ["localhost","127.0.0.1","[::1]"].includes(host);
function hostRule(input) {
  const match = /^(?:(https?):\/\/)?(\[::1\]|[a-z0-9.*-]+)(?::(\d{1,5}))?\/?$/i.exec(input);
  if (!match || Number(match[3]) > 65535 || match[3] === "0") throw Error("主机格式示例 localhost:8080 或 https://api.example.com");
  const [,scheme,name,port] = match;
  const host = name.toLowerCase();
  const parts = host.split("*");
  return url => {
    if (scheme && url.protocol !== scheme.toLowerCase() + ":") return 0;
    if (port && Number(url.port || (url.protocol === "https:" ? 443 : 80)) !== Number(port)) return 0;
    if (!(loopback(host) && loopback(url.hostname))) {
      if (parts.length === 1 && host !== url.hostname) return 0;
      if (parts.length > 1) {
        if (!url.hostname.startsWith(parts[0]) || !url.hostname.endsWith(parts.at(-1))) return 0;
        let pos = parts[0].length;
        for (const text of parts.slice(1,-1)) {
          const next = url.hostname.indexOf(text,pos);
          if (next < 0) return 0;
          pos = next + text.length;
        }
        if (pos > url.hostname.length - parts.at(-1).length) return 0;
      }
    }
    return 1 + Number(Boolean(port))*4 + Number(parts.length === 1)*2 + Number(Boolean(scheme))*0.5;
  };
}
function compileProjects(config) {
  // 停用仅影响运行时项目集合，保存和恢复预设时保留卡片。旧配置默认启用。
  return Object.fromEntries(config.filter(item => item.enabled !== false).map(item => [item.name, {...item,
    portsList:splitRules(item.ports || ""),
    endings:splitRules(item.suffixes || "").sort((a,b)=>b.length-a.length),
    domains:splitRules(item.hosts).map(hostRule),
    paths:splitRules(item.prefixes).map(p=>p.replace(/\/+$/, "") || "/")
  }]));
}
let PROJECTS = compileProjects(defaults);

function businessError(project, body) {
  const rule = PROJECTS[project];
  if (!rule?.field || body == null) return "";
  let value = body;
  for (const key of rule.field.split(".")) {
    if (value == null || !Object.hasOwn(value,key)) return rule.strict ? "缺少 " + rule.field : "";
    value = value[key];
  }
  return value != null && typeof value !== "object" && String(value) === rule.expected
    ? "" : rule.field + " 应为 " + rule.expected;
}

function identify(request, indexes) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  let best = 0, winners = [];
  for (const rule of Object.values(PROJECTS)) {
    const host = Math.max(0, ...rule.domains.map(match => match(url)));
    const port = rule.portsList.includes(url.port || (url.protocol === "https:" ? "443" : "80"));
    let prefix = "", index = -1;
    for (const part of rule.paths) {
      const start = 0;
      if (start < 0 || part.length <= prefix.length) continue;
      const rest = path.slice(start);
      if (part === "/" || rest === part || rest.startsWith(part + "/")) {
        prefix = part;
        index = start;
      }
    }
    const suffix = rule.endings.find(end => path.endsWith(end)) || "";
    const base = prefix && prefix !== "/" ? path.slice(index + prefix.length) || "/" : path;
    const paths = [...new Set([base, path, base.replace(/^\/api\//,"/"), path.replace(/^\/api\//,"/")])];
    const find = indexes?.[rule.name];
    let matches = find?.(paths, request.method) || [];
    // 未知网关前缀只允许匹配至少两段的完整静态接口，避免 /list 等通用方法误跳。
    let tail = "";
    if (find && !matches.length) {
      for (let i = path.indexOf("/",1); i > 0 && path.indexOf("/",i+1) > 0; i = path.indexOf("/",i+1)) {
        const candidate = path.slice(i);
        const hit = find.fixed(candidate, request.method);
        if (hit.length) { matches = hit; tail = candidate; break; }
      }
    }
    // 项目专属前缀优先，公共 /api 仅作辅助。端口、主机和方法匹配共同区分代理后的接口。
    const fixed = matches.some(row => !/[{*]/.test(row.path));
    const route = !matches.length ? 0 : tail ? 5 + Math.min(tail.length,500)/1000 : fixed ? 8 : 3;
    const rank = (prefix && !["/","/api"].includes(prefix) ? 48 : 0)
      + (suffix ? 24 : 0) + (port ? 6 : 0) + host + route
      + (host && !loopback(url.hostname) ? 10 : 0)
      + (prefix.length + suffix.length)/10000;
    if (!rank || rank < best) continue;
    if (rank > best) winners = [];
    best = rank;
    winners.push({project:rule.name, matches});
  }
  return winners.length === 1 ? winners[0] : {project:"", matches:winners.flatMap(hit => hit.matches)};
}
// id 必须在拆分索引之前分配，与本机连接器返回的完整列表顺序一致。
function projectIndexes(rows) {
  rows.forEach((row, id) => { row.id = id; });
  return Object.fromEntries(Object.keys(PROJECTS).map(key =>
    [key, buildIndex(rows.filter(row => row.project === key))]));
}

function buildIndex(rows) {
  const exact = new Map();
  const patterns = [];
  rows.forEach(row => {
    const parts = row.path.split('/');
    if (parts.some(p => p.startsWith('{') || p === '*' || p === '**')) {
      patterns.push({row, parts});
    } else {
      if (!exact.has(row.path)) exact.set(row.path, []);
      exact.get(row.path).push(row);
    }
  });
  const find = (paths, method) => {
    const accepts = r => !method || !r.verb || r.verb.split(',').includes(method);
    for (const path of paths) {
      const fixed = (exact.get(path) || []).filter(accepts);
      if (fixed.length) return fixed;
      const segments = path.split('/');
      const matches = patterns.filter(({row, parts}) => {
        if (!accepts(row)) return false;
        const wildcard = parts.at(-1) === '**';
        if (wildcard ? segments.length < parts.length - 1 : parts.length !== segments.length) return false;
        return parts.every((part, i) => {
          if (part === '**' && i === parts.length - 1) return true;
          if (part === '*' || /^\{[^:]+\}$/.test(part)) return Boolean(segments[i]);
          // 仅识别项目常见的数字约束，其他自定义正则不做推断。
          if (/^\{[^:]+:(?:\\d|\[0-9\])\+\}$/.test(part)) return /^\d+$/.test(segments[i]);
          return part === segments[i];
        });
      });
      if (matches.length) return matches.map(m => m.row);
    }
    return [];
  };
  find.fixed = (path, method) => (exact.get(path) || []).filter(r =>
    !method || !r.verb || r.verb.split(",").includes(method));
  return find;
}
