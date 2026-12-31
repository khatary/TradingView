const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store"
};

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...cors, "content-type": "application/json; charset=utf-8" }
});

const BROKERS = {
  "pocket-option": { broker: "pocketoption", prefix: "po." },
  "quotex": { broker: "quotex", prefix: "" }
};

const TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];
const TREND_TF = {
  "1m": "5m",
  "5m": "30m",
  "15m": "1h"
};

function apiError(message, status = 502) {
  return json({ ok: false, error: message }, status);
}

async function otcGet(path, params, env) {
  if (!env?.OTCFEED_API_KEY) throw new Error("OTCFEED_API_KEY_NOT_CONFIGURED");
  const url = new URL("https://otcfeed.com" + path);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + env.OTCFEED_API_KEY },
    signal: AbortSignal.timeout(12000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || "OTC data provider request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}

function ema(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gain = 0;
  let loss = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gain += change;
    else loss -= change;
  }
  if (loss === 0) return 100;
  if (gain === 0) return 0;
  return 100 - 100 / (1 + gain / loss);
}

function atr(candles, period = 14) {
  if (candles.length < period + 1) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const previousClose = candles[i - 1].close;
    trs.push(Math.max(
      c.high - c.low,
      Math.abs(c.high - previousClose),
      Math.abs(c.low - previousClose)
    ));
  }
  const recent = trs.slice(-period);
  return recent.reduce((sum, value) => sum + value, 0) / recent.length;
}

function adx(candles, period = 14) {
  if (candles.length < period * 2 + 1) return null;
  const trValues = [];
  const plusValues = [];
  const minusValues = [];

  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];
    const up = current.high - previous.high;
    const down = previous.low - current.low;
    trValues.push(Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close)
    ));
    plusValues.push(up > down && up > 0 ? up : 0);
    minusValues.push(down > up && down > 0 ? down : 0);
  }

  const dx = [];
  for (let i = period - 1; i < trValues.length; i++) {
    const tr = trValues.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
    const plus = plusValues.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
    const minus = minusValues.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
    const pdi = tr ? 100 * plus / tr : 0;
    const mdi = tr ? 100 * minus / tr : 0;
    dx.push(pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0);
  }
  if (dx.length < period) return null;
  return dx.slice(-period).reduce((a, b) => a + b, 0) / period;
}

function bollinger(values, period = 20, multiplier = 2) {
  if (values.length < period) return null;
  const sample = values.slice(-period);
  const mean = sample.reduce((a, b) => a + b, 0) / period;
  const variance = sample.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  return { middle: mean, upper: mean + multiplier * deviation, lower: mean - multiplier * deviation };
}

function validateCandles(candles) {
  if (!Array.isArray(candles) || candles.length < 50) {
    return "حداقل ۵۰ کندل بسته‌شده برای تحلیل معتبر لازم است.";
  }
  let previousTime = -Infinity;
  for (const candle of candles) {
    const values = [candle.open, candle.high, candle.low, candle.close, candle.time];
    if (!values.every(Number.isFinite)) return "ساختار داده OHLC نامعتبر است.";
    if (candle.high < Math.max(candle.open, candle.close, candle.low) ||
        candle.low > Math.min(candle.open, candle.close, candle.high)) {
      return "مقادیر سقف و کف کندل نامعتبر است.";
    }
    if (candle.time <= previousTime) return "ترتیب زمانی کندل‌ها نامعتبر است.";
    previousTime = candle.time;
  }
  return null;
}

