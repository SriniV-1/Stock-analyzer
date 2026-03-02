import { StockMetrics, CategoryScore, MetricScore } from "../types";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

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

export async function searchStocks(query: string): Promise<{ ticker: string, name: string }[]> {
  try {
    const response = await fetchWithTimeout(`/api/search?q=${encodeURIComponent(query)}`);
    if (!response.ok) return [];
    return await response.json();
  } catch (error) {
    console.error('Search error:', error);
    return [];
  }
}

export async function getStockDetails(symbol: string): Promise<string> {
  return `Fundamental analysis for ${symbol} is based on real-time data from Yahoo Finance. This includes valuation metrics, growth trajectories, and profitability margins. The score is calculated using a proprietary neural-weighted algorithm that balances growth potential against valuation risks.`;
}

export async function fetchStockHistory(symbol: string, range: string = '1y'): Promise<{ date: string, value: number }[]> {
  if (!symbol || typeof symbol !== 'string') return [];
  try {
    const response = await fetchWithTimeout(`/api/stock/${symbol}/history?range=${range}`);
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

export async function getMetricExplanation(ticker: string, cat: CategoryScore, metric?: MetricScore, isRiskOff: boolean = false): Promise<string> {
  const prompt = `You are a professional quantitative analyst for a high-frequency trading firm. Provide a deep-dive intelligence report for ${ticker}.
  
  CONTEXT:
  - Category: ${cat.displayName} (Category Score: ${cat.score.toFixed(1)}/100, Sector Weight: ${(cat.weight * 100).toFixed(1)}%)
  - Macro Mode: ${isRiskOff ? "RISK-OFF (Defensive weighting active)" : "RISK-ON (Aggressive growth weighting active)"}
  ${metric ? `- Metric: ${metric.displayName} (Metric Score: ${metric.score?.toFixed(1)}/100, Raw Value: ${metric.rawValue})` : ""}
  
  SCORING METHODOLOGY:
  Scores are calculated using Z-Score Normalization against a peer group of similar assets, then mapped through a sigmoid function to a 0-100 scale. 
  - A score of 50 means the asset is exactly at the peer average.
  - A score > 80 means the asset is in the top decile (exceptional).
  - A score < 20 means the asset is in the bottom decile (critical risk).
  
  STRUCTURE YOUR RESPONSE:
  1. **Neural Logic (Why this score?)**: Explain the specific quantitative reason for this score. Mention if it's above/below peer average and how the raw value of ${metric?.rawValue || 'the category'} drives the ${metric?.score?.toFixed(1) || cat.score.toFixed(1)} result.
  2. **Market Impact**: How this specific performance affects the overall valuation or risk profile of ${ticker}.
  3. **Institutional Verdict**: A one-sentence high-conviction takeaway.
  
  Keep the response concise, data-driven, and professional. Use markdown formatting.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ parts: [{ text: prompt }] }],
    });
    return response.text || "Unable to generate explanation at this time.";
  } catch (error) {
    console.error("Gemini error:", error);
    return "Failed to generate AI explanation. Please check your connection.";
  }
}
