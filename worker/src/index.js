const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...cors, "content-type": "application/json; charset=utf-8" }
});
const BROKERS = {
  "pocket-option": { broker: "pocketoption", prefix: "po." },
  "quotex": { broker: "quotex", prefix: "" }
};
function apiError(message, status = 502) {
  return json({ ok: false, error: message }, status);
}
async function otcGet(path, params, env) {
  if (!env.OTCFEED_API_KEY) throw new Error("OTCFEED_API_KEY_NOT_CONFIGURED");
  const url = new URL("https://otcfeed.com" + path);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    headers: { "Authorization": "Bearer " + env.OTCFEED_API_KEY },
    signal: AbortSignal.timeout(12000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || "OTC data provider request failed");
    error.status = response.status;
    error.code = body.code || "provider_error";
    throw error;
  }
  return body;
}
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
    return { signal:"WAIT", reason:"حداقل ۳۰ کندل بسته‌شدهٔ معتبر لازم است." };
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
  if (!Number.isFinite(payout) || payout < 85) return {signal:"WAIT",reason:"درصد پرداخت معتبر نیست یا کمتر از ۸۵٪ است."};
  if (a === null || r === null || !atr) return {signal:"WAIT",reason:"داده برای محاسبه کافی نیست."};
  if (a >= 20 && a <= 25) return {signal:"WAIT",reason:"ADX در محدودهٔ عدم معامله است."};
  if (last.high-last.low > 2*atr) return {signal:"WAIT",reason:"کندل غیرعادی؛ طول بیش از ۲ برابر ATR."};
  // Deliberately remain WAIT until full user strategy is implemented:
  // higher-timeframe trend, EMA21 pullback, closed-candle confirmation,
  // Bollinger range reversal, open-trade and daily-risk guards.
  return {
    signal:"WAIT",
    reason:"داده دریافت شد؛ فیلترهای کامل استراتژی و تأیید تایم‌فریم بالاتر هنوز تکمیل نشده‌اند.",
    metrics:{rsi:r,adx_approx:a,ema9:fast,ema21:slow,atr}
  };
}
async function handleMarket(url, env) {
  const platform = url.searchParams.get("platform");
  const config = BROKERS[platform];
  if (!config) return apiError("Unsupported platform", 400);

  if (url.pathname === "/market/symbols") {
    const data = await otcGet("/v1/symbols", {}, env);
    const symbols = (data.symbols || []).filter(s => s.broker === config.broker);
    return json({ok:true,platform,symbols,provider:"OTCFeed",mode:"read-only"});
  }

  if (url.pathname === "/market/candles") {
    const symbol = url.searchParams.get("symbol");
    const tf = url.searchParams.get("tf") || "1m";
    const limit = Math.min(500, Math.max(30, Number(url.searchParams.get("limit") || 100)));
    if (!symbol || !/^[A-Za-z0-9._-]{3,80}$/.test(symbol)) return apiError("Invalid symbol", 400);
    const valid = platform === "pocket-option" ? symbol.startsWith("po.") : !symbol.startsWith("po.");
    if (!valid) return apiError("Symbol does not belong to selected platform", 400);
    if (!["30s","1m","2m","3m","5m","10m","15m","30m","1h"].includes(tf)) return apiError("Unsupported timeframe", 400);
    const data = await otcGet("/v1/candles", {symbol,tf,limit,broker:config.broker}, env);
    const closed = (data.candles || []).filter(c => c.complete === true);
    const payout = data.payout?.value ?? null;
    const result = analyze(closed, Number(payout));
    const last = closed[closed.length - 1] || null;
    return json({
      ok:true,platform,symbol,timeframe:tf,provider:"OTCFeed",
      dataStatus:last ? "received" : "no-closed-candles",
      candles:closed,lastCandle:last,payout:data.payout || null,
      analysis:result,execution:"disabled",mode:"demo",
      historyLimited:Boolean(data.history_limited)
    });
  }
  return apiError("Not found",404);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, {headers:cors});
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ok:true,service:"otc-trader-analysis",platforms:Object.keys(BROKERS),provider:"OTCFeed",keyConfigured:Boolean(env?.OTCFEED_API_KEY),mode:"demo"});
    }
    if (request.method === "GET" && ["/market/symbols","/market/candles"].includes(url.pathname)) {
      try { return await handleMarket(url, env); }
      catch (error) {
        if (error.message === "OTCFEED_API_KEY_NOT_CONFIGURED") return apiError("API key is not configured on the Worker", 503);
        return apiError(error.message || "Market data unavailable", error.status || 502);
      }
    }
    if (request.method === "POST" && url.pathname === "/analyze") {
      try {
        const body = await request.json();
        if (!Object.hasOwn(BROKERS, body.platform)) return apiError("Unsupported platform",400);
        if (!Array.isArray(body.candles)) return apiError("candles must be an array",400);
        return json({platform:body.platform,mode:"demo",execution:"disabled",...analyze(body.candles,Number(body.payout ?? 0))});
      } catch { return apiError("Invalid JSON payload",400); }
    }
    return apiError("Not found",404);
  }
};
