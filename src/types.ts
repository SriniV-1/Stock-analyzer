export interface StockMetrics {
  ticker: string;
  name: string;
  price: number;
  change: number;
  marketCap: string;
  sector: string;
  industry: string;
  
  // Valuation
  peRatio: number | null;
  pegRatio: number | null;
  priceToFcf: number | null;
  evToEbitda: number | null;
  priceToSales: number | null;
  
  // Growth
  revenueGrowth: number | null;
  epsGrowth: number | null;
  fcfGrowth: number | null;
  
  // Profitability
  roe: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  ebitdaMargin: number | null;
  
  // Risk & Analyst
  debtToEquity: number | null;
  currentRatio: number | null;
  interestCoverageRatio: number | null;
  beta: number | null;
  dividendYield: number | null;
  buybackYield: number | null;
  fcfYield: number | null;
  sloanRatio: number | null;
  analystTarget: number | null;
  upsidePotential: number | null;
  esgScore: number | null;

  // Momentum
  relativeStrength: number | null;
  priceVs50MA: number | null;
  
  // Forecasts
  prediction1Month: number | null;
  prediction1Year: number | null;
  
  // Forensic raw data
  netIncome: number | null;
  freeCashFlow: number | null;
  totalAssets: number | null;
}

export interface MetricScore {
  name: string;
  displayName: string;
  rawValue: number | null;
  percentile: number | null;
  score: number | null;
  weight: number;
}

export interface CategoryScore {
  category: string;
  displayName: string;
  score: number;
  weight: number;
  metrics: MetricScore[];
}

export interface ScoringResult {
  ticker: string;
  name: string;
  sector: string;
  industry: string;
  marketCap: string;
  price: number;
  analystTarget: number | null;
  finalScore: number;
  categories: Record<string, CategoryScore>;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  warnings: string[];
  timestamp: string;
}

export interface NewsArticle {
  uuid: string;
  title: string;
  publisher: string;
  link: string;
  providerPublishTime: number;
  type: string;
  thumbnail?: {
    resolutions: {
      url: string;
      width: number;
      height: number;
      tag: string;
    }[];
  };
}
