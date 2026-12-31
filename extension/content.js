(() => {
  "use strict";
  if (window.__OTC_TRADER_PANEL__) return;
  window.__OTC_TRADER_PANEL__ = true;

  const host = location.hostname.toLowerCase();
  const platform = host.includes("quotex") ? "QUOTEX" :
    (host.includes("pocketoption") ? "POCKET OPTION" : "UNKNOWN");

  const root = document.createElement("section");
  root.id = "otc-trader-panel";
  root.setAttribute("aria-label", "OTC Trader floating panel");
  root.innerHTML = `
    <header id="otc-head">
      <span class="otc-brand">OTC <b>TRADER</b></span>
      <span class="otc-demo">DEMO</span>
      <button id="otc-min" type="button" aria-label="Minimize">—</button>
    </header>
    <div class="otc-platform" id="otc-platform"></div>
    <div class="otc-signal" id="otc-signal">WAIT</div>
    <div class="otc-reason" id="otc-reason">در انتظار دادهٔ معتبر کندل (OHLC)</div>
    <div class="otc-line"><span>وضعیت صفحه</span><b id="otc-scan">در حال بررسی…</b></div>
    <div class="otc-line"><span>دادهٔ قیمت</span><b class="otc-warn">متصل نیست</b></div>
    <section class="otc-settings" aria-label="تنظیمات معاملات آزمایشی">
      <div class="otc-settings-title">تنظیمات معاملات دمو</div>
      <label for="otc-amount">مبلغ هر معامله</label>
      <input id="otc-amount" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" value="1">
      <label for="otc-count">تعداد معاملات</label>
      <input id="otc-count" type="number" min="1" max="1000" step="1" inputmode="numeric" value="1">
      <div class="otc-total">مجموع مبلغ برنامه‌ریزی‌شده: <b id="otc-total">1.00</b></div>
      <div class="otc-limit" id="otc-config-status">حداکثر تعداد: ۱۰۰۰ معامله؛ فقط تنظیم دمو</div>
    </section>
    <div class="otc-line"><span>اجرای سفارش</span><b>غیرفعال</b></div>
    <footer>تنظیمات دمو • بدون سفارش‌گذاری خودکار</footer>
  `;
  document.documentElement.appendChild(root);

  const platformNode = root.querySelector("#otc-platform");
  const scanNode = root.querySelector("#otc-scan");
  const reasonNode = root.querySelector("#otc-reason");
  platformNode.textContent = platform;

  // Demo-only sizing preferences. These values are stored locally and never
  // sent to either broker or used to place orders.
  const amountInput = root.querySelector("#otc-amount");
  const countInput = root.querySelector("#otc-count");
  const totalNode = root.querySelector("#otc-total");
  const configStatus = root.querySelector("#otc-config-status");
  const storage = globalThis.chrome?.storage?.local;

  const readConfig = () => {
    const amount = Number(amountInput.value);
    const count = Number(countInput.value);
    const validAmount = Number.isFinite(amount) && amount >= 0.01 && amount <= 1000000;
    const validCount = Number.isInteger(count) && count >= 1 && count <= 1000;
    if (!validAmount || !validCount) {
      totalNode.textContent = "—";
      configStatus.textContent = "مبلغ باید بین ۰٫۰۱ تا ۱٬۰۰۰٬۰۰۰ و تعداد بین ۱ تا ۱۰۰۰ باشد.";
      configStatus.classList.add("otc-invalid");
      return null;
    }
    totalNode.textContent = (amount * count).toFixed(2);
    configStatus.textContent = "تنظیمات دمو معتبر است؛ هیچ سفارشی ارسال نمی‌شود.";
    configStatus.classList.remove("otc-invalid");
    return { amountPerTrade: amount, tradeCount: count };
  };

  const saveConfig = () => {
    const config = readConfig();
    if (config && storage) storage.set({ otcDemoConfig: config });
  };

  if (storage) {
    storage.get("otcDemoConfig", result => {
      const saved = result?.otcDemoConfig;
      if (saved) {
        if (Number.isFinite(Number(saved.amountPerTrade))) amountInput.value = String(saved.amountPerTrade);
        if (Number.isInteger(Number(saved.tradeCount))) countInput.value = String(saved.tradeCount);
      }
      readConfig();
    });
  } else {
    readConfig();
  }
  amountInput.addEventListener("change", saveConfig);
  countInput.addEventListener("change", saveConfig);

  // Inspect only visible page text for a lightweight page-health indicator.
  // Never read cookies, local/session storage, auth tokens, or chart internals.
  const visibleText = () => {
    const body = document.body;
    if (!body) return "";
    return (body.innerText || "").slice(0, 12000).toLowerCase();
  };
  const updateScan = () => {
    const text = visibleText();
    const hasPage = text.length > 80;
    scanNode.textContent = hasPage ? "صفحه قابل مشاهده است" : "اطلاعات صفحه کم است";
    reasonNode.textContent = hasPage
      ? "صفحه شناسایی شد؛ برای سیگنال باید کندل‌های OHLC معتبر از منبع مجاز وصل شوند."
      : "هنوز محتوای کافی از صفحهٔ معاملاتی دیده نمی‌شود.";
  };
  updateScan();

  let scanTimer;
  const observer = new MutationObserver(() => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(updateScan, 700);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // Drag support for mouse and touch through Pointer Events.
  const head = root.querySelector("#otc-head");
  let drag = null;
  head.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;
    const rect = root.getBoundingClientRect();
    drag = {x:event.clientX, y:event.clientY, left:rect.left, top:rect.top};
    head.setPointerCapture(event.pointerId);
  });
  head.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const left = Math.max(0, Math.min(innerWidth - root.offsetWidth, drag.left + event.clientX - drag.x));
    const top = Math.max(0, Math.min(innerHeight - 48, drag.top + event.clientY - drag.y));
    root.style.left = left + "px";
    root.style.top = top + "px";
    root.style.right = "auto";
    root.style.bottom = "auto";
  });
  const stopDrag = () => { drag = null; };
  head.addEventListener("pointerup", stopDrag);
  head.addEventListener("pointercancel", stopDrag);

  root.querySelector("#otc-min").addEventListener("click", () => {
    root.classList.toggle("otc-collapsed");
    root.querySelector("#otc-min").textContent = root.classList.contains("otc-collapsed") ? "+" : "—";
  });
})();