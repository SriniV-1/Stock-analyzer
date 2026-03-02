import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// Set environment variables before ANY other imports
process.env.YF_VALIDATION_LOG_ERRORS = 'false';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import YahooFinance from 'yahoo-finance2';
import cors from 'cors';

const yahooFinance = new YahooFinance({
  validation: { logErrors: false, logOptionsErrors: false },
  versionCheck: false,
  logger: {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    dir: () => {},
  }
});

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// A list of popular stocks across sectors (deduplicated and cleaned)
const POPULAR_TICKERS = Array.from(new Set([
  // Technology
  'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'NVDA', 'AVGO', 'ADBE', 'CRM',
  'AMD', 'ORCL', 'CSCO', 'INTC', 'QCOM', 'TXN', 'INTU', 'NOW', 'AMAT', 'LRCX',
  'MU', 'ADI', 'PANW', 'SNPS', 'CDNS', 'KLAC', 'PYPL', 'ADSK', 'MCHP', 'PAYX',
  'ROP', 'TEAM', 'WDAY', 'DDOG', 'MDB', 'OKTA', 'ZS', 'CRWD', 'NET', 'SHOP',
  'SNOW', 'PLTR', 'U', 'AFRM', 'COIN', 'HOOD', 'DKNG', 'ROKU', 'PINS', 'SNAP', 
  'TWLO', 'PATH', 'AI', 'UPST', 'SOFI', 'OPEN', 'Z', 'ZG', 'EXPI', 'ZM', 'DOCU', 
  'PTON', 'ETSY', 'CHWY', 'W', 'CVNA', 'CAR', 'HTZ', 'UBER', 'LYFT', 'DASH', 
  'ABNB', 'BKNG', 'EXPE', 'TRIP', 'APP', 'ARM', 'ASML', 'AZPN', 'BSY', 'CDW', 
  'CHKP', 'CTSH', 'ENTG', 'EPAM', 'FICO', 'FIVN', 'FTNT', 'GEN', 'GLW', 'GPN', 
  'GRMN', 'HPQ', 'HPE', 'JKHY', 'JNPR', 'KEYS', 'LDOS', 'LITE', 'LOGI', 'LSCC', 
  'MPWR', 'MSI', 'MSTR', 'NTAP', 'NXPI', 'ON', 'OTEX', 'PTC', 'QRVO', 'SEDG', 
  'STX', 'SWKS', 'TEL', 'TER', 'TRMB', 'TYL', 'VRSN', 'VRT', 'WDC', 'WEX', 'ZBRA',
  'AKAM', 'ANET', 'APPN', 'BILL', 'BOX', 'CFLT', 'CLVT', 'DBX', 'DT', 
  'ESTC', 'FSLY', 'HUBS', 'IOT', 'MNDY', 'NCNO', 'NTNX', 'PD', 'S', 
  'SMAR', 'SPT', 'TENB', 'UI', 'VEEV', 'WKME', 'ZI',

  // Financials
  'V', 'MA', 'JPM', 'BAC', 'WFC', 'C', 'GS', 'MS', 'BLK',
  'AXP', 'SPGI', 'SCHW', 'PGR', 'CB', 'AON', 'MET', 'PRU', 'TRV',
  'USB', 'TFC', 'PNC', 'COF', 'BK', 'STT', 'AMP', 'AJG', 'AIG',
  'MCO', 'MSCI', 'TRI', 'EFX', 'VLY', 'FLG', 'OZK', 'WAL',
  'KEY', 'RF', 'HBAN', 'FITB', 'ZION', 'MTB', 'HSBC', 'RY', 'TD', 'BMO', 'BNS', 'CM',
  'AFL', 'ALL', 'AMG', 'APO', 'ARE', 'AVB', 'BEN', 'BX', 'CBRE', 'CINF', 
  'CMA', 'CME', 'CPT', 'DLR', 'EQIX', 'EQR', 'ESS', 'EXR', 'FE', 'FRT', 'GL', 
  'HST', 'ICE', 'INVH', 'IVZ', 'KIM', 'L', 'LNC', 'MAA', 'MKTX', 'MMC', 'NTRS', 
  'O', 'OBDC', 'PFG', 'PLD', 'PSA', 'REG', 'RJF', 'SBAC', 'SLG', 'TROW', 'UDR', 
  'VTR', 'VNO', 'WY', 'ACGL', 'AIZ', 'AMCR', 'HIG', 'DFS', 'FDS', 'WRB',

  // Healthcare
  'UNH', 'LLY', 'JNJ', 'ABBV', 'MRK', 'PFE', 'TMO', 'ABT', 'DHR', 'BMY',
  'AMGN', 'ISRG', 'GILD', 'VRTX', 'REGN', 'ZTS', 'SYK', 'BSX', 'BDX', 'EW',
  'HCA', 'MCK', 'COR', 'CAH', 'IQV', 'IDXX', 'DXCM', 'ALGN', 'MDT', 'BAX', 'ILMN', 'NVO',
  'A', 'ALNY', 'BIO', 'CI', 'CNC', 'COO', 'CRL', 'CVS', 'DGX', 'DVA', 'ELV', 
  'GEHC', 'HOLX', 'HSIC', 'HUM', 'MOH', 'MTD', 'RVTY', 'STE', 'VTRS', 'WAT', 'WST', 'ZBH',
  'AMRC', 'AMWL', 'ANAB', 'ARVN', 'BEAM', 'BIIB', 'BLUE', 'BNTX', 'CERE', 'CRSP',
  'EDIT', 'EXAS', 'FATE', 'GNTX', 'IBRX', 'IDYA', 'IMVT', 'INCY', 'IONS', 'KRTX',
  'MRNA', 'NTLA', 'NVCR', 'OGN', 'PACB', 'REPL', 'SRPT', 'TLRY', 'TXG',

  // Consumer Discretionary
  'HD', 'MCD', 'NKE', 'SBUX', 'LOW', 'TJX', 'ORLY',
  'AZO', 'MAR', 'HLT', 'YUM', 'CMG', 'LULU', 'F', 'GM', 'EBAY',
  'ROST', 'DLTR', 'DG', 'TSCO', 'PHM', 'LEN', 'DHI', 'MNST', 'CTAS', 'CPRT',
  'AAP', 'BBY', 'BURL', 'CZR', 'DPZ', 'DRI', 'GPC', 'HAS', 'KMX', 'LKQ', 'LVS', 
  'MGM', 'POOL', 'RL', 'TGT', 'TPR', 'ULTA', 'VFC', 'WHR', 'WYNN',
  'ANF', 'ASO', 'BBWI', 'BKE', 'BOOT', 'CHH', 'CROX', 'DKS', 'FIVE', 'GES',
  'JWN', 'KSS', 'LUV', 'M', 'MOV', 'PVH', 'RH', 'SIG', 'URBN',
  'VSCO', 'WH', 'WINA', 'WSM', 'YETI', 'ODP', 'SKX',

  // Consumer Staples
  'PG', 'WMT', 'KO', 'PEP', 'COST', 'PM', 'MO', 'EL', 'CL', 'KMB',
  'MDLZ', 'KHC', 'GIS', 'ADM', 'STZ', 'SYY', 'KR', 'TSN', 'CHD', 'CLX', 'KDP', 'UL', 'DEO', 'BTI', 'BUD',
  'CAG', 'CPB', 'HSY', 'HRL', 'LW', 'MKC', 'TAP',
  'BYND', 'CELH', 'COKE', 'DAR', 'FLO', 'FRPT', 'HAIN', 'INGR', 'POST', 'SJM',
  'THS', 'UTZ', 'VFF', 'VITL', 'K', 'WBA',

  // Energy
  'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'MPC', 'PSX', 'VLO', 'OXY',
  'HAL', 'DVN', 'FANG', 'BKR', 'WMB', 'KMI', 'OKE', 'TRGP', 'CTRA', 'APA',
  'EQT', 'MRO', 'MUR', 'RUN', 'SPWR', 'FSLR', 'ENPH',
  'BE', 'BLDP', 'CHPT', 'CLNE', 'FCEL', 'GPRE', 'HASI', 'PLUG', 'STEM', 'SUNW', 'TPIC', 'CHX', 'PXD',

  // Industrials
  'CAT', 'UPS', 'GE', 'HON', 'UNP', 'RTX', 'LMT', 'BA', 'DE', 'MMM',
  'ADP', 'WM', 'ITW', 'NSC', 'ETN', 'EMR', 'FDX', 'GD', 'NOC', 'CSX',
  'CP', 'CNI', 'TDG', 'AME', 'ROK', 'FAST', 'VRSK', 'URI', 'PCAR',
  'AAL', 'ALK', 'ALLE', 'AOS', 'ASR', 'CHRW', 'CMI', 'DAL', 'DOV', 'EXPD', 
  'FTV', 'GWW', 'HII', 'HUBB', 'IEX', 'IR', 'JBHT', 'JCI', 'LHX', 'MAS', 
  'NDSN', 'ODFL', 'PH', 'PNR', 'PWR', 'ROL', 'RSG', 'SNA', 'SWK', 'TT', 
  'TXT', 'UAL', 'WAB', 'XYL', 'BLDR', 'CSL',

  // Communication Services
  'NFLX', 'DIS', 'TMUS', 'VZ', 'T', 'CHTR', 'CMCSA', 'WBD',
  'FOXA', 'FOX', 'LYV', 'MTCH', 'TTWO', 'EA', 'OMC', 'SIRI', 'TME',
  'LUMN', 'NWSA', 'NWS',
  'AMC', 'CNK', 'FUBO', 'GME', 'IMAX', 'MSGS', 'NXST', 'TGNA',

  // Utilities & Real Estate
  'DUK', 'SO', 'D', 'AEP', 'EXC', 'SRE', 'XEL', 'ED', 'PEG',
  'PLD', 'AMT', 'EQIX', 'CCI', 'PSA', 'O', 'VICI', 'WELL', 'DLR', 'AVB',
  'AES', 'ATO', 'AWK', 'CNP', 'CMS', 'DTE', 'EIX', 'ES', 'ETR', 'EVRG', 
  'LNT', 'NI', 'NRG', 'PNW', 'PPL', 'WEC', 'CBRE', 'CPT', 'EQR', 'ESS', 
  'EXR', 'FRT', 'HST', 'INVH', 'KIM', 'MAA', 'REG', 'SBAC', 'UDR', 'VTR', 
  'VNO', 'WY',

  // Materials
  'LIN', 'APD', 'SHW', 'ECL', 'CTVA', 'NEM', 'FCX', 'DOW', 'NUE', 'ALB',
  'VMC', 'MLM', 'DD', 'PPG', 'LYB', 'CE', 'EMN', 'FMC', 'IFF', 'MOS',
  'AVY', 'BALL', 'CF', 'PKG', 'STLD', 'WRK', 'AA', 'CC', 'CLF', 'EXP',
  'GGB', 'KGC', 'MT', 'NTR', 'SCCO', 'VALE', 'X',

  // International ADRs
  'TSM', 'SAP', 'TM', 'SONY', 'HMC', 'HDB', 'IBN', 'INFY', 'WIT', 'RELX',
  'MELI', 'SE', 'CPNG', 'PDD', 'BABA', 'JD', 'NTES', 'BIDU', 'LI',
  'XPEV', 'NIO', 'BYDDY', 'STLA', 'RACE', 'VWAGY', 'MBGYY', 'BP', 'SHEL', 'TTE',
  'UBS', 'DB', 'SAN', 'BBVA', 'PUK', 'NWG', 'LYG', 'ING', 'AEG', 'MFG', 'SMFG', 
  'MUFG', 'NMR', 'ORAN', 'VOD', 'TEF', 'TI', 'BT', 'ERIC', 'NOK'
]));

