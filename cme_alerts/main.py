"""CLI entry point. Wires the agents together and runs the loop.

    python -m cme_alerts --test-alert
    python -m cme_alerts --symbols MCL,MGC,MES --interval 5m
    python -m cme_alerts --once
"""

from __future__ import annotations

import argparse
import logging
import os
import sys

from .agents import (AnalystAgent, DataAgent, EventAgent, RiskSizingAgent,
                     SynthesisAgent, TrendAgent, VolatilityAgent)
from .config import DEFAULT_SYMBOLS
from .data import YFinanceSource
from .notifications import Alert, NotificationAgent
from .pipeline import DedupeGate, Engine

EVENTS_PATH = os.path.join(os.path.dirname(__file__), "events.json")


def _parse_interval(value: str) -> int:
    """Accepts '300', '5m', '30s', '1h' -> seconds."""
    value = value.strip().lower()
    units = {"s": 1, "m": 60, "h": 3600}
    if value and value[-1] in units:
        return int(float(value[:-1]) * units[value[-1]])
    return int(value)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="cme_alerts",
        description="Notify-only multi-agent monitor for CME futures (never trades the sim).",
    )
    p.add_argument("--symbols", default=",".join(DEFAULT_SYMBOLS),
                   help="comma-separated contract codes (default: %(default)s)")
    p.add_argument("--interval", default="5m", help="poll interval, e.g. 300/5m/30s (default: 5m)")
    p.add_argument("--ntfy", default=os.getenv("NTFY_TOPIC"), help="ntfy topic for phone push")
    p.add_argument("--webhook", default=os.getenv("WEBHOOK_URL"), help="Discord/Slack webhook URL")
    p.add_argument("--no-desktop", action="store_true", help="disable desktop notifications")
    p.add_argument("--once", action="store_true", help="run a single scan and exit")
    p.add_argument("--test-alert", action="store_true",
                   help="fire one sample alert through all channels and exit")
    return p


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s",
                        datefmt="%H:%M:%S")
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except Exception:
        pass  # python-dotenv optional

    args = build_parser().parse_args(argv)
    log = logging.getLogger("cme")

    notifier = NotificationAgent(ntfy_topic=args.ntfy, webhook=args.webhook,
                                 desktop=not args.no_desktop)

    if args.test_alert:
        log.info("sending sample alert through all configured channels...")
        notifier.send(Alert(
            code="MCL", direction="LONG", conviction=78.0,
            entry=72.50, stop=71.90, target=73.70, contracts=12, est_risk=720,
            rationale="TEST ALERT — channels working. LONG MCL: uptrend, normal vol.",
            flags="This is a test. Ignore.",
        ))
        if not args.ntfy:
            log.warning("no ntfy topic set (use --ntfy or NTFY_TOPIC) — phone push was skipped")
        log.info("test alert sent.")
        return 0

    symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    source = YFinanceSource()
    engine = Engine(
        symbols=symbols,
        data=DataAgent(source),
        trend=TrendAgent(),
        vol=VolatilityAgent(),
        event=EventAgent(EVENTS_PATH),
        sizing=RiskSizingAgent(),
        synth=SynthesisAgent(),
        analyst=AnalystAgent(),
        notifier=notifier,
        dedupe=DedupeGate(),
    )
    engine.run(interval=_parse_interval(args.interval), once=args.once)
    return 0


if __name__ == "__main__":
    sys.exit(main())
