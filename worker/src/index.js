const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type" }
});

function ema(values, period) {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}
function trueRanges(candles) {
  return candles.slice(1).map((c, i) => {
    const prev = candles[i].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
  });
}
function adxApprox(candles, period = 14) {
  if (candles.length < period + 2) return null;
  let plus = 0, minus = 0, tr = 0;
  for (let i = candles.length - period; i < candles.length; i++) {
    const cur = candles[i], prev = candles[i - 1];
    const up = cur.high - prev.high, down = prev.low - cur.low;
    plus += up > down && up > 0 ? up : 0;
    minus += down > up && down > 0 ? down : 0;
    tr += Math.max(cur.high-cur.low, Math.abs(cur.high-prev.close), Math.abs(cur.low-prev.close));
  }
  if (!tr) return 0;
  const pdi = 100 * plus / tr, mdi = 100 * minus / tr;
  return pdi + mdi ? 100 * Math.abs(pdi-mdi)/(pdi+mdi) : 0;
}
function analyze(candles, payout) {
  if (!Array.isArray(candles) || candles.length < 30) {
    return { signal:"WAIT", reason:"حداقل ۳۰ کندل معتبر لازم است." };
  }
  for (const c of candles) {
    if (![c.open,c.high,c.low,c.close,c.time].every(Number.isFinite) ||
        c.high < Math.max(c.open,c.close,c.low) ||
        c.low > Math.min(c.open,c.close,c.high)) {
      return { signal:"WAIT", reason:"ساختار دادهٔ OHLC نامعتبر است." };
    }
  }
  const closes = candles.map(c => c.close);
  const last = candles[candles.length - 1];
  const r = rsi(closes, 14), a = adxApprox(candles, 14);
  const fast = ema(closes.slice(-30), 9), slow = ema(closes.slice(-30), 21);
  const ranges = trueRanges(candles);
  const atr = ranges.slice(-14).reduce((s,v)=>s+v,0)/14;
  if (payout < 85) return {signal:"WAIT",reason:"درصد پرداخت کمتر از ۸۵٪ است."};
  if (a === null || r === null || !atr) return {signal:"WAIT",reason:"داده برای محاسبه کافی نیست."};
  if (a >= 20 && a <= 25) return {signal:"WAIT",reason:"ADX در محدودهٔ عدم معامله است."};
  if (last.high-last.low > 2*atr) return {signal:"WAIT",reason:"کندل غیرعادی؛ طول بیش از ۲ برابر ATR."};
  // Conservative initial trend-only gate. Range/Bollinger setup and higher-TF
  // confirmation are deliberately withheld until complete candle feeds exist.
  if (a > 25 && fast > slow && r >= 45 && r <= 65 && last.close > last.open) {
    return {signal:"CALL",reason:"فیلتر اولیهٔ روند صعودی برقرار است.",metrics:{rsi:r,adx:a,ema9:fast,ema21:slow,atr}};
  }
  if (a > 25 && fast < slow && r >= 35 && r <= 55 && last.close < last.open) {
    return {signal:"PUT",reason:"فیلتر اولیهٔ روند نزولی برقرار است.",metrics:{rsi:r,adx:a,ema9:fast,ema21:slow,atr}};
  }
  return {signal:"WAIT",reason:"شرایط کامل ورود تأیید نشد.",metrics:{rsi:r,adx:a,ema9:fast,ema21:slow,atr}};
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, {headers:{
      "access-control-allow-origin":"*",
      "access-control-allow-methods":"POST, OPTIONS",
      "access-control-allow-headers":"content-type"
    }});
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ok:true,service:"otc-trader-analysis",platforms:["pocket-option","quotex"],mode:"demo"});
    }
    if (request.method !== "POST" || url.pathname !== "/analyze") {
      return json({error:"Not found"},404);
    }
    try {
      const body = await request.json();
      if (!["pocket-option","quotex"].includes(body.platform)) return json({error:"Unsupported platform"},400);
      if (!Array.isArray(body.candles)) return json({error:"candles must be an array"},400);
      const result = analyze(body.candles, Number(body.payout ?? 0));
      return json({platform:body.platform,mode:"demo",execution:"disabled",...result});
    } catch {
      return json({error:"Invalid JSON payload"},400);
    }
  }
};