(() => {
  const key = "network-plus-plus.theme.v1";
  const defaults = {mode:"system", day:"07:00", night:"19:00", accent:"", glass:76};
  const picker = document.querySelector("#theme-picker");
  const button = document.querySelector("#theme-button");
  const times = document.querySelector("#theme-times");
  const {mode, day, night} = picker.elements;
  const icons = {system:"◐", light:"☀︎", dark:"☾", auto:"◷"};
  const imageKey = key + ".image";
  const {accent, wallpaper, opacity} = picker.elements;
  const root = document.documentElement.style;
  const upload = document.querySelector("#theme-upload");
  const remove = document.querySelector("#theme-remove");
  const message = document.querySelector("#theme-message");
  let prefs, timer, revision = 0;

  // 在打开之前记录触发点，键盘操作也从当前控件展开。
  document.addEventListener("beforetoggle", event => {
    const panel = event.target;
    if (event.newState !== "open" || !panel.matches("dialog,[popover]")) return;
    const trigger = event.source || document.activeElement;
    if (!trigger || trigger === document.body) return;
    const rect = trigger.getBoundingClientRect();
    const x = (rect.left + rect.width/2)/innerWidth;
    const y = (rect.top + rect.height/2)/innerHeight;
    panel.style.setProperty("--from", (x*100)+"% "+(y*100)+"%");
  }, true);

  function tint(color) {
    if (!color) {
      for (const name of ["--brand","--on-brand","--accent"]) root.removeProperty(name);
      return;
    }
    const [r,g,b] = color.slice(1).match(/../g).map(hex => {
      const c = parseInt(hex,16)/255;
      return c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
    });
    const luminance = .2126*r + .7152*g + .0722*b;
    root.setProperty("--brand",color);
    root.setProperty("--on-brand",luminance > .179 ? "#000" : "#fff");
    const light = luminance > .18 ? "color-mix(in srgb,"+color+" 45%,black)" : color;
    const dark = luminance < .35 ? "color-mix(in srgb,"+color+" 46%,white)" : color;
    root.setProperty("--accent","light-dark("+light+","+dark+")");
  }
  function fade() {
    document.documentElement.classList.toggle("custom-glass", opacity.valueAsNumber !== defaults.glass);
    root.setProperty("--panel-opacity",opacity.value + "%");
    document.querySelector("#theme-percent").textContent = opacity.value + "%";
  }
  function showImage(data) {
    if (data && /^data:image\/(webp|png);base64,[a-z0-9+/=]+$/i.test(data)) {
      root.setProperty("--wallpaper",'url("' + data + '")');
    } else {
      data = "";
      root.removeProperty("--wallpaper");
    }
    document.documentElement.classList.toggle("wallpaper",Boolean(data));
    remove.hidden = !data;
    upload.textContent = data ? "更换图片" : "选择图片";
  }
  function save(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      message.textContent = "";
    } catch { message.textContent = "无法保存外观，请检查本地存储空间"; }
    load();
  }
  accent.oninput = () => tint(accent.value);
  opacity.oninput = fade;
  upload.onclick = () => wallpaper.click();
  wallpaper.onchange = async () => {
    const file = wallpaper.files[0];
    wallpaper.value = "";
    if (!file) return;
    const current = ++revision;
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 12*1024*1024) {
      message.textContent = "请选择 12 MB 以内的 PNG、JPEG 或 WebP 图片";
      return;
    }
    let bitmap;
    try {
      message.textContent = "正在处理图片…";
      bitmap = await createImageBitmap(file);
      if (current !== revision) return;
      const scale = Math.min(1,1920/Math.max(bitmap.width,bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL("image/webp",.8);
      localStorage.setItem(imageKey,data);
      showImage(data);
      message.textContent = "";
    } catch {
      if (current === revision) message.textContent = "图片无法读取或保存，请换一张较小的图片";
    } finally { bitmap?.close(); }
  };
  remove.onclick = () => {
    revision++;
    localStorage.removeItem(imageKey);
    showImage("");
    message.textContent = "";
  };
  document.querySelector("#theme-reset").onclick = () => {
    remove.onclick();
    save(defaults);
  };

  function apply() {
    clearTimeout(timer);
    let scheme = prefs.mode;
    if (scheme === "auto") {
      const now = new Date();
      const clock = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2,"0")).join(":");
      // 浅色时段允许跨午夜，切换点本身使用新主题。
      const light = prefs.day < prefs.night
        ? clock >= prefs.day && clock < prefs.night
        : clock >= prefs.day || clock < prefs.night;
      scheme = light ? "light" : "dark";
      timer = setTimeout(apply, 60000 - now.getSeconds()*1000 - now.getMilliseconds());
    }
    document.documentElement.style.colorScheme = scheme === "system" ? "light dark" : scheme;
    button.textContent = icons[prefs.mode];
  }

  function load() {
    try { prefs = JSON.parse(localStorage.getItem(key)); } catch { prefs = null; }
    if (!prefs || !Object.hasOwn(icons,prefs.mode)) prefs = defaults;
    prefs = {...defaults,...prefs};
    if (!/^#[0-9a-f]{6}$/i.test(prefs.accent)) prefs.accent = "";
    accent.value = prefs.accent || "#175bcc";
    opacity.value = prefs.glass;
    tint(prefs.accent);
    fade();
    mode.value = prefs.mode;
    day.value = prefs.day;
    night.value = prefs.night;
    times.hidden = mode.value !== "auto";
    times.querySelector("small").textContent = "按本机时间自动切换，修改后自动保存";
    apply();
  }
  picker.onchange = event => {
    if (event.target === wallpaper) return;
    if (event.target === accent || event.target === opacity) {
      save({...prefs,accent: event.target === accent ? accent.value : prefs.accent, glass:opacity.valueAsNumber});
      return;
    }
    times.hidden = mode.value !== "auto";
    const invalid = !day.value || !night.value || day.value === night.value;
    if (!times.hidden && invalid) {
      times.querySelector("small").textContent = "请填写两个不同的时间，仍沿用上次设置";
      return;
    }
    save({...prefs, mode:mode.value,
      day:invalid ? prefs.day : day.value, night:invalid ? prefs.night : night.value});
  };
  picker.onsubmit = event => event.preventDefault();
  window.addEventListener("storage", event => {
    if (event.key === key || !event.key) load();
    if (event.key === imageKey || !event.key) {
      revision++;
      showImage(event.newValue);
    }
  });
  try { showImage(localStorage.getItem(imageKey)); } catch { showImage(""); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) apply(); });
  load();
})();
