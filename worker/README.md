# OTC Trader Analysis Worker

## Endpoints
- `GET /health`: health check and supported platform names.
- `POST /analyze`: demo-only analysis of a supplied OHLC candle array.

Example request:
```json
{
  "platform": "pocket-option",
  "payout": 92,
  "candles": [
    {"time": 1735600000, "open": 1.1, "high": 1.2, "low": 1.0, "close": 1.15}
  ]
}
```

Use `platform: "quotex"` for Quotex. At least 30 candles are required.

## Important limitations
This Worker does not connect to either broker and does not fetch prices. A trusted, authorized OHLC feed matching the platform's OTC quotes must be integrated before signals can be considered meaningful. No credentials, cookies, session tokens, or private endpoints are used. Automatic order execution is intentionally absent.

The current trend logic is an initial conservative scaffold, not the complete strategy specification. Higher-timeframe confirmation, EMA21 pullback, Bollinger range entries, candle-close timing, open-trade lockout, daily risk limits, payout validation from source data, and full backtest/logging still need implementation and tests.
