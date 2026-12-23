(() => {
  const key = "network-plus-plus.theme.v1";
  const defaults = {mode:"system", day:"07:00", night:"19:00"};
  const picker = document.querySelector("#theme-picker");
  const button = document.querySelector("#theme-button");
  const times = document.querySelector("#theme-times");
  const {mode, day, night} = picker.elements;
  const icons = {system:"◐", light:"☀︎", dark:"☾", auto:"◷"};
  let prefs, timer;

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
    mode.value = prefs.mode;
    day.value = prefs.day;
    night.value = prefs.night;
    times.hidden = mode.value !== "auto";
    times.querySelector("small").textContent = "按本机时间自动切换，修改后自动保存";
    apply();
  }
  picker.onchange = () => {
    times.hidden = mode.value !== "auto";
    const invalid = !day.value || !night.value || day.value === night.value;
    if (!times.hidden && invalid) {
      times.querySelector("small").textContent = "请填写两个不同的时间，仍沿用上次设置";
      return;
    }
    localStorage.setItem(key, JSON.stringify({mode:mode.value,
      day:invalid ? prefs.day : day.value, night:invalid ? prefs.night : night.value}));
    load();
  };
  picker.onsubmit = event => event.preventDefault();
  window.addEventListener("storage", event => { if (event.key === key || !event.key) load(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) apply(); });
  load();
})();
