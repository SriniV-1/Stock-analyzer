"""Account parameters, instrument universe, and tunable weights.

Edit this file to change risk appetite, add instruments, or retune the
synthesis. Per-contract multipliers are USD P&L per 1.00 index/price move.
"""

from __future__ import annotations

from dataclasses import dataclass

# --- Account & risk -------------------------------------------------------
ACCOUNT_SIZE = 100_000.0     # simulated competition account
RISK_PER_TRADE = 0.01        # risk ~1% of account per trade
ATR_STOP_MULT = 1.5          # stop distance = k * ATR
TAKE_PROFIT_R = 2.0          # take-profit at this many R (reward:risk)
MAX_CONTRACTS = 50           # safety cap on micro contract count
GO_THRESHOLD = 65.0          # conviction (0-100) required for a GO


@dataclass(frozen=True)
class Instrument:
    code: str                # contract we actually trade (a micro)
    name: str
    data_ticker: str         # yfinance symbol used for price/signal
    category: str            # index / energy / metals / crypto / fx / rates / ag
    multiplier: float | None # USD P&L per 1.00 move; None => unverified
    verified: bool = True    # False => never size; flag "verify against sim specs"


# Signal is read from the standard continuous contract (reliable free data);
# sizing uses the MICRO multiplier supplied by the competition brief.
# Multipliers given as known-good: MES 5, MNQ 2, MGC 10, MCL 100, MBT 0.10, MET 0.10.
INSTRUMENTS: dict[str, Instrument] = {
    "MES": Instrument("MES", "Micro E-mini S&P 500",    "ES=F",  "index",  5.0),
    "MNQ": Instrument("MNQ", "Micro E-mini Nasdaq-100", "NQ=F",  "index",  2.0),
    "MGC": Instrument("MGC", "Micro Gold",              "GC=F",  "metals", 10.0),
    "MCL": Instrument("MCL", "Micro WTI Crude Oil",     "CL=F",  "energy", 100.0),
    "MBT": Instrument("MBT", "Micro Bitcoin",           "BTC=F", "crypto", 0.10),
    "MET": Instrument("MET", "Micro Ether",             "ETH=F", "crypto", 0.10),
    # To add e.g. an FX or rates micro whose multiplier you have not verified:
    #   "M6E": Instrument("M6E", "Micro EUR/USD", "EURUSD=X", "fx", None, verified=False),
    # It will be analyzed but never sized until you confirm the multiplier.
}

# This week's focus per the brief: energy, metals, index.
DEFAULT_SYMBOLS = ["MCL", "MGC", "MES"]

# Conviction = 100 * trend_strength * vol_factor * event_down_weight.
VOL_FACTORS = {"calm": 0.85, "normal": 1.0, "elevated": 0.9, "extreme": 0.5}