function analyzeStrategy(entryCandles, trendCandles, payout, risk = {}) {
  const entryError = validateCandles(entryCandles);
  const trendError = validateCandles(trendCandles);
  if (entryError) return { signal: "WAIT", reason: entryError };
  if (trendError) return { signal: "WAIT", reason: "داده تایم‌فریم بالاتر: " + trendError };
  if (!Number.isFinite(Number(payout)) || Number(payout) < 85) {
    return { signal: "WAIT", reason: "درصد پرداخت معتبر نیست یا کمتر از ۸۵٪ است." };
  }
  if (risk.openTrade === true) return { signal: "WAIT", reason: "یک معامله باز گزارش شده است." };
  if (Number(risk.dailyLossPct || 0) >= 5) return { signal: "WAIT", reason: "حد توقف زیان روزانه ۵٪ فعال شده است." };
  if (Number(risk.consecutiveLosses || 0) >= 3) return { signal: "WAIT", reason: "پس از سه زیان متوالی، معامله متوقف است." };

  const closes = entryCandles.map(c => c.close);
  const trendCloses = trendCandles.map(c => c.close);
  const last = entryCandles[entryCandles.length - 1];
  const previous = entryCandles[entryCandles.length - 2];
  const currentRsi = rsi(closes, 14);
  const rangeRsi = rsi(closes, 7);
  const currentAdx = adx(entryCandles, 14);
  const currentAtr = atr(entryCandles, 14);
  const entryEma9 = ema(closes.slice(-40), 9);
  const entryEma21 = ema(closes.slice(-40), 21);
  const trendEma9 = ema(trendCloses.slice(-40), 9);
  const trendEma21 = ema(trendCloses.slice(-40), 21);
  const bands = bollinger(closes, 20, 2);

  if ([currentRsi, rangeRsi, currentAdx, currentAtr, entryEma9, entryEma21, trendEma9, trendEma21].some(v => v === null) || !bands) {
    return { signal: "WAIT", reason: "برای محاسبه شاخص‌ها داده کافی نیست." };
  }
  if (last.high - last.low > 2 * currentAtr) {
    return { signal: "WAIT", reason: "کندل غیرعادی است؛ طول آن بیش از دو برابر ATR است." };
  }
  if (currentAdx >= 20 && currentAdx <= 25) {
    return { signal: "WAIT", reason: "ADX بین ۲۰ تا ۲۵ است؛ محدوده عدم معامله." };
  }

  const metrics = {
    adx: Number(currentAdx.toFixed(2)),
    rsi14: Number(currentRsi.toFixed(2)),
    rsi7: Number(rangeRsi.toFixed(2)),
    entryEma9: entryEma9,
    entryEma21: entryEma21,
    trendEma9: trendEma9,
    trendEma21: trendEma21,
    atr14: currentAtr,
    bollinger: bands
  };

  if (currentAdx > 25) {
    const bullishTrend = trendEma9 > trendEma21;
    const bearishTrend = trendEma9 < trendEma21;
    const bullishPullback = last.low <= entryEma21 && last.close > entryEma9 && last.close > last.open;
    const bearishPullback = last.high >= entryEma21 && last.close < entryEma9 && last.close < last.open;

    if (bullishTrend && bullishPullback && currentRsi >= 45 && currentRsi <= 65) {
      return { signal: "CALL", mode: "TREND", reason: "روند صعودی تایم‌فریم بالاتر، پولبک EMA21 و کندل صعودی تأیید شدند.", metrics };
    }
    if (bearishTrend && bearishPullback && currentRsi >= 35 && currentRsi <= 55) {
      return { signal: "PUT", mode: "TREND", reason: "روند نزولی تایم‌فریم بالاتر، پولبک EMA21 و کندل نزولی تأیید شدند.", metrics };
    }
    return { signal: "WAIT", mode: "TREND", reason: "شرایط کامل ورود در روند تأیید نشد.", metrics };
  }

  if (currentAdx < 20) {
    const callReentry = previous.close < bands.lower && last.close >= bands.lower && last.close <= bands.upper && rangeRsi < 25;
    const putReentry = previous.close > bands.upper && last.close <= bands.upper && last.close >= bands.lower && rangeRsi > 75;

    if (callReentry) return { signal: "CALL", mode: "RANGE", reason: "بازگشت قیمت به داخل باند پایین همراه RSI7 زیر ۲۵.", metrics };
    if (putReentry) return { signal: "PUT", mode: "RANGE", reason: "بازگشت قیمت به داخل باند بالا همراه RSI7 بالای ۷۵.", metrics };
    return { signal: "WAIT", mode: "RANGE", reason: "شرایط برگشت از باند بولینگر تأیید نشد.", metrics };
  }

  return { signal: "WAIT", reason: "شرایط بازار برای ورود مناسب نیست.", metrics };
}

async function getClosedCandles(symbol, timeframe, broker, env, limit = 120) {
  const data = await otcGet("/v1/candles", {
    symbol,
    tf: timeframe,
    limit,
    broker
  }, env);
  const candles = (data.candles || []).filter(c => c.complete === true).map(c => ({
    time: Number(c.time),
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close)
  }));
  return { candles, payout: data.payout?.value ?? null, rawPayout: data.payout || null };
}

