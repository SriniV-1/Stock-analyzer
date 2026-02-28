import { StockMetrics, ScoringResult, CategoryScore, MetricScore } from '../types';

// Configuration based on the provided base code
const CATEGORY_WEIGHTS: Record<string, Record<string, number>> = {
  Technology: { valuation: 0.15, growth: 0.45, profitability: 0.20, risk: 0.10, esg: 0.10 },
  Financials: { valuation: 0.20, growth: 0.10, profitability: 0.35, risk: 0.25, esg: 0.10 },
  Healthcare: { valuation: 0.20, growth: 0.35, profitability: 0.25, risk: 0.10, esg: 0.10 },
  Energy: { valuation: 0.35, growth: 0.10, profitability: 0.25, risk: 0.20, esg: 0.10 },
  Utilities: { valuation: 0.25, growth: 0.05, profitability: 0.20, risk: 0.40, esg: 0.10 },
  'Consumer Cyclical': { valuation: 0.25, growth: 0.30, profitability: 0.25, risk: 0.10, esg: 0.10 },
  'Consumer Defensive': { valuation: 0.20, growth: 0.15, profitability: 0.35, risk: 0.20, esg: 0.10 },
  Industrials: { valuation: 0.25, growth: 0.20, profitability: 0.30, risk: 0.15, esg: 0.10 },
  Default: { valuation: 0.25, growth: 0.25, profitability: 0.25, risk: 0.15, esg: 0.10 }
};

const METRIC_CONFIG: Record<string, Record<string, { weight: number, lowerIsBetter: boolean, displayName: string }>> = {
  valuation: {
    peRatio: { weight: 0.30, lowerIsBetter: true, displayName: 'P/E Ratio' },
    pegRatio: { weight: 0.20, lowerIsBetter: true, displayName: 'PEG Ratio' },
    priceToFcf: { weight: 0.20, lowerIsBetter: true, displayName: 'Price/FCF' },
    evToEbitda: { weight: 0.20, lowerIsBetter: true, displayName: 'EV/EBITDA' },
    priceToSales: { weight: 0.10, lowerIsBetter: true, displayName: 'P/S Ratio' }
  },
  growth: {
    revenueGrowth: { weight: 0.40, lowerIsBetter: false, displayName: 'Revenue Growth' },
    epsGrowth: { weight: 0.40, lowerIsBetter: false, displayName: 'EPS Growth' },
    fcfGrowth: { weight: 0.20, lowerIsBetter: false, displayName: 'FCF Growth' }
  },
  profitability: {
    roe: { weight: 0.35, lowerIsBetter: false, displayName: 'ROE' },
    operatingMargin: { weight: 0.25, lowerIsBetter: false, displayName: 'Op. Margin' },
    netMargin: { weight: 0.20, lowerIsBetter: false, displayName: 'Net Margin' },
    ebitdaMargin: { weight: 0.20, lowerIsBetter: false, displayName: 'EBITDA Margin' }
  },
  risk: {
    debtToEquity: { weight: 0.35, lowerIsBetter: true, displayName: 'Debt/Equity' },
    currentRatio: { weight: 0.15, lowerIsBetter: false, displayName: 'Current Ratio' },
    beta: { weight: 0.15, lowerIsBetter: true, displayName: 'Beta' },
    upsidePotential: { weight: 0.35, lowerIsBetter: false, displayName: 'Analyst Upside' }
  },
  esg: {
    esgScore: { weight: 1.0, lowerIsBetter: true, displayName: 'ESG Risk Score' }
  }
};

export function calculatePercentile(value: number, peers: number[]): number {
  if (peers.length === 0) return 50;
  const sorted = [...peers].sort((a, b) => a - b);
  const index = sorted.findIndex(v => v >= value);
  if (index === -1) return 100;
  return (index / sorted.length) * 100;
}

