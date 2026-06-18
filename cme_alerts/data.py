"""Swappable market-data layer.

DataSource is the one interface every consumer talks to. YFinanceSource is the
default free implementation. Swap in another source (broker API, CSV replay,
etc.) without touching the agents. Data may be delayed — treat everything here
as decision-support, not ground truth.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod

import pandas as pd

log = logging.getLogger("cme.data")


class DataSource(ABC):
    """Returns a tidy OHLCV DataFrame (columns: Open/High/Low/Close/Volume)."""

    @abstractmethod
    def fetch(self, ticker: str, *, interval: str, lookback: str) -> pd.DataFrame | None:
        ...


class YFinanceSource(DataSource):
    def __init__(self) -> None:
        import yfinance  # imported lazily so the dep is only needed if used
        self._yf = yfinance

    def fetch(self, ticker: str, *, interval: str = "5m", lookback: str = "5d") -> pd.DataFrame | None:
        try:
            df = self._yf.download(
                ticker, period=lookback, interval=interval,
                progress=False, auto_adjust=False,
            )
        except Exception as e:  # network blip, rate limit, bad symbol, ...
            log.warning("fetch failed for %s: %s", ticker, e)
            return None

        if df is None or df.empty:
            log.warning("no data returned for %s", ticker)
            return None

        # yfinance may return MultiIndex columns even for a single ticker.
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = df.columns.get_level_values(0)
        df = df.rename(columns=str.title)
        return df.dropna()
