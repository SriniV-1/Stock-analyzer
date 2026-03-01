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

export async function getMetricExplanation(ticker: string, cat: CategoryScore, metric?: MetricScore): Promise<string> {
  const prompt = `You are a professional quantitative analyst. Explain the following financial metric for ${ticker}.
  Category: ${cat.displayName} (Category Score: ${cat.score.toFixed(1)}/100)
  ${metric ? `Metric: ${metric.displayName} (Metric Score: ${metric.score?.toFixed(1)}/100, Raw Value: ${metric.rawValue})` : ""}
  
  Explain:
  1. What this metric/category means in simple but professional terms.
  2. Why this stock received this specific score (high, low, or average) relative to its peers.
  3. The institutional significance of this score for an investor.
  
  Keep it concise (2-3 short paragraphs). Use professional terminology.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.0-flash-exp",
      contents: [{ parts: [{ text: prompt }] }],
    });
    return response.text || "Unable to generate explanation at this time.";
  } catch (error) {
    console.error("Gemini error:", error);
    return "Failed to generate AI explanation. Please check your connection.";
  }
}