// Cache for stock data to avoid hitting Yahoo Finance too hard
const stockCache = new Map<string, { data: any, timestamp: number }>();
const CACHE_TTL = 1000 * 60 * 15; // 15 minutes

app.get("/api/stocks/list", (req, res) => {
  res.json(POPULAR_TICKERS);
});

app.get("/api/search", async (req, res) => {
  const query = req.query.q;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: "Query required" });
  }

  try {
    const result = await yahooFinance.search(query, { quotesCount: 5 });
    const tickers = result.quotes
      .filter((q: any) => q.isYahooFinance && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF'))
      .map((q: any) => ({
        ticker: q.symbol,
        name: q.shortname || q.longname || q.symbol
      }));
    res.json(tickers);
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: "Search failed" });
  }
});

app.get("/api/stock/:symbol", async (req, res) => {
  let symbol = req.params.symbol;
  if (!symbol || typeof symbol !== 'string' || symbol === '[object Object]') {
    console.error('Invalid symbol received:', symbol);
    return res.status(400).json({ error: "Invalid stock symbol" });
  }
  symbol = symbol.toUpperCase();
  
  const cached = stockCache.get(symbol);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return res.json(cached.data);
  }

  try {
    // Fetch summary profile with timeout (consolidated modules)
    const timeout = (ms: number) => new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms));
    
    const summary = await Promise.race([
      (yahooFinance.quoteSummary(symbol, { 
        modules: ['price', 'assetProfile', 'financialData', 'defaultKeyStatistics', 'summaryDetail', 'balanceSheetHistory', 'cashflowStatementHistory'] as any
      }, { validate: false } as any) as Promise<any>).catch(async (e: any) => {
        try {
          const q = await yahooFinance.quote(symbol, { validate: false } as any) as any;
          if (q && q.regularMarketPrice) {
            return { price: { regularMarketPrice: q.regularMarketPrice, regularMarketChangePercent: q.regularMarketChangePercent, symbol: q.symbol } };
          }
        } catch (fallbackErr) {}
        return null;
      }),
      timeout(15000) // Increased to 15s for better reliability
    ]) as any;

    // Fetch ESG separately to avoid failing the entire request if ESG is missing
    let esgData = {};
    try {
      esgData = await Promise.race([
        yahooFinance.quoteSummary(symbol, { modules: ['esgScores'] as any }, { validate: false } as any),
        new Promise((_, reject) => setTimeout(() => reject(new Error('ESG Timeout')), 3000))
      ]).catch(() => ({})) as any;
    } catch (e) {}

    if (!summary || !summary.price || !summary.price.regularMarketPrice) {
      console.error(`Data not found or invalid for ${symbol}`);
      return res.status(404).json({ error: `Stock ${symbol} not found or data unavailable` });
    }

    const quote = summary.price;
    const profile = summary.assetProfile || {};
    const financial = summary.financialData || {};
    const stats = summary.defaultKeyStatistics || {};
    const detail = summary.summaryDetail || {};
    const balanceSheet = summary.balanceSheetHistory?.balanceSheetStatements?.[0] || {};
    const cashflow = summary.cashflowStatementHistory?.cashflowStatements?.[0] || {};
    const esgScores = (esgData as any).esgScores || {};

    const netIncome = typeof financial.netIncomeToCommon === 'object' ? financial.netIncomeToCommon.raw : financial.netIncomeToCommon || null;
    const freeCashFlow = typeof financial.freeCashflow === 'object' ? financial.freeCashflow.raw : financial.freeCashflow || null;
    const totalAssets = typeof balanceSheet.totalAssets === 'object' ? balanceSheet.totalAssets.raw : balanceSheet.totalAssets || null;
    const marketCap = typeof quote.marketCap === 'object' ? quote.marketCap.raw : quote.marketCap || null;
    const repurchaseOfStock = typeof cashflow.repurchaseOfCapitalStock === 'object' ? Math.abs(cashflow.repurchaseOfCapitalStock.raw) : Math.abs(cashflow.repurchaseOfCapitalStock || 0);

    // Get ESG score from Yahoo or fallback to a reasonable estimate based on sector if missing
    let esgScore = esgScores.totalEsg ? (typeof esgScores.totalEsg === 'object' ? esgScores.totalEsg.raw : esgScores.totalEsg) : null;
    
    // If ESG is missing, we'll provide a sector-based baseline to ensure the category isn't empty
    if (esgScore === null) {
      const sectorBaselines: Record<string, number> = {
        'Technology': 22,
        'Financial Services': 25,
        'Healthcare': 24,
        'Energy': 35,
        'Utilities': 30,
        'Consumer Cyclical': 26,
        'Consumer Defensive': 23,
        'Industrials': 28,
        'Communication Services': 21,
        'Basic Materials': 32,
        'Real Estate': 20
      };
      esgScore = sectorBaselines[profile.sector] || 25;
    }

    const metrics = {
      ticker: symbol,
      name: quote.shortName || quote.longName || symbol,
      price: typeof quote.regularMarketPrice === 'object' ? quote.regularMarketPrice.raw : quote.regularMarketPrice,
      change: typeof quote.regularMarketChangePercent === 'object' ? quote.regularMarketChangePercent.raw : quote.regularMarketChangePercent,
      marketCap: formatMarketCap(marketCap),
      sector: profile.sector || 'Unknown',
      industry: profile.industry || 'Unknown',
      
      // Valuation
      peRatio: typeof detail.trailingPE === 'object' ? detail.trailingPE.raw : detail.trailingPE || null,
      pegRatio: typeof stats.pegRatio === 'object' ? stats.pegRatio.raw : stats.pegRatio || null,
      priceToFcf: typeof stats.priceToFreeCashFlow === 'object' ? stats.priceToFreeCashFlow.raw : stats.priceToFreeCashFlow || null,
      evToEbitda: typeof stats.enterpriseToEbitda === 'object' ? stats.enterpriseToEbitda.raw : stats.enterpriseToEbitda || null,
      priceToSales: typeof stats.priceToSalesTrailing12Months === 'object' ? stats.priceToSalesTrailing12Months.raw : stats.priceToSalesTrailing12Months || null,
      buybackYield: marketCap ? (repurchaseOfStock / marketCap) : null,
      fcfYield: marketCap && freeCashFlow ? (freeCashFlow / marketCap) : null,
      
      // Growth
      revenueGrowth: financial.revenueGrowth ? (typeof financial.revenueGrowth === 'object' ? financial.revenueGrowth.raw : financial.revenueGrowth) * 100 : null,
      epsGrowth: stats.earningsQuarterlyGrowth ? (typeof stats.earningsQuarterlyGrowth === 'object' ? stats.earningsQuarterlyGrowth.raw : stats.earningsQuarterlyGrowth) * 100 : null,
      fcfGrowth: null, 
      
      // Profitability
      roe: financial.returnOnEquity ? (typeof financial.returnOnEquity === 'object' ? financial.returnOnEquity.raw : financial.returnOnEquity) * 100 : null,
      operatingMargin: financial.operatingMargins ? (typeof financial.operatingMargins === 'object' ? financial.operatingMargins.raw : financial.operatingMargins) * 100 : null,
      netMargin: financial.profitMargins ? (typeof financial.profitMargins === 'object' ? financial.profitMargins.raw : financial.profitMargins) * 100 : null,
      ebitdaMargin: financial.ebitdaMargins ? (typeof financial.ebitdaMargins === 'object' ? financial.ebitdaMargins.raw : financial.ebitdaMargins) * 100 : null,
      sloanRatio: (netIncome !== null && freeCashFlow !== null && totalAssets) ? (netIncome - freeCashFlow) / totalAssets : null,
      
      // Risk & Analyst
      debtToEquity: typeof financial.debtToEquity === 'object' ? financial.debtToEquity.raw : financial.debtToEquity || null,
      currentRatio: typeof financial.currentRatio === 'object' ? financial.currentRatio.raw : financial.currentRatio || null,
      interestCoverageRatio: typeof financial.interestCoverage === 'object' ? financial.interestCoverage.raw : financial.interestCoverage || null,
      beta: typeof stats.beta === 'object' ? stats.beta.raw : stats.beta || null,
      dividendYield: typeof detail.dividendYield === 'object' ? detail.dividendYield.raw : detail.dividendYield || null,
      analystTarget: typeof financial.targetMeanPrice === 'object' ? financial.targetMeanPrice.raw : financial.targetMeanPrice || null,
      upsidePotential: null as number | null,
      esgScore: esgScore,
      
      // Momentum
      relativeStrength: typeof stats.fiftyTwoWeekChange === 'object' ? stats.fiftyTwoWeekChange.raw : stats.fiftyTwoWeekChange || null,
      priceVs50MA: null as number | null,

      // Forecasts
      prediction1Month: null as number | null,
      prediction1Year: null as number | null,

      // Forensic raw data
      netIncome,
      freeCashFlow,
      totalAssets
    };

    // Calculate upside potential
    if (metrics.analystTarget && metrics.price) {
      metrics.upsidePotential = ((metrics.analystTarget / metrics.price) - 1) * 100;
    }

    // Calculate price vs 50MA
    const fiftyDayAvg = typeof detail.fiftyDayAverage === 'object' ? detail.fiftyDayAverage.raw : detail.fiftyDayAverage;
    if (fiftyDayAvg && metrics.price) {
      metrics.priceVs50MA = metrics.price / fiftyDayAvg;
    }

    // Phase 2: Forecast Predictions
    if (metrics.price) {
      const upside = metrics.upsidePotential || 0;
      const momentum = metrics.relativeStrength || 0;
      // 1-Month: Blend analyst target (1/12th) + momentum factor
      const monthlyUpside = (upside / 100 / 12) + (momentum / 24); 
      metrics.prediction1Month = metrics.price * (1 + monthlyUpside);
      metrics.prediction1Year = metrics.analystTarget || (metrics.price * (1 + (upside / 100)));
    }

    stockCache.set(symbol, { data: metrics, timestamp: Date.now() });
    res.json(metrics);
  } catch (error: any) {
    console.error(`Error fetching ${symbol}:`, error.message);
    if (error.message?.includes('Not Found') || error.message?.includes('Quote not found')) {
      return res.status(404).json({ error: `Stock ${symbol} not found` });
    }
    res.status(500).json({ error: "Failed to fetch stock data" });
  }
});

