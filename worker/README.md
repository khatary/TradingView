# OTC Trader Analysis Worker

## Read-only market-data connection

The Worker retrieves platform-specific OTC market data through OTCFeed. It does not log in to either broker and does not read browser cookies, session tokens, passwords, or private platform endpoints.

Configure the secret on Cloudflare as `OTCFEED_API_KEY`. Never put the key in extension JavaScript, GitHub source files, a URL, or chat.

### Endpoints
- `GET /health`: service state and whether the secret is configured (never returns the key).
- `GET /market/symbols?platform=pocket-option`: Pocket Option OTC symbols.
- `GET /market/symbols?platform=quotex`: Quotex OTC symbols.
- `GET /market/candles?platform=pocket-option&symbol=po.EURUSD_otc&tf=1m&limit=100`
- `GET /market/candles?platform=quotex&symbol=EURUSD_otc&tf=1m&limit=100`
- `POST /analyze`: legacy demo endpoint for supplied OHLC data.

Supported timeframes: 30s, 1m, 2m, 3m, 5m, 10m, 15m, 30m, 1h. Only complete candles are passed to the analysis stage.

## Configure on Cloudflare
1. Deploy this Worker from the `worker` directory using Wrangler, or connect the GitHub repository to Cloudflare Workers Builds.
2. In Worker settings, open **Settings → Variables and Secrets**.
3. Add an encrypted secret named `OTCFEED_API_KEY` with the key from your OTCFeed account.
4. Redeploy, then open `/health`; `keyConfigured` must be true.
5. Test each `/market/symbols` endpoint before using the extension.

CLI alternative:
```sh
npx wrangler secret put OTCFEED_API_KEY
npx wrangler deploy
```

## Provider limits and accuracy
OTCFeed is an independent third-party data provider, not affiliated with Pocket Option or Quotex. Its free key currently allows 5 different symbols per day and 50 requests per day, without live streaming; live streaming and all symbols require a paid plan. Check the provider's current limits before use. Do not treat external data as identical to the broker's live chart without measuring timestamp and price differences.

The initial analysis deliberately returns WAIT until the full strategy is implemented: higher-timeframe confirmation, EMA21 pullback, Bollinger range reversal, candle-close synchronization, open-trade lockout, daily risk limits, and complete trade logging are not yet finished.

Automatic order execution is intentionally disabled.
