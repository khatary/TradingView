(() => {
  "use strict";
  const host = location.hostname.toLowerCase();
  const isPocket = host.includes("pocketoption");
  const isQuotex = host.includes("quotex");
  const isTradeStudy = host === "trade.study" || host.endsWith(".trade.study");
  if (!isPocket && !isQuotex && !isTradeStudy) return;
  if (window.__OTC_TRADER_PANEL__) return;
  window.__OTC_TRADER_PANEL__ = true;

  const defaults = {
    amountPerTrade: 1, tradeCount: 1, minPayout: 85,
    timeframe: "1m", dailyLossLimitPct: 5, maxConsecutiveLosses: 3
  };
  const root = document.createElement("section");
  root.id = "otc-trader-panel";
  root.setAttribute("aria-label", "OTC Trader demo panel");
  root.innerHTML = `
    <header id="otc-head">
      <span class="otc-brand">OTC <b>TRADER</b></span>
      <span class="otc-demo">DEMO</span>
      <button id="otc-min" type="button" aria-label="Minimize">—</button>
    </header>
    <div class="otc-platform" id="otc-platform"></div>
    <div class="otc-signal" id="otc-signal">WAIT</div>
    <div class="otc-reason" id="otc-reason">پنل آماده است؛ اتصال داده و تحلیل هنوز تأیید نشده.</div>
    <div class="otc-line"><span>وضعیت صفحه</span><b id="otc-scan">در حال بررسی…</b></div>
    <section class="otc-settings">
      <div class="otc-settings-title">تنظیمات معاملات دمو</div>
      <label for="otc-amount">مبلغ هر معامله</label>
      <input id="otc-amount" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal">
      <label for="otc-count">تعداد معاملات (حداکثر ۱۰۰۰)</label>
      <input id="otc-count" type="number" min="1" max="1000" step="1" inputmode="numeric">
      <div class="otc-total">مجموع مبلغ برنامه‌ریزی‌شده: <b id="otc-total">—</b></div>
      <label for="otc-payout">حداقل درصد پرداخت</label>
      <input id="otc-payout" type="number" min="85" max="100" step="1">
      <label for="otc-tf">تایم‌فریم تحلیل</label>
      <select id="otc-tf">
        <option value="1m">۱ دقیقه</option><option value="5m">۵ دقیقه</option>
        <option value="15m">۱۵ دقیقه</option><option value="30m">۳۰ دقیقه</option>
      </select>
      <label for="otc-loss">حد توقف زیان روزانه (%)</label>
      <input id="otc-loss" type="number" min="1" max="5" step="0.5">
      <label for="otc-streak">حداکثر باخت متوالی</label>
      <input id="otc-streak" type="number" min="1" max="3" step="1">
      <div class="otc-limit" id="otc-config-status">در حال بارگذاری تنظیمات…</div>
    </section>
    <div class="otc-line"><span>وضعیت سفارش‌گذاری</span><b>خاموش — فقط دمو</b></div>
    <footer>بدون ارسال سفارش به کارگزار • سیگنال تضمین سود نیست</footer>
  `;

  (document.documentElement || document).appendChild(root);
  const $ = id => root.querySelector("#" + id);
  $("otc-platform").textContent = isTradeStudy ? "TRADE STUDY" : (isPocket ? "POCKET OPTION" : "QUOTEX");
  const storage = globalThis.chrome?.storage?.local;
  const fields = {
    amountPerTrade: "otc-amount", tradeCount: "otc-count",
    minPayout: "otc-payout", timeframe: "otc-tf",
    dailyLossLimitPct: "otc-loss", maxConsecutiveLosses: "otc-streak"
  };
  const status = $("otc-config-status");
  function collect() {
    const cfg = {};
    for (const [key, id] of Object.entries(fields)) {
      const el = $(id);
      cfg[key] = key === "timeframe" ? el.value : Number(el.value);
    }
    const valid = Number.isFinite(cfg.amountPerTrade) && cfg.amountPerTrade >= .01 &&
      cfg.amountPerTrade <= 1000000 &&
      Number.isInteger(cfg.tradeCount) && cfg.tradeCount >= 1 && cfg.tradeCount <= 1000 &&
      Number.isInteger(cfg.minPayout) && cfg.minPayout >= 85 && cfg.minPayout <= 100 &&
      ["1m","5m","15m","30m"].includes(cfg.timeframe) &&
      cfg.dailyLossLimitPct >= 1 && cfg.dailyLossLimitPct <= 5 &&
      Number.isInteger(cfg.maxConsecutiveLosses) && cfg.maxConsecutiveLosses >= 1 &&
      cfg.maxConsecutiveLosses <= 3;
    $("otc-total").textContent = valid ? (cfg.amountPerTrade * cfg.tradeCount).toFixed(2) : "—";
    status.textContent = valid
      ? "تنظیمات معتبر و ذخیره‌شده؛ فعلاً فقط برای پایش دمو."
      : "مقادیر نامعتبر است؛ تعداد ۱ تا ۱۰۰۰ و پرداخت حداقل ۸۵٪ باشد.";
    status.classList.toggle("otc-invalid", !valid);
    return valid ? cfg : null;
  }
  function save() {
    const cfg = collect();
    if (cfg && storage) storage.set({ otcDemoConfig: cfg });
  }
  function load(saved) {
    const cfg = { ...defaults, ...(saved || {}) };
    for (const [key, id] of Object.entries(fields)) $(id).value = String(cfg[key]);
    collect();
  }
  if (storage) storage.get("otcDemoConfig", result => load(result?.otcDemoConfig));
  else load(null);
  for (const id of Object.values(fields)) $(id).addEventListener("change", save);

  const text = () => (document.body?.innerText || "").slice(0, 10000);
  const updatePageStatus = () => {
    $("otc-scan").textContent = text().length > 80 ? "صفحه معاملاتی شناسایی شد" : "محتوای صفحه کم است";
  };
  updatePageStatus();
  let timer;
  const observer = new MutationObserver(() => {
    clearTimeout(timer); timer = setTimeout(updatePageStatus, 700);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  const head = $("otc-head");
  let drag = null;
  head.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    e.preventDefault();
    const r = root.getBoundingClientRect();
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, left:r.left, top:r.top };
    head.classList.add("otc-dragging");
    try { head.setPointerCapture(e.pointerId); } catch (_) {}
  });
  head.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const maxLeft = Math.max(0, innerWidth - root.offsetWidth);
    const maxTop = Math.max(0, innerHeight - Math.min(root.offsetHeight, 48));
    root.style.left = Math.max(0, Math.min(maxLeft, drag.left+e.clientX-drag.x))+"px";
    root.style.top = Math.max(0, Math.min(maxTop, drag.top+e.clientY-drag.y))+"px";
    root.style.right = "auto"; root.style.bottom = "auto";
  });
  const stop = e => {
    if (drag && (!e || e.pointerId === drag.id)) {
      drag = null;
      head.classList.remove("otc-dragging");
    }
  };
  head.addEventListener("pointerup", stop);
  head.addEventListener("pointercancel", stop);
  head.addEventListener("lostpointercapture", stop);
  $("otc-min").addEventListener("click", () => {
    root.classList.toggle("otc-collapsed");
    $("otc-min").textContent = root.classList.contains("otc-collapsed") ? "+" : "—";
  });
})();