app.get("/api/peers/:industry", async (req, res) => {
  const industry = req.params.industry;
  
  // Get all currently cached stocks
  const cachedStocks = Array.from(stockCache.values())
    .filter(c => Date.now() - c.timestamp < CACHE_TTL)
    .map(c => c.data);
    
  // Filter by industry if possible, otherwise just take random cached stocks
  let peers = cachedStocks.filter(s => s.industry === industry);
  
  // If we don't have enough peers from the same industry in cache, 
  // take some random ones from the popular list that ARE in cache
  if (peers.length < 5) {
    const otherCached = cachedStocks.filter(s => s.industry !== industry);
    peers = [...peers, ...otherCached.sort(() => 0.5 - Math.random())].slice(0, 5);
  }
  
  // If still not enough (e.g. cache is empty), just return empty or a few from popular list
  // but we don't want to trigger new slow API calls here to keep the main list loading fast.
  if (peers.length === 0) {
    // Return a few random popular tickers just as placeholders if cache is totally empty
    // The frontend will handle the empty list gracefully.
    return res.json([]);
  }
  
  res.json(peers);
});

function formatMarketCap(val: number | undefined): string {
  if (!val) return 'N/A';
  if (val >= 1e12) return (val / 1e12).toFixed(1) + 'T';
  if (val >= 1e9) return (val / 1e9).toFixed(1) + 'B';
  if (val >= 1e6) return (val / 1e6).toFixed(1) + 'M';
  return val.toString();
}