export function scoreStock(target: StockMetrics, peers: StockMetrics[]): ScoringResult {
  const categoryResults: Record<string, CategoryScore> = {};
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const warnings: string[] = [];

  const sectorWeights = CATEGORY_WEIGHTS[target.sector] || CATEGORY_WEIGHTS.Default;

  // 1. Calculate Metric Scores
  for (const [catName, metrics] of Object.entries(METRIC_CONFIG)) {
    const metricScores: MetricScore[] = [];
    let catScore = 0;
    let totalWeightUsed = 0;

    for (const [metricKey, config] of Object.entries(metrics)) {
      let val = (target as any)[metricKey];
      if (val === null || val === undefined) continue;

      // Robust Upside Potential: Cap extreme values to avoid skewing
      if (metricKey === 'upsidePotential') {
        val = Math.max(-50, Math.min(200, val));
      }

      const peerValues = peers
        .map(p => (p as any)[metricKey])
        .filter(v => v !== null && v !== undefined)
        .map(v => metricKey === 'upsidePotential' ? Math.max(-50, Math.min(200, v)) : v);
      
      let percentile = calculatePercentile(val, peerValues);
      let score = config.lowerIsBetter ? 100 - percentile : percentile;

      metricScores.push({
        name: metricKey,
        displayName: config.displayName,
        rawValue: val,
        percentile,
        score,
        weight: config.weight
      });

      catScore += score * config.weight;
      totalWeightUsed += config.weight;

      if (score > 88) strengths.push(`${config.displayName} is elite (${val}${metricKey.includes('Growth') || metricKey.includes('Margin') || metricKey === 'roe' ? '%' : ''})`);
      if (score < 20) weaknesses.push(`${config.displayName} is a major risk (${val})`);
    }

    if (totalWeightUsed > 0) {
      catScore = catScore / totalWeightUsed;
    } else {
      catScore = 50;
    }

    categoryResults[catName] = {
      category: catName,
      displayName: catName.toUpperCase(),
      score: catScore,
      weight: sectorWeights[catName] || 0,
      metrics: metricScores
    };
  }

  // 2. Advanced Contextual Adjustments
  // Growth-Valuation Reconciliation
  if (categoryResults.valuation.score < 35 && categoryResults.growth.score > 80) {
    const adj = Math.min((categoryResults.growth.score - 80) * 0.5, 20);
    categoryResults.valuation.score += adj;
    warnings.push(`Valuation premium justified by hyper-growth (+${adj.toFixed(1)}).`);
  }

  // Profitability-Risk Synergy
  if (categoryResults.profitability.score > 85 && categoryResults.risk.score > 70) {
    const boost = 5;
    categoryResults.profitability.score = Math.min(100, categoryResults.profitability.score + boost);
    warnings.push(`Quality premium applied for low-risk profitability.`);
  }

  // Financial Distress Warning
  if (target.debtToEquity && target.debtToEquity > 3.0 && target.currentRatio && target.currentRatio < 0.7) {
    const penalty = 25;
    categoryResults.risk.score = Math.max(0, categoryResults.risk.score - penalty);
    warnings.push(`Severe liquidity and leverage warning (-${penalty}).`);
  }

  // 3. Final Score Calculation
  let finalScore = 0;
  for (const cat of Object.values(categoryResults)) {
    finalScore += cat.score * cat.weight;
  }

  // 4. Summary Generation
  const rating = finalScore >= 85 ? "Strong Buy" : finalScore >= 70 ? "Buy" : finalScore >= 55 ? "Hold" : finalScore >= 40 ? "Sell" : "Strong Sell";
  const summary = `${target.ticker} (${target.sector}) is rated as a ${rating.toUpperCase()} with a composite score of ${finalScore.toFixed(1)}/100. ${strengths[0] || 'Balanced fundamental profile'}.`;

  return {
    ticker: target.ticker,
    name: target.name,
    sector: target.sector,
    industry: target.industry,
    marketCap: target.marketCap,
    price: target.price,
    analystTarget: target.analystTarget,
    finalScore,
    categories: categoryResults,
    summary,
    strengths: strengths.slice(0, 3),
    weaknesses: weaknesses.slice(0, 3),
    warnings,
    timestamp: new Date().toISOString()
  };
}
