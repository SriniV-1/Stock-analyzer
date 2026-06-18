"""The analysis agents. Each class has one responsibility and a small,
explicit input/output contract so the pipeline can compose them.

    DataAgent          -> recent OHLCV bars
    TrendAgent         -> directional read (trend + momentum)
    VolatilityAgent    -> ATR + risk regime
    EventAgent         -> scheduled-event mute / down-weight
    RiskSizingAgent    -> contracts, stop, target for the account
    SynthesisAgent     -> one conviction score + go/no-go
    AnalystAgent       -> one-line rationale + veto (LLM or rule-based)
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass, field
from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from .config import (ACCOUNT_SIZE, ATR_STOP_MULT, GO_THRESHOLD, INSTRUMENTS,
                     MAX_CONTRACTS, RISK_PER_TRADE, TAKE_PROFIT_R, VOL_FACTORS,
                     Instrument)
from .data import DataSource

log = logging.getLogger("cme.agents")

LONG, SHORT, FLAT = "LONG", "SHORT", "FLAT"


# --------------------------------------------------------------------------
# DataAgent
# --------------------------------------------------------------------------
class DataAgent:
    """Ingests recent price data per instrument via a swappable DataSource."""

    def __init__(self, source: DataSource, interval: str = "5m", lookback: str = "5d") -> None:
        self.source = source
        self.interval = interval
        self.lookback = lookback

    def bars(self, inst: Instrument) -> pd.DataFrame | None:
        df = self.source.fetch(inst.data_ticker, interval=self.interval, lookback=self.lookback)
        if df is None or len(df) < 30:  # not enough history to analyze
            return None
        return df


# --------------------------------------------------------------------------
# TrendAgent
# --------------------------------------------------------------------------
@dataclass
class TrendSignal:
    direction: str        # LONG / SHORT / FLAT
    strength: float       # 0..1
    rsi: float
    ema_fast: float
    ema_slow: float


class TrendAgent:
    """Directional analysis: EMA stack + slope + RSI momentum."""

    def __init__(self, fast: int = 9, slow: int = 21, rsi_len: int = 14) -> None:
        self.fast, self.slow, self.rsi_len = fast, slow, rsi_len

    def analyze(self, df: pd.DataFrame) -> TrendSignal:
        close = df["Close"]
        ema_f = close.ewm(span=self.fast, adjust=False).mean()
        ema_s = close.ewm(span=self.slow, adjust=False).mean()
        f, s = float(ema_f.iloc[-1]), float(ema_s.iloc[-1])
        slope = (s - float(ema_s.iloc[-6])) / float(ema_s.iloc[-6])  # 5-bar slope
        rsi = self._rsi(close, self.rsi_len)

        if f > s and slope > 0:
            direction = LONG
        elif f < s and slope < 0:
            direction = SHORT
        else:
            direction = FLAT

        # Strength blends EMA separation, slope steepness, and RSI extension.
        gap_score = min(abs(f - s) / s / 0.004, 1.0)   # 0.4% separation saturates
        slope_score = min(abs(slope) / 0.003, 1.0)
        rsi_score = min(abs(rsi - 50) / 25.0, 1.0)
        strength = gap_score * 0.40 + slope_score * 0.35 + rsi_score * 0.25
        if direction == FLAT:
            strength *= 0.3
        return TrendSignal(direction, round(strength, 3), round(rsi, 1), round(f, 2), round(s, 2))

    @staticmethod
    def _rsi(close: pd.Series, n: int) -> float:
        delta = close.diff()
        up = delta.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
        down = (-delta.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
        rs = up / down.replace(0, 1e-9)
        return float((100 - 100 / (1 + rs)).iloc[-1])


# --------------------------------------------------------------------------
# VolatilityAgent
# --------------------------------------------------------------------------
@dataclass
class VolState:
    atr: float        # in price points
    atr_pct: float    # percentile (0..1) within recent history
    regime: str       # calm / normal / elevated / extreme


class VolatilityAgent:
    """Volatility / risk-regime assessment via ATR and its percentile."""

    def __init__(self, n: int = 14, window: int = 200) -> None:
        self.n, self.window = n, window

    def analyze(self, df: pd.DataFrame) -> VolState:
        high, low, close = df["High"], df["Low"], df["Close"]
        prev = close.shift(1)
        tr = pd.concat([high - low, (high - prev).abs(), (low - prev).abs()], axis=1).max(axis=1)
        atr_series = tr.ewm(alpha=1 / self.n, adjust=False).mean()
        atr = float(atr_series.iloc[-1])

        recent = atr_series.tail(self.window)
        pct = float((recent <= atr).mean())
        if pct < 0.35:
            regime = "calm"
        elif pct < 0.70:
            regime = "normal"
        elif pct < 0.90:
            regime = "elevated"
        else:
            regime = "extreme"
        return VolState(round(atr, 4), round(pct, 2), regime)


# --------------------------------------------------------------------------
# EventAgent
# --------------------------------------------------------------------------
@dataclass
class EventState:
    muted: bool
    down_weight: float   # 1.0 = no effect, <1.0 = down-weighted
    note: str = ""


class EventAgent:
    """Scheduled-event awareness. Mutes or down-weights signals in windows
    loaded from an editable JSON calendar."""

    def __init__(self, path: str) -> None:
        self.tz = ZoneInfo("America/New_York")
        self.events: list[dict] = self._load(path)

    def _load(self, path: str) -> list[dict]:
        try:
            with open(path) as fh:
                raw = json.load(fh)
        except FileNotFoundError:
            log.warning("event calendar not found at %s — no events loaded", path)
            return []
        self.tz = ZoneInfo(raw.get("timezone", "America/New_York"))
        out = []
        for ev in raw.get("events", []):
            try:
                out.append({
                    "label": ev["label"],
                    "start": datetime.fromisoformat(ev["start"]).replace(tzinfo=self.tz),
                    "end": datetime.fromisoformat(ev["end"]).replace(tzinfo=self.tz),
                    "mode": ev.get("mode", "flag"),
                    "down_weight": float(ev.get("down_weight", 0.6)),
                    "categories": set(ev.get("categories", [])),
                })
            except (KeyError, ValueError) as e:
                log.warning("skipping malformed event %r: %s", ev, e)
        return out

    def assess(self, category: str, now: datetime | None = None) -> EventState:
        now = now or datetime.now(self.tz)
        muted, dw, notes = False, 1.0, []
        for ev in self.events:
            if category not in ev["categories"] or not (ev["start"] <= now <= ev["end"]):
                continue
            if ev["mode"] == "mute":
                muted = True
                notes.append(f"MUTED: {ev['label']}")
            else:
                dw = min(dw, ev["down_weight"])
                notes.append(f"FLAG: {ev['label']}")
        return EventState(muted, dw, " | ".join(notes))


# --------------------------------------------------------------------------
# RiskSizingAgent
# --------------------------------------------------------------------------
@dataclass
class SizingPlan:
    contracts: int
    entry: float
    stop_price: float
    stop_points: float
    take_profit: float
    risk_budget: float    # dollars we're willing to risk (1% of account)
    est_risk: float       # actual dollars at risk for chosen contracts
    multiplier: float | None
    verified: bool
    note: str = ""


class RiskSizingAgent:
    """Position sizing: ~1% account risk, ATR-derived stops, micro contracts."""

    def __init__(self, account: float = ACCOUNT_SIZE, risk_pct: float = RISK_PER_TRADE,
                 k: float = ATR_STOP_MULT, tp_r: float = TAKE_PROFIT_R, cap: int = MAX_CONTRACTS) -> None:
        self.account, self.risk_pct = account, risk_pct
        self.k, self.tp_r, self.cap = k, tp_r, cap

    def size(self, inst: Instrument, entry: float, vol: VolState, direction: str) -> SizingPlan:
        risk_budget = self.account * self.risk_pct
        stop_points = self.k * vol.atr

        if inst.multiplier is None or not inst.verified:
            return SizingPlan(0, round(entry, 2), 0.0, round(stop_points, 4), 0.0,
                              round(risk_budget, 0), 0.0, inst.multiplier, False,
                              "Multiplier unverified — verify against sim specs before sizing")

        per_contract = stop_points * inst.multiplier
        contracts = int(risk_budget // per_contract) if per_contract > 0 else 0
        contracts = max(1, min(contracts, self.cap))
        est_risk = contracts * per_contract

        if direction == SHORT:
            stop_price = entry + stop_points
            take_profit = entry - stop_points * self.tp_r
        else:
            stop_price = entry - stop_points
            take_profit = entry + stop_points * self.tp_r

        note = ""
        if per_contract > risk_budget * 1.05:
            note = f"1 contract risks ${per_contract:,.0f} > ${risk_budget:,.0f} budget — size down or skip"
        return SizingPlan(contracts, round(entry, 2), round(stop_price, 2), round(stop_points, 4),
                          round(take_profit, 2), round(risk_budget, 0), round(est_risk, 0),
                          inst.multiplier, True, note)


# --------------------------------------------------------------------------
# SynthesisAgent
# --------------------------------------------------------------------------
@dataclass
class Synthesis:
    direction: str
    conviction: float    # 0..100
    decision: str        # GO / NO-GO
    reasons: list[str] = field(default_factory=list)


class SynthesisAgent:
    """Fuses the agents into one conviction score and a final go/no-go."""

    def __init__(self, threshold: float = GO_THRESHOLD) -> None:
        self.threshold = threshold

    def synthesize(self, trend: TrendSignal, vol: VolState, event: EventState) -> Synthesis:
        vf = VOL_FACTORS.get(vol.regime, 1.0)
        conviction = 100.0 * trend.strength * vf * event.down_weight
        if event.muted:
            conviction = 0.0
        conviction = round(conviction, 1)

        reasons = [
            f"trend {trend.direction} (str={trend.strength}, RSI={trend.rsi})",
            f"vol {vol.regime} (atr_pct={vol.atr_pct})",
        ]
        if event.note:
            reasons.append(event.note)

        go = trend.direction != FLAT and not event.muted and conviction >= self.threshold
        return Synthesis(trend.direction, conviction, "GO" if go else "NO-GO", reasons)


# --------------------------------------------------------------------------
# AnalystAgent (optional LLM)
# --------------------------------------------------------------------------
@dataclass
class AnalystVerdict:
    rationale: str
    veto: bool
    source: str   # "llm" or "rule"


class AnalystAgent:
    """Writes a one-line rationale and can veto. Uses the Anthropic API when
    ANTHROPIC_API_KEY is set; otherwise a deterministic rule-based fallback."""

    def __init__(self, model: str = "claude-haiku-4-5") -> None:
        self.model = model
        self.client = None
        if os.getenv("ANTHROPIC_API_KEY"):
            try:
                import anthropic
                self.client = anthropic.Anthropic()
                log.info("AnalystAgent: using Anthropic LLM (%s)", model)
            except Exception as e:
                log.warning("AnalystAgent: anthropic unavailable, rule-based fallback (%s)", e)
        else:
            log.info("AnalystAgent: no ANTHROPIC_API_KEY, running rule-based")

    def review(self, inst: Instrument, trend: TrendSignal, vol: VolState,
               event: EventState, synth: Synthesis, sizing: SizingPlan) -> AnalystVerdict:
        if self.client is not None:
            try:
                return self._llm(inst, trend, vol, event, synth, sizing)
            except Exception as e:
                log.warning("LLM analyst failed, rule-based fallback: %s", e)
        return self._rule(inst, trend, vol, event, synth)

    def _rule(self, inst: Instrument, trend: TrendSignal, vol: VolState,
              event: EventState, synth: Synthesis) -> AnalystVerdict:
        veto = vol.regime == "extreme"
        rationale = (f"{synth.direction} {inst.code}: {trend.direction.lower()} trend "
                     f"(RSI {trend.rsi}), {vol.regime} vol, conviction {synth.conviction:.0f}.")
        if event.note:
            rationale += f" {event.note.split(':')[0]} note in effect."
        if veto:
            rationale += " Veto: volatility extreme."
        return AnalystVerdict(rationale, veto, "rule")

    def _llm(self, inst: Instrument, trend: TrendSignal, vol: VolState,
             event: EventState, synth: Synthesis, sizing: SizingPlan) -> AnalystVerdict:
        facts = {
            "contract": inst.code, "name": inst.name, "category": inst.category,
            "proposed_direction": synth.direction, "conviction": synth.conviction,
            "rsi": trend.rsi, "trend_strength": trend.strength,
            "vol_regime": vol.regime, "atr": vol.atr,
            "event_note": event.note or "none",
            "entry": sizing.entry, "stop": sizing.stop_price, "contracts": sizing.contracts,
        }
        system = (
            "You are a risk-aware futures analyst for a 1-week paper-trading "
            "tournament on a $100k account. The goal is a high ending balance "
            "without blowing up. Given the signal facts, respond with STRICT JSON "
            '{"rationale": "<=1 sentence", "veto": true|false}. Veto only if the '
            "trade is clearly unsound (fighting a major scheduled event, or extreme "
            "volatility paired with weak conviction)."
        )
        msg = self.client.messages.create(
            model=self.model, max_tokens=200, system=system,
            messages=[{"role": "user", "content": json.dumps(facts)}],
        )
        text = "".join(b.text for b in msg.content if getattr(b, "type", None) == "text")
        text = text[text.find("{"): text.rfind("}") + 1]
        data = json.loads(text)
        return AnalystVerdict(str(data.get("rationale", "")).strip(), bool(data.get("veto", False)), "llm")