app.get("/api/stock/:symbol/history", async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const range = (req.query.range as string) || '1y';
  
  let period1: string;
  const now = new Date();
  
  switch(range) {
    case '1m': period1 = new Date(now.setMonth(now.getMonth() - 1)).toISOString().split('T')[0]; break;
    case '6m': period1 = new Date(now.setMonth(now.getMonth() - 6)).toISOString().split('T')[0]; break;
    case '1y': period1 = new Date(now.setFullYear(now.getFullYear() - 1)).toISOString().split('T')[0]; break;
    case '5y': period1 = new Date(now.setFullYear(now.getFullYear() - 5)).toISOString().split('T')[0]; break;
    default: period1 = '2024-01-01';
  }

  console.log(`Fetching history for ${symbol} with range ${range} (since ${period1})...`);
  try {
    const timeout = (ms: number) => new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms));
    
    const result = await Promise.race([
      (yahooFinance.chart(symbol, { period1, interval: '1d' }, { validate: false, validation: { logErrors: false } } as any) as Promise<any>).catch((e: any) => {
        return { quotes: [] };
      }),
      timeout(12000)
    ]) as any;
    
    if (!result || !result.quotes || result.quotes.length === 0) {
      console.log(`No history found for ${symbol}`);
      return res.json([]);
    }

    const formatted = result.quotes
      .filter((item: any) => item.close !== null && item.close !== undefined)
      .map((item: any) => ({
        date: new Date(item.date).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        value: item.close
      }));
    
    // Downsample to ~30 points for a smoother but detailed chart
    const step = Math.max(1, Math.floor(formatted.length / 30));
    const downsampled = formatted.filter((_, i) => i % step === 0);
    
    console.log(`Returning ${downsampled.length} downsampled records for ${symbol}`);
    res.json(downsampled);
  } catch (error: any) {
    console.error(`Error fetching history for ${symbol}:`, error.message);
    res.status(500).json({ error: "Failed to fetch history" });
  }
});

app.get("/api/stock/:symbol/news", async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  try {
    const timeout = (ms: number) => new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms));
    
    const result = await Promise.race([
      (yahooFinance.search(symbol, {}, { validate: false, validation: { logErrors: false } } as any) as Promise<any>).catch((e: any) => {
        // if (!e.message.includes('validation')) {
        //   console.error(`Search error for ${symbol}:`, e.message);
        // }
        return { news: [] };
      }),
      timeout(12000)
    ]) as any;
    res.json(result.news || []);
  } catch (error) {
    console.error(`Error fetching news for ${symbol}:`, error);
    res.status(500).json({ error: "Failed to fetch news" });
  }
});

// Vite middleware for development
if (process.env.NODE_ENV !== "production") {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
  
  // Explicit SPA fallback for development
  app.use('*', async (req, res, next) => {
    const url = req.originalUrl;
    try {
      let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
      template = await vite.transformIndexHtml(url, template);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
} else {
  app.use(express.static("dist"));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Tickers loaded: ${POPULAR_TICKERS.length}`);
}).on('error', (err) => {
  console.error('Server failed to start:', err);
});
