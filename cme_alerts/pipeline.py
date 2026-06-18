"""Orchestration: the DedupeGate and the Engine scan loop that wires every
agent together per instrument."""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timezone

from .agents import (AnalystAgent, DataAgent, EventAgent, RiskSizingAgent,
                     SynthesisAgent, TrendAgent, VolatilityAgent)
from .config import INSTRUMENTS
from .notifications import Alert, NotificationAgent

log = logging.getLogger("cme.engine")


class DedupeGate:
    """Suppresses repeat alerts for the same signal. Re-fires only when the
    direction flips or price has moved materially (>= move_atr_frac * ATR).
    State persists to disk so a restart doesn't re-spam."""

    def __init__(self, state_file: str = ".alert_state.json", move_atr_frac: float = 0.5) -> None:
        self.state_file = state_file
        self.move_atr_frac = move_atr_frac
        self.last: dict[str, dict] = self._load()

    def _load(self) -> dict[str, dict]:
        try:
            with open(self.state_file) as fh:
                return json.load(fh)
        except (FileNotFoundError, json.JSONDecodeError):
            return {}

    def _save(self) -> None:
        try:
            with open(self.state_file, "w") as fh:
                json.dump(self.last, fh)
        except OSError as e:
            log.warning("could not persist dedupe state: %s", e)

    def should_fire(self, code: str, direction: str, price: float, atr: float) -> bool:
        prev = self.last.get(code)
        if prev is None:
            return True
        if prev["direction"] != direction:
            return True
        return abs(price - prev["price"]) >= self.move_atr_frac * atr

    def record(self, code: str, direction: str, price: float) -> None:
        self.last[code] = {"direction": direction, "price": price,
                           "ts": datetime.now(timezone.utc).isoformat()}
        self._save()


class Engine:
    """Runs the scan loop. One scan = analyze every symbol, alert on GO signals
    that survive the analyst veto and the dedupe gate."""

    def __init__(self, symbols: list[str], data: DataAgent, trend: TrendAgent,
                 vol: VolatilityAgent, event: EventAgent, sizing: RiskSizingAgent,
                 synth: SynthesisAgent, analyst: AnalystAgent,
                 notifier: NotificationAgent, dedupe: DedupeGate) -> None:
        self.symbols = symbols
        self.data, self.trend, self.vol = data, trend, vol
        self.event, self.sizing, self.synth = event, sizing, synth
        self.analyst, self.notifier, self.dedupe = analyst, notifier, dedupe

    def scan_once(self) -> None:
        log.info("--- scan @ %s ---", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
        for code in self.symbols:
            try:
                self._scan_instrument(code)
            except Exception:
                log.exception("error scanning %s — continuing", code)

    def _scan_instrument(self, code: str) -> None:
        inst = INSTRUMENTS.get(code)
        if inst is None:
            log.warning("unknown symbol %s — skipping", code)
            return

        df = self.data.bars(inst)
        if df is None:
            log.warning("%s: no usable data this scan — skipping", code)
            return

        trend = self.trend.analyze(df)
        vol = self.vol.analyze(df)
        event = self.event.assess(inst.category)
        entry = float(df["Close"].iloc[-1])
        sizing = self.sizing.size(inst, entry, vol, trend.direction)
        synth = self.synth.synthesize(trend, vol, event)
        verdict = self.analyst.review(inst, trend, vol, event, synth, sizing)

        log.info("%-4s %-6s conv=%5.1f  %-6s  px=%.2f  %s%s",
                 code, synth.direction, synth.conviction, synth.decision, entry,
                 "VETO " if verdict.veto else "", "; ".join(synth.reasons))

        if synth.decision != "GO" or verdict.veto:
            return
        if not self.dedupe.should_fire(code, synth.direction, entry, vol.atr):
            log.info("%s: GO suppressed by dedupe (already alerted, no material change)", code)
            return

        flags = sizing.note
        if not sizing.verified:
            flags = (flags + " | " if flags else "") + "POSITION NOT SIZED"
        alert = Alert(
            code=code, direction=synth.direction, conviction=synth.conviction,
            entry=sizing.entry, stop=sizing.stop_price, target=sizing.take_profit,
            contracts=sizing.contracts, est_risk=sizing.est_risk,
            rationale=verdict.rationale, flags=flags,
        )
        self.notifier.send(alert)
        self.dedupe.record(code, synth.direction, entry)

    def run(self, interval: int, once: bool = False) -> None:
        log.info("watching %s every %ss (notify-only; never trades the sim)",
                 ", ".join(self.symbols), interval)
        while True:
            self.scan_once()
            if once:
                break
            try:
                time.sleep(interval)
            except KeyboardInterrupt:
                log.info("stopped by user")
                break
