import { StockMetrics, ScoringResult, CategoryScore, MetricScore } from '../types';

// Configuration based on the provided base code
const CATEGORY_WEIGHTS: Record<string, Record<string, number>> = {
  Technology: { valuation: 0.15, growth: 0.35, profitability: 0.15, risk: 0.05, momentum: 0.20, esg: 0.10 },
  Financials: { valuation: 0.20, growth: 0.10, profitability: 0.25, risk: 0.15, momentum: 0.20, esg: 0.10 },
  Healthcare: { valuation: 0.20, growth: 0.30, profitability: 0.15, risk: 0.05, momentum: 0.20, esg: 0.10 },
  Energy: { valuation: 0.30, growth: 0.10, profitability: 0.20, risk: 0.10, momentum: 0.20, esg: 0.10 },
  Utilities: { valuation: 0.20, growth: 0.05, profitability: 0.15, risk: 0.30, momentum: 0.20, esg: 0.10 },
  'Consumer Cyclical': { valuation: 0.20, growth: 0.25, profitability: 0.20, risk: 0.05, momentum: 0.20, esg: 0.10 },
  'Consumer Defensive': { valuation: 0.15, growth: 0.10, profitability: 0.30, risk: 0.15, momentum: 0.20, esg: 0.10 },
  Industrials: { valuation: 0.20, growth: 0.15, profitability: 0.25, risk: 0.10, momentum: 0.20, esg: 0.10 },
  Default: { valuation: 0.20, growth: 0.20, profitability: 0.20, risk: 0.10, momentum: 0.20, esg: 0.10 }
};

const METRIC_CONFIG: Record<string, Record<string, { weight: number, lowerIsBetter: boolean, displayName: string }>> = {
  valuation: {
    peRatio: { weight: 0.25, lowerIsBetter: true, displayName: 'P/E Ratio' },
    pegRatio: { weight: 0.15, lowerIsBetter: true, displayName: 'PEG Ratio' },
    priceToFcf: { weight: 0.15, lowerIsBetter: true, displayName: 'Price/FCF' },
    evToEbitda: { weight: 0.15, lowerIsBetter: true, displayName: 'EV/EBITDA' },
    priceToSales: { weight: 0.10, lowerIsBetter: true, displayName: 'P/S Ratio' },
    buybackYield: { weight: 0.10, lowerIsBetter: false, displayName: 'Buyback Yield' },
    fcfYield: { weight: 0.10, lowerIsBetter: false, displayName: 'FCF Yield' }
  },
  growth: {
    revenueGrowth: { weight: 0.40, lowerIsBetter: false, displayName: 'Revenue Growth' },
    epsGrowth: { weight: 0.40, lowerIsBetter: false, displayName: 'EPS Growth' },
    fcfGrowth: { weight: 0.20, lowerIsBetter: false, displayName: 'FCF Growth' }
  },
  profitability: {
    roe: { weight: 0.30, lowerIsBetter: false, displayName: 'ROE' },
    operatingMargin: { weight: 0.20, lowerIsBetter: false, displayName: 'Op. Margin' },
    netMargin: { weight: 0.20, lowerIsBetter: false, displayName: 'Net Margin' },
    ebitdaMargin: { weight: 0.15, lowerIsBetter: false, displayName: 'EBITDA Margin' },
    sloanRatio: { weight: 0.15, lowerIsBetter: true, displayName: 'Sloan Ratio' }
  },
  risk: {
    debtToEquity: { weight: 0.35, lowerIsBetter: true, displayName: 'Debt/Equity' },
    currentRatio: { weight: 0.15, lowerIsBetter: false, displayName: 'Current Ratio' },
    beta: { weight: 0.15, lowerIsBetter: true, displayName: 'Beta' },
    upsidePotential: { weight: 0.35, lowerIsBetter: false, displayName: 'Analyst Upside' }
  },
  momentum: {
    relativeStrength: { weight: 0.60, lowerIsBetter: false, displayName: '12M Return' },
    priceVs50MA: { weight: 0.40, lowerIsBetter: false, displayName: 'Price vs 50MA' }
  },
  esg: {
    esgScore: { weight: 1.0, lowerIsBetter: true, displayName: 'ESG Risk Score' }
  },
  forecast: {
    prediction1Month: { weight: 0.50, lowerIsBetter: false, displayName: '1M Forecast' },
    prediction1Year: { weight: 0.50, lowerIsBetter: false, displayName: '1Y Forecast' }
  }
};