async function handleMarket(url, env) {
  const platform = url.searchParams.get("platform");
  const config = BROKERS[platform];
  if (!config) return apiError("Unsupported platform", 400);

  if (url.pathname === "/market/symbols") {
    const data = await otcGet("/v1/symbols", {}, env);
    const symbols = (data.symbols || []).filter(s => s.broker === config.broker);
    return json({ ok: true, platform, symbols, provider: "OTCFeed", mode: "read-only" });
  }

  if (url.pathname === "/market/payouts") {
    const requestedMinimum = Number(url.searchParams.get("minPayout") || 85);
    const minPayout = Number.isFinite(requestedMinimum)
      ? Math.min(100, Math.max(0, requestedMinimum))
      : 85;
    const data = await otcGet("/v1/symbols", {}, env);
    const now = Date.now() / 1000;
    const symbols = (data.symbols || [])
      .filter(s => {
        const payout = s.payout;
        const isOtc = s.market === "otc";
        const isLive = s.status === "LIVE" || s.live === true;
        const payoutFresh = Number.isFinite(Number(payout?.at)) &&
          now - Number(payout.at) <= 180;
        return s.broker === config.broker &&
          isOtc &&
          isLive &&
          payout?.active === true &&
          Number(payout.value) >= minPayout &&
          payoutFresh;
      })
      .sort((a, b) => Number(b.payout.value) - Number(a.payout.value))
      .slice(0, 50)
      .map(s => ({
        symbol: s.symbol,
        name: s.name,
        payout: s.payout.value,
        payoutAt: s.payout.at,
        status: s.status,
        updated: s.updated
      }));

    return json({
      ok: true,
      platform,
      minPayout,
      count: symbols.length,
      symbols,
      provider: "OTCFeed",
      note: "فقط نمادهای OTC با وضعیت LIVE، پرداخت فعال و زمان به‌روزرسانی پرداخت حداکثر ۳ دقیقه نمایش داده می‌شوند."
    });
  }

  if (url.pathname === "/market/live") {
    const symbol = url.searchParams.get("symbol");
    const tf = url.searchParams.get("tf") || "1m";
    if (!symbol || !/^[A-Za-z0-9._-]{3,80}$/.test(symbol)) return apiError("Invalid symbol", 400);
    const valid = platform === "pocket-option" ? symbol.startsWith("po.") : !symbol.startsWith("po.");
    if (!valid) return apiError("Symbol does not belong to selected platform", 400);
    if (!TIMEFRAMES.includes(tf)) return apiError("Unsupported timeframe", 400);
    const data = await otcGet("/v1/candles", { symbol, tf, limit: 3, broker: config.broker }, env);
    const candles = Array.isArray(data.candles) ? data.candles : [];
    const currentCandle = [...candles].reverse().find(c => c.complete === false) || null;
    const latest = candles[candles.length - 1] || null;
    return json({
      ok: true, platform, symbol, timeframe: tf, provider: "OTCFeed",
      dataStatus: currentCandle ? "forming-candle" : latest ? "latest-candle-only" : "no-data",
      currentCandle,
      latestPrice: latest ? Number(latest.close) : null,
      latestCandleTime: latest ? Number(latest.time) : null,
      candles,
      payout: data.payout || null,
      execution: "disabled",
      mode: "demo",
      note: "قیمت و کندل از فید مستقل OTCFeed دریافت می‌شود؛ پیش از استفاده معاملاتی با نمودار بروکر تطبیق دهید."
    });
  }

  if (url.pathname === "/market/candles") {
    const symbol = url.searchParams.get("symbol");
    const tf = url.searchParams.get("tf") || "1m";
    const limit = Math.min(500, Math.max(50, Number(url.searchParams.get("limit") || 120)));
    if (!symbol || !/^[A-Za-z0-9._-]{3,80}$/.test(symbol)) return apiError("Invalid symbol", 400);
    const valid = platform === "pocket-option" ? symbol.startsWith("po.") : !symbol.startsWith("po.");
    if (!valid) return apiError("Symbol does not belong to selected platform", 400);
    if (!TIMEFRAMES.includes(tf)) return apiError("Unsupported timeframe", 400);
    const result = await getClosedCandles(symbol, tf, config.broker, env, limit);
    return json({
      ok: true, platform, symbol, timeframe: tf, provider: "OTCFeed",
      dataStatus: result.candles.length ? "received" : "no-closed-candles",
      candles: result.candles, payout: result.rawPayout,
      execution: "disabled", mode: "demo"
    });
  }

  if (url.pathname === "/market/analyze") {
    const symbol = url.searchParams.get("symbol");
    const tf = url.searchParams.get("tf") || "1m";
    if (!symbol || !/^[A-Za-z0-9._-]{3,80}$/.test(symbol)) return apiError("Invalid symbol", 400);
    if (!TIMEFRAMES.includes(tf) || !TREND_TF[tf]) {
      return apiError("تایم‌فریم تحلیل باید ۱، ۵ یا ۱۵ دقیقه باشد.", 400);
    }
    const valid = platform === "pocket-option" ? symbol.startsWith("po.") : !symbol.startsWith("po.");
    if (!valid) return apiError("Symbol does not belong to selected platform", 400);

    const [entry, trend] = await Promise.all([
      getClosedCandles(symbol, tf, config.broker, env, 120),
      getClosedCandles(symbol, TREND_TF[tf], config.broker, env, 120)
    ]);
    const selectedPayout = Number(url.searchParams.get("payout"));
    const payoutAt = Number(url.searchParams.get("payoutAt"));
    const payoutActive = url.searchParams.get("payoutActive") === "true";
    const payoutFresh = Number.isFinite(payoutAt) && payoutAt > 0 &&
      Date.now() / 1000 - payoutAt >= -30 &&
      Date.now() / 1000 - payoutAt <= 180;
    const payout = entry.payout ?? (payoutActive && payoutFresh ? selectedPayout : null);
    const analysis = analyzeStrategy(entry.candles, trend.candles, payout, {
      openTrade: url.searchParams.get("openTrade") === "true",
      dailyLossPct: Number(url.searchParams.get("dailyLossPct") || 0),
      consecutiveLosses: Number(url.searchParams.get("consecutiveLosses") || 0)
    });

    return json({
      ok: true,
      platform,
      symbol,
      entryTimeframe: tf,
      trendTimeframe: TREND_TF[tf],
      entryCandles: entry.candles.length,
      trendCandles: trend.candles.length,
      payout,
      analysis,
      provider: "OTCFeed",
      mode: "demo",
      execution: "disabled",
      riskGuardNote: "وضعیت معامله باز و زیان روزانه فقط وقتی قابل اتکاست که کلاینت مقادیر واقعی را ارسال کند؛ این Worker به حساب کارگزاری دسترسی ندارد."
    });
  }

  return apiError("Not found", 404);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return json({ ok: true, service: "IR_Khatary OTC Trader", message: "Worker is running" });
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        ok: true,
        service: "otc-trader-analysis",
        platforms: Object.keys(BROKERS),
        provider: "OTCFeed",
        keyConfigured: Boolean(env?.OTCFEED_API_KEY),
        mode: "demo",
        execution: "disabled"
      });
    }
    if (request.method === "GET" && ["/market/symbols", "/market/payouts", "/market/live", "/market/candles", "/market/analyze"].includes(url.pathname)) {
      try {
        return await handleMarket(url, env);
      } catch (error) {
        if (error.message === "OTCFEED_API_KEY_NOT_CONFIGURED") {
          return apiError("API key is not configured on the Worker", 503);
        }
        return apiError(error.message || "Market data unavailable", error.status || 502);
      }
    }
    if (request.method === "POST" && url.pathname === "/analyze") {
      try {
        const body = await request.json();
        if (!Object.hasOwn(BROKERS, body.platform)) return apiError("Unsupported platform", 400);
        const result = analyzeStrategy(
          body.entryCandles,
          body.trendCandles,
          Number(body.payout),
          body.risk || {}
        );
        return json({
          ok: true,
          platform: body.platform,
          mode: "demo",
          execution: "disabled",
          analysis: result
        });
      } catch {
        return apiError("Invalid JSON payload", 400);
      }
    }
    return apiError("Not found", 404);
  }
};
