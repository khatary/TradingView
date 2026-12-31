(() => {
  "use strict";
  const host = location.hostname.toLowerCase();
  const platform = (host.includes("pocketoption") || host === "po.trade" || host.endsWith(".po.trade")) ? "pocket-option" : (host === "quotex.com" || host.endsWith(".quotex.com") || host === "quotex.io" || host.endsWith(".quotex.io")) ? "quotex" : (host === "trade.study" || host.endsWith(".trade.study")) ? "trade-study" : null;
  const path = location.pathname.toLowerCase();
  function detectAccountType() {
    const p = location.pathname.toLowerCase().replace(/\/+$/, "") || "/";
    if (platform === "trade-study") return p.includes("/g-trading") ? "گلد • واقعی" : p.includes("/quick-high-low/") ? "USD • واقعی" : "حساب Trade Study";
    if (platform === "quotex") {
      if (p.includes("tournament-trade") || p.includes("/tournament")) return "مسابقه‌ای";
      if (p.includes("demo-trade") || p.includes("/demo")) return "دمو";
      if (p === "/trade" || p.endsWith("/trade") || p.includes("/trade/")) return "واقعی";
      return "مسیر نامشخص";
    }
    return "حساب نامشخص";
  }
  let accountType = detectAccountType();
  if (!platform || window.__OTC_TRADER_PANEL__) return;
  window.__OTC_TRADER_PANEL__ = true;
  const API = "https://otc-trader-analysis.samibamry93.workers.dev";
  const root = document.createElement("section");
  root.id = "otc-trader-panel";
  root.innerHTML = `
    <header id="otc-head"><b>OTC TRADER</b><span class="otc-demo" id="otc-account"></span><button id="otc-min">—</button></header>
    <div class="otc-platform" id="otc-platform"></div>
    <label>انتخاب نماد</label><select id="otc-symbol"><option value="">در حال دریافت نمادها…</option></select>
    <div class="otc-tools"><select id="otc-tf"><option value="1m">۱ دقیقه</option><option value="5m">۵ دقیقه</option><option value="15m">۱۵ دقیقه</option></select><button id="otc-refresh">به‌روزرسانی</button></div>
    <div id="otc-chart-wrap"><canvas id="otc-chart" width="500" height="210"></canvas></div>
    <div class="otc-signal" id="otc-signal">WAIT</div>
    <div id="otc-reason">برای شروع، نماد را انتخاب کنید.</div>
    <div class="otc-line"><span>اتصال داده</span><b id="otc-data-status">در انتظار</b></div>
    <div class="otc-switch-row"><span>تحلیل خودکار</span><button id="otc-analysis" class="otc-switch" type="button" role="switch" aria-checked="false"><i></i><b>خاموش</b></button></div>
    <div class="otc-settings">
      <b>تنظیمات دمو</b>
      <label>مبلغ هر معامله</label><input id="otc-amount" type="number" min="0.01" step="0.01" value="1">
      <label>تعداد معاملات (۱ تا ۱۰۰۰)</label><input id="otc-count" type="number" min="1" max="1000" step="1" value="1">
      <div class="otc-line"><span>مجموع مبلغ</span><b id="otc-total">1</b></div>
      <div class="otc-switch-row"><span>معامله خودکار</span><button id="otc-trade" class="otc-switch" type="button" role="switch" aria-checked="false"><i></i><b>خاموش</b></button></div>
      <small id="otc-trade-note">این کلید فقط وضعیت آماده‌سازی را تغییر می‌دهد؛ ثبت سفارش واقعی به اتصال رسمی و مجاز بروکر نیاز دارد و از این افزونه انجام نمی‌شود.</small>
    </div>
    <div class="otc-line"><span>پلتفرم</span><b id="otc-platform-status"></b></div>
    <footer>سیگنال تحلیلی تضمین سود نیست. ابتدا فقط دمو.</footer>`;
  (document.documentElement || document).appendChild(root);
  const $ = id => root.querySelector("#"+id);
  $("otc-platform").textContent = platform.toUpperCase();
  $("otc-account").textContent = accountType;
  $("otc-platform-status").textContent = platform;
  let lastRoute = location.pathname + location.search;
  function syncAccountRoute() {
    const route = location.pathname + location.search;
    if (route === lastRoute) return;
    lastRoute = route;
    accountType = detectAccountType();
    $("otc-account").textContent = accountType;
    if (platform === "quotex") $("otc-reason").textContent = "نوع حساب شناسایی‌شده: " + accountType;
  }
  window.addEventListener("popstate", syncAccountRoute);
  setInterval(syncAccountRoute, 1000);
  let symbols = [], busy = false, analysisEnabled = false, tradeArmed = false, analysisTimer = null;
  const fmt = n => Number(n).toLocaleString(undefined,{maximumFractionDigits:6});
  function setStatus(s){ $("otc-data-status").textContent=s; }
  async function api(path){
    const r=await fetch(API+path,{cache:"no-store"});
    const j=await r.json();
    if(!r.ok || j.ok===false) throw new Error(j.error || "خطای دریافت داده");
    return j;
  }
  function draw(candles){
    const c=$("otc-chart"), ctx=c.getContext("2d"), w=c.width,h=c.height;
    ctx.clearRect(0,0,w,h); ctx.fillStyle="#091426";ctx.fillRect(0,0,w,h);
    if(!candles?.length){ctx.fillStyle="#9bb2d0";ctx.fillText("داده نمودار موجود نیست",15,28);return;}
    const sample=candles.slice(-55), lo=Math.min(...sample.map(x=>x.low)), hi=Math.max(...sample.map(x=>x.high)), span=hi-lo||1;
    ctx.strokeStyle="#263d5b";ctx.lineWidth=1;
    for(let i=1;i<4;i++){let y=i*h/4;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    const step=w/sample.length, body=Math.max(2,step*.56);
    sample.forEach((v,i)=>{const x=i*step+step/2, y1=h-(v.high-lo)/span*h+5, y2=h-(v.low-lo)/span*h+5, yo=h-(v.open-lo)/span*h+5, yc=h-(v.close-lo)/span*h+5;
      ctx.strokeStyle=v.close>=v.open?"#38d996":"#ff687d";ctx.fillStyle=ctx.strokeStyle;
      ctx.beginPath();ctx.moveTo(x,y1);ctx.lineTo(x,y2);ctx.stroke();
      ctx.fillRect(x-body/2,Math.min(yo,yc),body,Math.max(1,Math.abs(yc-yo)));
    });
  }
  async function loadSymbols(){
    if(platform==="trade-study"){
      $("otc-symbol").innerHTML='<option value="">نمادهای Trade Study هنوز از منبع داده پشتیبانی نمی‌شوند</option>';
      setStatus("منبع داده Trade Study تأیید نشده");
      const marketLabel = path.includes("/g-trading") ? "Gold" : "USD";
      $("otc-reason").textContent="محیط شناسایی‌شده: "+marketLabel+" • "+accountType+". اتصال مستقیم و مجاز قیمت/کندل Trade Study هنوز در دسترس نیست؛ داده Quotex یا OTCFeed جایگزین قیمت بروکر نمی‌شود. تحلیل و ثبت سفارش در این صفحه تا زمان تأیید منبع رسمی غیرفعال می‌ماند.";
      return;
    }
    setStatus("دریافت فهرست نمادها…");
    const data=await api("/market/symbols?platform="+encodeURIComponent(platform));
    symbols=(data.symbols||[]).filter(s=>s.symbol);
    $("otc-symbol").innerHTML="";
    if(!symbols.length){$("otc-symbol").innerHTML='<option value="">نمادی در فید موجود نیست</option>';setStatus("فهرست خالی است");return;}
    symbols.forEach(s=>{const o=document.createElement("option");o.value=s.symbol;o.textContent=(s.name||s.symbol)+(s.market==="otc"?" · OTC":"");$("otc-symbol").appendChild(o);});
    setStatus(symbols.length+" نماد دریافت شد");
    setStatus("فهرست نمادها آماده است؛ برای صرفه‌جویی در سهمیه، دریافت نمودار دستی است.");
  }
  async function refresh(){
    const symbol=$("otc-symbol").value;if(!symbol)return;
    if(platform==="trade-study")return;
    setStatus("دریافت کندل…");
    try{
      const tf=$("otc-tf").value;
      const data=await api("/market/live?platform="+platform+"&symbol="+encodeURIComponent(symbol)+"&tf="+tf);
      draw(data.candles||[]);
      const live=data.currentCandle;
      const last=data.candles?.length?data.candles[data.candles.length-1]:null;
      const price=live?live.close:(last?last.close:null);
      setStatus(live?"قیمت زنده • کندل در حال تشکیل":data.dataStatus==="no-data"?"داده موجود نیست":"آخرین کندل دریافت شد");
      $("otc-reason").textContent="آخرین قیمت: "+(price!==null?fmt(price):"ناموجود")+" | "+(live?"در حال تغییر":"کندل جاری دریافت نشد")+" | پرداخت: "+(data.payout?.value??"نامشخص");
    }catch(e){setStatus("خطای داده");$("otc-reason").textContent=e.message;draw([]);}
  }
  async function analyze(){
    const symbol=$("otc-symbol").value;if(!symbol||busy)return;
    if(platform==="trade-study")return;
    busy=true;
    try{
      const selected=symbols.find(s=>s.symbol===symbol);
      const payout=selected?.payout||{};
      const params=new URLSearchParams({
        platform,
        symbol,
        tf:$("otc-tf").value,
        payout:String(payout.value??""),
        payoutAt:String(payout.at??""),
        payoutActive:String(payout.active===true)
      });
      const data=await api("/market/analyze?"+params.toString());
      const a=data.analysis||{};
      $("otc-signal").textContent=a.signal||"WAIT";
      $("otc-signal").dataset.signal=a.signal||"WAIT";
      $("otc-reason").textContent=a.reason||"تحلیل دریافت نشد";
      setStatus("تحلیل به‌روز شد • "+new Date().toLocaleTimeString());
      if(data.payout===null || data.payout===undefined) {
        $( "otc-reason" ).textContent += " | درصد پرداخت از فید نماد قابل تأیید نبود.";
      }
    }catch(e){$("otc-signal").textContent="WAIT";$("otc-reason").textContent="تحلیل انجام نشد: "+e.message;setStatus("قطع/خطای منبع داده");}
    finally{busy=false;}
  }
  const analysisButton=$("otc-analysis");
  const tradeButton=$("otc-trade");
  function paintSwitch(button,on,labelOn="روشن",labelOff="خاموش"){
    button.classList.toggle("is-on",on);
    button.setAttribute("aria-checked",String(on));
    button.querySelector("b").textContent=on?labelOn:labelOff;
  }
  function stopAutoAnalysis(){
    analysisEnabled=false;
    if(analysisTimer!==null){clearInterval(analysisTimer);analysisTimer=null;}
    paintSwitch(analysisButton,false);
  }
  analysisButton.addEventListener("click",()=>{
    if(analysisEnabled){stopAutoAnalysis();setStatus("تحلیل خودکار خاموش شد");return;}
    if(platform==="trade-study"){setStatus("برای این پلتفرم منبع داده تأیید نشده");return;}
    if(!$("otc-symbol").value){setStatus("ابتدا نماد را انتخاب کنید");return;}
    analysisEnabled=true;
    paintSwitch(analysisButton,true);
    analyze();
    // Free OTCFeed plan: 2 candle requests per analysis; 65-minute cadence stays within the daily quota.
    analysisTimer=setInterval(()=>{if(analysisEnabled)analyze();},65*60*1000);
    setStatus("تحلیل خودکار روشن شد • بررسی هر ۶۵ دقیقه");
  });
  tradeButton.addEventListener("click",()=>{
    tradeArmed=!tradeArmed;
    paintSwitch(tradeButton,tradeArmed,"آماده","خاموش");
    $("otc-trade-note").textContent=tradeArmed
      ? "حالت آماده‌سازی روشن است؛ این نسخه سفارش واقعی به Pocket Option ارسال نمی‌کند."
      : "حالت آماده‌سازی خاموش است؛ هیچ سفارشی از افزونه ارسال نمی‌شود.";
  });
  $("otc-refresh").addEventListener("click",refresh);
  $("otc-symbol").addEventListener("change",()=>{
    if(analysisEnabled){stopAutoAnalysis();setStatus("با تغییر نماد، تحلیل خودکار متوقف شد؛ دوباره روشنش کنید.");}
    $("otc-signal").textContent="WAIT";
    $("otc-reason").textContent="نماد عوض شد؛ برای دریافت نمودار، «به‌روزرسانی» و برای تحلیل، «تحلیل یک‌باره» را بزنید.";
    draw([]);
  });
  $("otc-tf").addEventListener("change",()=>{
    $("otc-signal").textContent="WAIT";
    $("otc-reason").textContent="تایم‌فریم عوض شد؛ تحلیل را دستی اجرا کنید.";
  });
  function total(){const a=Number($("otc-amount").value),n=Number($("otc-count").value);$("otc-total").textContent=Number.isFinite(a)&&a>0&&Number.isInteger(n)&&n>=1&&n<=1000?fmt(a*n):"—";}
  $("otc-amount").addEventListener("input",total);$("otc-count").addEventListener("input",total);
  const bubbleButton = $("otc-min");
  let suppressBubbleClick = false;
  bubbleButton.textContent = "💸";
  bubbleButton.setAttribute("aria-label", "باز و بسته کردن پنل");
  bubbleButton.addEventListener("click",e=>{
    if(suppressBubbleClick){e.preventDefault();e.stopImmediatePropagation();suppressBubbleClick=false;return;}
    root.classList.toggle("otc-collapsed");
    bubbleButton.textContent=root.classList.contains("otc-collapsed")?"💸":"—";
  });
  const head=$("otc-head");let drag=null;
  head.addEventListener("pointerdown",e=>{
    if(e.target.closest("button")&&!root.classList.contains("otc-collapsed"))return;
    const r=root.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};
    try{head.setPointerCapture(e.pointerId);}catch(_){}
  });
  head.addEventListener("pointermove",e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;
    e.preventDefault();
    root.style.left=Math.max(0,Math.min(innerWidth-root.offsetWidth,drag.left+dx))+"px";
    root.style.top=Math.max(0,Math.min(innerHeight-root.offsetHeight,drag.top+dy))+"px";
    root.style.right="auto";
  });
  const stop=e=>{
    if(drag&&(!e||e.pointerId===drag.id)){
      if(drag.moved)suppressBubbleClick=true;
      drag=null;
    }
  };
  head.addEventListener("pointerup",stop);head.addEventListener("pointercancel",stop);head.addEventListener("lostpointercapture",stop);
  total();loadSymbols().catch(e=>{setStatus("خطای اتصال");$("otc-reason").textContent=e.message;});
  window.addEventListener("pagehide",()=>{});
})();