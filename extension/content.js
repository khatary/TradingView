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
    <div class="otc-line"><span>اجرای معامله</span><b>غیرفعال</b></div>
    <footer>تحلیل دمو • بدون سفارش‌گذاری</footer>
  `;
  document.documentElement.appendChild(root);

  const platformNode = root.querySelector("#otc-platform");
  const scanNode = root.querySelector("#otc-scan");
  const reasonNode = root.querySelector("#otc-reason");
  platformNode.textContent = platform;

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