/**
 * Utility to calculate Z-Score for a value relative to a group
 */
function calculateZScore(value: number, group: number[]): number {
  if (group.length < 2) return 0;
  const mean = group.reduce((a, b) => a + b, 0) / group.length;
  const variance = group.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / group.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return 0;
  return (value - mean) / stdDev;
}

/**
 * Sigmoid function to map Z-Score to 0-100 scale
 */
function sigmoidScore(zScore: number): number {
  return (1 / (1 + Math.exp(-zScore))) * 100;
}

export function scoreStock(target: StockMetrics, peers: StockMetrics[], isRiskOff: boolean = false): ScoringResult {
  const categoryResults: Record<string, CategoryScore> = {};
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const warnings: string[] = [];
  const triggeredGates: string[] = [];

  // 0. Dynamic Macro Weighting
  let sectorWeights = { ...(CATEGORY_WEIGHTS[target.sector] || CATEGORY_WEIGHTS.Default) };
  if (isRiskOff) {
    const shiftAmount = 0.10;
    // Reduce Growth and Momentum
    const growthWeight = sectorWeights.growth || 0;
    const momentumWeight = sectorWeights.momentum || 0;
    
    const actualGrowthShift = Math.min(growthWeight, shiftAmount / 2);
    const actualMomentumShift = Math.min(momentumWeight, shiftAmount / 2);
    
    sectorWeights.growth = (sectorWeights.growth || 0) - actualGrowthShift;
    sectorWeights.momentum = (sectorWeights.momentum || 0) - actualMomentumShift;
    
    // Increase Risk and Profitability
    sectorWeights.risk = (sectorWeights.risk || 0) + (actualGrowthShift / 2) + (actualMomentumShift / 2);
    sectorWeights.profitability = (sectorWeights.profitability || 0) + (actualGrowthShift / 2) + (actualMomentumShift / 2);
    
    triggeredGates.push("Risk-Off Macro Mode Active (Defensive Weighting)");
  }

  // 1. Calculate Metric Scores using Z-Score Normalization
  for (const [catName, metrics] of Object.entries(METRIC_CONFIG)) {
    const metricScores: MetricScore[] = [];
    let catScore = 0;
    let totalWeightUsed = 0;

    for (const [metricKey, config] of Object.entries(metrics)) {
      let val = (target as any)[metricKey];
      if (val === null || val === undefined) continue;

      // Robust Data Handling: Cap extreme values to avoid skewing
      if (metricKey === 'upsidePotential') {
        val = Math.max(-50, Math.min(200, val));
      }

      const peerValues = peers
        .map(p => (p as any)[metricKey])
        .filter(v => v !== null && v !== undefined)
        .map(v => metricKey === 'upsidePotential' ? Math.max(-50, Math.min(200, v)) : v);
      
      const zScore = calculateZScore(val, peerValues);
      let score = sigmoidScore(zScore);
      
      // Flip score if lower is better
      if (config.lowerIsBetter) {
        score = 100 - score;
      }

      metricScores.push({
        name: metricKey,
        displayName: config.displayName,
        rawValue: val,
        percentile: null, // Percentile replaced by Z-score logic
        score,
        weight: config.weight
      });

      catScore += score * config.weight;
      totalWeightUsed += config.weight;

      if (score > 75) strengths.push(`${config.displayName} is a key strength (${typeof val === 'number' ? (metricKey.includes('Ratio') || metricKey === 'beta' || metricKey === 'priceVs50MA' ? val.toFixed(2) : val.toFixed(1)) : val})`);
      if (score < 40) weaknesses.push(`${config.displayName} is a relative weakness (${typeof val === 'number' ? (metricKey.includes('Ratio') || metricKey === 'beta' || metricKey === 'priceVs50MA' ? val.toFixed(2) : val.toFixed(1)) : val})`);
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

  // 2. Institutional Logic Gates (Conditional Overrides)
  
  // Forensic Accounting: Sloan Ratio
  if (target.sloanRatio && target.sloanRatio > 0.10) {
    categoryResults.profitability.score *= 0.85;
    const msg = "High Sloan Ratio (Earnings Quality Penalty)";
    triggeredGates.push(msg);
    weaknesses.push(msg);
  }

  // Quality Multiplier: Rule of 40
  const revenueGrowth = target.revenueGrowth || 0;
  const netMargin = target.netMargin || 0;
  if (revenueGrowth + netMargin > 40) {
    categoryResults.profitability.score = Math.min(100, categoryResults.profitability.score * 1.15);
    const msg = "Rule of 40 Triggered (Quality Boost)";
    triggeredGates.push(msg);
    strengths.push(msg);
  }

  // Value Trap Penalty
  if (categoryResults.valuation.score > 80 && categoryResults.momentum.score < 20) {
    categoryResults.valuation.score *= 0.7;
    const msg = "Value Trap Detected (Valuation Penalty)";
    triggeredGates.push(msg);
    weaknesses.push(msg);
  }

  // 3. Final Score Calculation
  let finalScore = 0;
  for (const cat of Object.values(categoryResults)) {
    finalScore += cat.score * cat.weight;
  }

  // Shareholder Yield Boost
  const divYield = target.dividendYield || 0;
  const buybackYield = target.buybackYield || 0;
  if (divYield + buybackYield > 0.05) {
    finalScore = Math.min(100, finalScore * 1.1);
    const msg = "High Shareholder Yield (Capital Return Boost)";
    triggeredGates.push(msg);
    strengths.push(msg);
  }

  // Zombie Cap: Liquidity/Solvency Circuit Breaker
  const interestCoverage = target.interestCoverageRatio || 100; // Default to safe if missing
  const currentRatio = target.currentRatio || 2.0; // Default to safe if missing
  if (interestCoverage < 1.5 || currentRatio < 0.8) {
    if (finalScore > 40) {
      finalScore = 40;
      const msg = "Zombie Cap Applied (Solvency Risk)";
      triggeredGates.push(msg);
      weaknesses.push(msg);
    }
  }

  // 4. Summary Generation
  const rating = finalScore >= 85 ? "Strong Buy" : finalScore >= 70 ? "Buy" : finalScore >= 55 ? "Hold" : finalScore >= 40 ? "Sell" : "Strong Sell";
  let summary = `${target.ticker} (${target.sector}) is rated as a ${rating.toUpperCase()} with a composite score of ${finalScore.toFixed(1)}/100. ${strengths[0] || 'Balanced fundamental profile'}.`;
  
  // Forensic/Cash Machine Mentions
  if (target.fcfYield && target.fcfYield > 0.08) {
    summary += " This asset is a verified 'Cash Machine' with exceptional FCF yield.";
  }
  if (target.sloanRatio && target.sloanRatio > 0.10) {
    summary += " WARNING: Elevated Sloan Ratio suggests significant 'Accounting Risk'.";
  }
  if (target.esgScore !== null && target.esgScore < 15) {
    summary += " The asset demonstrates industry-leading ESG performance (Low Risk).";
  } else if (target.esgScore !== null && target.esgScore > 35) {
    summary += " WARNING: Elevated ESG Risk profile detected.";
  }

  if (triggeredGates.length > 0) {
    summary += ` Institutional Gates: ${triggeredGates.join(', ')}.`;
  }

  // Deduplicate strengths/weaknesses at the very end
  const uniqueStrengths = Array.from(new Set(strengths));
  const uniqueWeaknesses = Array.from(new Set(weaknesses));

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
    strengths: uniqueStrengths.slice(0, 4),
    weaknesses: uniqueWeaknesses.slice(0, 4),
    warnings: [...warnings, ...triggeredGates],
    timestamp: new Date().toISOString()
  };
}
