"""Notification delivery. The NotificationAgent fans an Alert out to every
configured channel: ntfy (phone push, primary), an optional Discord/Slack
webhook, desktop notifications, and always the console log."""

from __future__ import annotations

import logging
from dataclasses import dataclass

log = logging.getLogger("cme.notify")


@dataclass
class Alert:
    code: str
    direction: str
    conviction: float
    entry: float
    stop: float
    target: float
    contracts: int
    est_risk: float
    rationale: str
    flags: str = ""

    @property
    def title(self) -> str:
        # Kept ASCII: ntfy sends the title as an HTTP header (latin-1 only).
        return f"{self.direction} {self.code} | conviction {self.conviction:.0f}"

    @property
    def body(self) -> str:
        lines = [
            self.rationale,
            "",
            f"Entry ~{self.entry}  Stop {self.stop}  Target {self.target}",
            f"Size: {self.contracts} contract(s)  (~${self.est_risk:,.0f} risk)",
        ]
        if self.flags:
            lines.append(f"⚠ {self.flags}")
        lines.append("")
        lines.append("Decision-support only — review & place manually.")
        return "\n".join(lines)


class NotificationAgent:
    """Delivers alerts across all configured channels, each guarded so one
    failing channel never blocks the others."""

    def __init__(self, ntfy_topic: str | None = None, webhook: str | None = None,
                 desktop: bool = True) -> None:
        self.ntfy_topic = ntfy_topic
        self.webhook = webhook
        self.desktop = desktop

    def send(self, alert: Alert) -> None:
        self._console(alert)
        if self.ntfy_topic:
            self._ntfy(alert)
        if self.webhook:
            self._webhook(alert)
        if self.desktop:
            self._desktop(alert)

    # --- channels ---------------------------------------------------------
    def _console(self, alert: Alert) -> None:
        log.info("ALERT  %s\n%s", alert.title, alert.body)

    def _ntfy(self, alert: Alert) -> None:
        try:
            import requests
            tag = "chart_with_upwards_trend" if alert.direction == "LONG" else "chart_with_downwards_trend"
            # ntfy headers are latin-1 only; the body (UTF-8) carries any rich text.
            safe_title = alert.title.encode("ascii", "replace").decode("ascii")
            requests.post(
                f"https://ntfy.sh/{self.ntfy_topic}",
                data=alert.body.encode("utf-8"),
                headers={"Title": safe_title, "Priority": "high", "Tags": tag},
                timeout=10,
            )
        except Exception as e:
            log.warning("ntfy delivery failed: %s", e)

    def _webhook(self, alert: Alert) -> None:
        # "content" satisfies Discord, "text" satisfies Slack; each ignores the other.
        try:
            import requests
            payload = {"content": f"**{alert.title}**\n{alert.body}",
                       "text": f"*{alert.title}*\n{alert.body}"}
            requests.post(self.webhook, json=payload, timeout=10)
        except Exception as e:
            log.warning("webhook delivery failed: %s", e)

    def _desktop(self, alert: Alert) -> None:
        try:
            from plyer import notification
            notification.notify(title=alert.title, message=alert.body, timeout=15)
            return
        except Exception:
            pass
        # Fallback to notify-send on Linux if available.
        try:
            import subprocess
            subprocess.run(["notify-send", alert.title, alert.body],
                           check=False, timeout=5)
        except Exception:
            pass  # desktop notifications are best-effort
