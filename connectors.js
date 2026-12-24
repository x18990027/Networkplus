// Only source navigation can fall back. Project backups always use the primary host.
const connectors = (() => {
  const primary = "local.network_plusplus";
  const legacy = "local.network_plus";
  const denied = message=>/forbidden|not allowed|access denied|禁止|不允许/i.test(message);
  const missing = message=>/not found|not installed|未找到|未安装/i.test(message);

  async function detect(skipPrimary = false, timeout = 6000) {
    if (!globalThis.chrome?.runtime?.sendNativeMessage) return {missing:true,error:"未找到连接器"};
    const failures = [];
    for (const host of skipPrimary ? [legacy] : [primary,legacy]) {
      let timer;
      try {
        const reply = await Promise.race([
          chrome.runtime.sendNativeMessage(host,{action:"ping"}),
          new Promise(resolve=>{timer=setTimeout(()=>resolve({error:"连接器响应超时"}),timeout);})
        ]);
        if (reply?.connected === true) return {host,legacy:host === legacy};
        failures.push(reply?.error || "连接器未就绪");
      } catch (error) {
        const reason = String(error.message || error);
        if (host === legacy && denied(reason)) return {needsAccess:true,error:"检测到旧版 IDEA 连接器，确认授权后可复用。"};
        if (!missing(reason)) failures.push(denied(reason) ? "新版连接器未授权，请重新安装" : reason);
      } finally {
        clearTimeout(timer);
      }
    }
    return {error:failures[0] || "未找到连接器，请运行安装脚本",missing:!failures.length};
  }
  return {primary,detect};
})();
