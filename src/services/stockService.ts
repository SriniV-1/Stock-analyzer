import { StockMetrics } from "../types";

async function fetchWithTimeout(resource: string, options: any = {}) {
  const { timeout = 15000, retries = 2 } = options;
  
  for (let i = 0; i <= retries; i++) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    
    try {
      const response = await fetch(resource, {
        ...options,
        signal: controller.signal  
      });
      clearTimeout(id);
      return response;
    } catch (error: any) {
      clearTimeout(id);
      if (i === retries) throw error;
      // Exponential backoff
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, i) * 1000));
    }
  }
  throw new Error('Fetch failed after retries');
}

export async function fetchStockMetrics(symbol: string): Promise<StockMetrics | null> {
  if (!symbol || typeof symbol !== 'string') {
    console.error('fetchStockMetrics called with invalid symbol:', symbol);
    return null;
  }
  try {
    const response = await fetchWithTimeout(`/api/stock/${symbol}`);
    if (!response.ok) return null;
    return await response.json();
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.error(`Timeout fetching metrics for ${symbol}`);
    } else {
      console.error(`Error fetching metrics for ${symbol}:`, error);
    }
    return null;
  }
}

export async function fetchPeers(industry: string): Promise<StockMetrics[]> {
  try {
    const response = await fetchWithTimeout(`/api/peers/${encodeURIComponent(industry)}`);
    if (!response.ok) return [];
    return await response.json();
  } catch (error) {
    console.error(`Error fetching peers for ${industry}:`, error);
    return [];
  }
}

export async function fetchTopScoredStocks(): Promise<string[]> {
  try {
    const response = await fetchWithTimeout('/api/stocks/list');
    if (!response.ok) {
      console.error('Failed to fetch stock list:', response.status);
      return [];
    }
    const data = await response.json();
    console.log(`Fetched ${data.length} stocks from list`);
    return data;
  } catch (error) {
    console.error('Error fetching stock list:', error);
    return [];
  }
}

export async function getStockDetails(symbol: string): Promise<string> {
  return `Fundamental analysis for ${symbol} is based on real-time data from Yahoo Finance. This includes valuation metrics, growth trajectories, and profitability margins. The score is calculated using a proprietary neural-weighted algorithm that balances growth potential against valuation risks.`;
}

export async function fetchStockHistory(symbol: string): Promise<{ date: string, value: number }[]> {
  if (!symbol || typeof symbol !== 'string') return [];
  try {
    const response = await fetchWithTimeout(`/api/stock/${symbol}/history`);
    if (!response.ok) return [];
    return await response.json();
  } catch (error) {
    console.error(`Error fetching history for ${symbol}:`, error);
    return [];
  }
}

export async function fetchStockNews(symbol: string): Promise<any[]> {
  if (!symbol || typeof symbol !== 'string') return [];
  try {
    const response = await fetchWithTimeout(`/api/stock/${symbol}/news`);
    if (!response.ok) return [];
    return await response.json();
  } catch (error) {
    console.error(`Error fetching news for ${symbol}:`, error);
    return [];
  }
}
