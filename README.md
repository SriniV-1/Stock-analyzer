# CME Futures Alert System

A local, **notify-only** multi-agent monitoring loop for a CME Group paper-trading
competition ($100k simulated account, ~1 week, ranked by ending balance).

It watches a set of CME futures, scores candidate trades, and pushes an alert to
your phone when there's a high-conviction setup worth your attention. **It never
connects to or trades the competition simulator** — every trade is placed manually
by you. Treat its output as decision-support, not ground truth (data may be delayed).

## Agents

| Agent | Responsibility |
|-------|----------------|
| **DataAgent** | Ingests recent OHLCV per instrument behind a swappable `DataSource` (yfinance default). |
| **TrendAgent** | Directional read: EMA stack + slope + RSI momentum → LONG/SHORT/FLAT + strength. |
| **VolatilityAgent** | ATR and ATR-percentile → risk regime (calm/normal/elevated/extreme). |
| **EventAgent** | Mutes or down-weights signals around scheduled events (editable `events.json`). |
| **RiskSizingAgent** | ~1% account risk, ATR-derived stops, micro contracts, verified multipliers only. |
| **SynthesisAgent** | Fuses the agents into one 0–100 conviction score + final go/no-go. |
| **AnalystAgent** | One-line rationale + optional veto. Anthropic LLM if `ANTHROPIC_API_KEY` is set, else rule-based. |
| **NotificationAgent** | Fans alerts out to ntfy (phone), optional Discord/Slack webhook, desktop, and console. |

Data flow: `DataAgent → {Trend, Volatility} + EventAgent + RiskSizing → SynthesisAgent → AnalystAgent → DedupeGate → NotificationAgent`.

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # set NTFY_TOPIC (and optionally WEBHOOK_URL / ANTHROPIC_API_KEY)
```

## Usage

```bash
# Verify all notification channels (fires one sample alert, then exits)
python -m cme_alerts --test-alert --ntfy cme-alerts-srini-7f3k9

# One scan and exit
python -m cme_alerts --once

# Continuous monitoring (this week's focus: energy, metals, index)
python -m cme_alerts --symbols MCL,MGC,MES --interval 5m --ntfy cme-alerts-srini-7f3k9
```

### CLI flags
- `--symbols` — comma-separated contract codes (default `MCL,MGC,MES`)
- `--interval` — poll interval, e.g. `300`, `5m`, `30s` (default `5m`)
- `--ntfy` — ntfy topic for phone push (or set `NTFY_TOPIC`)
- `--webhook` — Discord/Slack webhook URL (or set `WEBHOOK_URL`)
- `--no-desktop` — disable desktop notifications
- `--once` — run a single scan and exit
- `--test-alert` — fire one sample alert through all channels and exit

## Instruments & multipliers

Signals are read from the standard continuous contract (reliable free data); sizing
uses the **micro** multiplier (USD P&L per 1.00 move):

| Code | Market | Data | Multiplier |
|------|--------|------|-----------:|
| MES | Micro E-mini S&P 500 | ES=F | 5 |
| MNQ | Micro E-mini Nasdaq-100 | NQ=F | 2 |
| MGC | Micro Gold | GC=F | 10 |
| MCL | Micro WTI Crude Oil | CL=F | 100 |
| MBT | Micro Bitcoin | BTC=F | 0.10 |
| MET | Micro Ether | ETH=F | 0.10 |

Any instrument with an **unverified** multiplier is analyzed but **never sized** —
the alert is flagged "verify against sim specs". Edit `cme_alerts/config.py` to add
instruments and `cme_alerts/events.json` to manage the event calendar.

## Risk

- Default ~1% account risk per trade ($1,000 on $100k), stops at 1.5×ATR, target 2R.
- Micro contracts by default, with a safety cap on contract count.
- Event windows (e.g. FOMC) mute affected markets so you don't get whipsawed.
