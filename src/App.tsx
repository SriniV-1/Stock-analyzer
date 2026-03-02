import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Search, 
  Filter, 
  BarChart3, 
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  PieChart,
  Activity,
  Shield,
  Zap,
  DollarSign,
  AlertTriangle,
  ChevronRight,
  Cpu,
  Globe,
  Database,
  TrendingUp,
  Newspaper,
  Target,
  X,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  Legend
} from 'recharts';
import { Virtuoso } from 'react-virtuoso';
import Markdown from 'react-markdown';
import { fetchStockMetrics, fetchPeers, fetchTopScoredStocks, getStockDetails, fetchStockHistory, fetchStockNews, getMetricExplanation, searchStocks } from './services/stockService';
import { scoreStock } from './services/scoringEngine';
import { StockMetrics, ScoringResult, NewsArticle, CategoryScore, MetricScore } from './types';
import { cn } from './utils';


const CATEGORY_EXPLANATIONS: Record<string, { description: string, metrics: { name: string, weight: number }[] }> = {
  valuation: {
    description: "Measures how expensive the stock is relative to its fundamentals. Lower ratios generally lead to higher scores.",
    metrics: [
      { name: "P/E Ratio", weight: 25 },
      { name: "PEG Ratio", weight: 15 },
      { name: "Price/FCF", weight: 15 },
      { name: "EV/EBITDA", weight: 15 },
      { name: "P/S Ratio", weight: 10 },
      { name: "Buyback Yield", weight: 10 },
      { name: "FCF Yield", weight: 10 }
    ]
  },
  growth: {
    description: "Analyzes the company's expansion across revenue, earnings, and cash flow over recent periods.",
    metrics: [
      { name: "Revenue Growth", weight: 40 },
      { name: "EPS Growth", weight: 40 },
      { name: "FCF Growth", weight: 20 }
    ]
  },
  profitability: {
    description: "Evaluates the company's efficiency in generating profit from its operations and equity.",
    metrics: [
      { name: "ROE", weight: 30 },
      { name: "Op. Margin", weight: 20 },
      { name: "Net Margin", weight: 20 },
      { name: "EBITDA Margin", weight: 15 },
      { name: "Sloan Ratio", weight: 15 }
    ]
  },
  risk: {
    description: "Assesses financial stability, debt levels, and market volatility (Beta).",
    metrics: [
      { name: "Debt/Equity", weight: 35 },
      { name: "Current Ratio", weight: 15 },
      { name: "Beta", weight: 15 },
      { name: "Analyst Upside", weight: 35 }
    ]
  },
  momentum: {
    description: "Tracks price performance relative to the market and its own historical averages.",
    metrics: [
      { name: "12M Return", weight: 60 },
      { name: "Price vs 50MA", weight: 40 }
    ]
  },
  esg: {
    description: "Environmental, Social, and Governance risk assessment. Lower risk scores lead to higher fundamental ratings.",
    metrics: [
      { name: "ESG Risk Score", weight: 100 }
    ]
  },
  forecast: {
    description: "AI-driven price projections based on analyst targets and momentum trends.",
    metrics: [
      { name: "1M Forecast", weight: 50 },
      { name: "1Y Forecast", weight: 50 }
    ]
  }
};

export default function App() {
  const [scoredStocks, setScoredStocks] = useState<ScoringResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedResult, setSelectedResult] = useState<ScoringResult | null>(null);
  const [detailedAnalysis, setDetailedAnalysis] = useState<string | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [peerMetrics, setPeerMetrics] = useState<StockMetrics[]>([]);
  const [historyData, setHistoryData] = useState<{ date: string, value: number }[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [isRiskOff, setIsRiskOff] = useState(false);
  const [allMetrics, setAllMetrics] = useState<Record<string, StockMetrics>>({});
  const metricsRef = useRef<Record<string, StockMetrics>>({});
  const [selectedSector, setSelectedSector] = useState<string>('ALL SECTORS');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [sectorSearch, setSectorSearch] = useState('');
  const [selectedMetric, setSelectedMetric] = useState<{ cat: CategoryScore, metric?: MetricScore } | null>(null);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [sortBy, setSortBy] = useState<'score' | 'forecast' | 'sector'>('score');
  const [infoCategory, setInfoCategory] = useState<string | null>(null);

  const processStock = useCallback(async (ticker: string) => {
    try {
      const metrics = await fetchStockMetrics(ticker);
      if (!metrics) return null;
      
      // Use existing metrics from the same industry as peers if available to reduce requests
      const existingPeers = Object.values(metricsRef.current).filter(m => m.industry === metrics.industry);
      let fullPeerGroup = [metrics, ...existingPeers];
      
      // Only fetch more peers if we don't have enough locally to calculate a stable Z-score
      if (fullPeerGroup.length < 5) {
        const peers = await fetchPeers(metrics.industry).catch(() => []);
        const peerMap = new Map();
        [metrics, ...existingPeers, ...peers].forEach(p => peerMap.set(p.ticker, p));
        fullPeerGroup = Array.from(peerMap.values());
      }
      
      // Update ref immediately for next calls
      fullPeerGroup.forEach(m => {
        metricsRef.current[m.ticker] = m;
      });

      // Update state for UI
      setAllMetrics(prev => {
        const next = { ...prev };
        fullPeerGroup.forEach(m => {
          next[m.ticker] = m;
        });
        return next;
      });

      return {
        result: scoreStock(metrics, fullPeerGroup, isRiskOff),
        peers: fullPeerGroup
      };
    } catch (error) {
      console.error(`Error processing ${ticker}:`, error);
      return null;
    }
  }, [isRiskOff]); // Removed allMetrics dependency

  const handleSelectResult = useCallback(async (result: ScoringResult) => {
    setSelectedResult(result);
    setAnalysisLoading(true);
    setDetailedAnalysis(null);
    setNews([]);
    try {
      const [metrics, analysis, history, newsData] = await Promise.all([
        fetchStockMetrics(result.ticker),
        getStockDetails(result.ticker),
        fetchStockHistory(result.ticker),
        fetchStockNews(result.ticker)
      ]);

      if (metrics) {
        const peers = await fetchPeers(metrics.industry);
        setPeerMetrics([metrics, ...peers]);
      }
      setDetailedAnalysis(analysis || "No detailed analysis available.");
      setHistoryData(history);
      setNews(newsData);
    } catch (error) {
      console.error(error);
    } finally {
      setAnalysisLoading(false);
    }
  }, []);

  const loadInitialStocks = useCallback(async () => {
    setLoading(true);
    try {
      const tickers = await fetchTopScoredStocks();
      // Removed the 40 asset limit to load all available tickers
      
      const results: ScoringResult[] = [];
      
      // Use smaller batches for the first few to show results faster
      const INITIAL_BATCH_SIZE = 4;
      const REGULAR_BATCH_SIZE = 8;
      
      for (let i = 0; i < tickers.length; ) {
        const currentBatchSize = i === 0 ? INITIAL_BATCH_SIZE : REGULAR_BATCH_SIZE;
        const batch = tickers.slice(i, i + currentBatchSize);
        
        const batchResults = await Promise.all(batch.map(async (ticker) => {
          try {
            const data = await processStock(ticker);
            return data ? data.result : null;
          } catch (e) {
            console.error(`Failed to process ${ticker}:`, e);
            return null;
          }
        }));
        
        const validBatchResults = batchResults.filter((r): r is ScoringResult => r !== null);
        results.push(...validBatchResults);
        
        // Update state incrementally for better UX
        setScoredStocks(sortStocks([...results], sortBy));
        
        i += currentBatchSize;

        // Minimal delay between batches to keep UI responsive
        if (i < tickers.length) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, [processStock, sortBy]); 

  useEffect(() => {
    loadInitialStocks();
  }, [loadInitialStocks]);

  useEffect(() => {
    if (scoredStocks.length > 0 && !selectedResult) {
      handleSelectResult(scoredStocks[0]);
    }
  }, [scoredStocks, selectedResult, handleSelectResult]);

  useEffect(() => {
    if (scoredStocks.length > 0) {
      const metricsArray = Object.values(allMetrics);
      const updated = scoredStocks.map(s => {
        const metrics = allMetrics[s.ticker];
        if (metrics) {
          // Use all available metrics as the peer group for more stable scoring
          return scoreStock(metrics, metricsArray, isRiskOff);
        }
        return s;
      });
      setScoredStocks(sortStocks(updated, sortBy));
      
      if (selectedResult) {
        const updatedSelected = updated.find(u => u.ticker === selectedResult.ticker);
        if (updatedSelected) setSelectedResult(updatedSelected);
      }
    }
  }, [isRiskOff, allMetrics]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery) return;
    setLoading(true);
    try {
      // First try to search for tickers if it's a company name
      const searchResults = await searchStocks(searchQuery);
      const tickerToProcess = searchResults.length > 0 ? searchResults[0].ticker : searchQuery.toUpperCase();
      
      const data = await processStock(tickerToProcess);
      if (data) {
        const result = data.result;
        setScoredStocks(prev => {
          const filtered = prev.filter(s => s.ticker !== result.ticker);
          const newList = [result, ...filtered];
          return sortStocks(newList, sortBy);
        });
        handleSelectResult(result);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const sortStocks = (stocks: ScoringResult[], method: 'score' | 'forecast' | 'sector') => {
    let filtered = stocks;
    if (selectedSector !== 'ALL SECTORS') {
      filtered = stocks.filter(s => s.sector === selectedSector);
    }

    return [...filtered].sort((a, b) => {
      if (method === 'forecast') {
        const aForecast = a.categories.forecast?.score || 0;
        const bForecast = b.categories.forecast?.score || 0;
        return bForecast - aForecast;
      }
      if (method === 'sector') {
        return a.sector.localeCompare(b.sector);
      }
      return b.finalScore - a.finalScore;
    });
  };

  const sectorCounts = scoredStocks.reduce((acc, stock) => {
    acc[stock.sector] = (acc[stock.sector] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const sectors = ['ALL SECTORS', ...Array.from(new Set(scoredStocks.map(s => s.sector)))].sort();
  const filteredSectors = sectors.filter(s => s.toLowerCase().includes(sectorSearch.toLowerCase()));

  useEffect(() => {
    setScoredStocks(prev => sortStocks(prev, sortBy));
  }, [sortBy, selectedSector]);

  const getComparisonData = (metric: keyof StockMetrics) => {
    return peerMetrics.map(p => ({
      name: p.ticker,
      value: p[metric] as number,
      isTarget: p.ticker === selectedResult?.ticker
    })).sort((a, b) => (b.value || 0) - (a.value || 0));
  };

  const StockRow = (index: number) => {
    const stock = scoredStocks[index];
    if (!stock) return null;

    return (
      <div 
        onClick={() => handleSelectResult(stock)}
        className={cn(
          "p-4 cursor-pointer transition-all relative group overflow-hidden border-b border-app-border h-[85px]",
          selectedResult?.ticker === stock.ticker ? "bg-app-accent/5 border-l-4 border-app-accent-mellow" : "hover:bg-white/5"
        )}
      >
        <div className="flex justify-between items-start mb-2">
          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-lg font-bold tracking-tight text-white truncate">{stock.ticker}</span>
            <span className="text-[10px] text-gray-400 uppercase tracking-wider truncate w-full font-medium">{stock.name} • {stock.sector}</span>
          </div>
          <div className="text-right ml-2 shrink-0">
            <div className="text-lg font-bold text-app-accent-mellow tracking-tighter">{stock.finalScore.toFixed(0)}</div>
            <div className="text-[8px] text-gray-500 uppercase tracking-widest font-bold">Score</div>
          </div>
        </div>
        
        <div className="flex gap-1">
          {Object.values(stock.categories).map(cat => (
            <div key={cat.category} className="flex-1 h-1 bg-app-gray-dark/50 rounded-full overflow-hidden">
              <div 
                className={cn(
                  "h-full transition-all duration-1000",
                  cat.score > 70 ? "bg-app-accent-mellow" : cat.score > 40 ? "bg-yellow-500/70" : "bg-app-danger-mellow"
                )}
                style={{ width: `${cat.score}%` }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-app-bg text-gray-100 font-sans selection:bg-app-accent-mellow selection:text-app-bg">
      {/* Subtle Background Pattern */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.015] bg-[radial-gradient(#ffffff_1px,transparent_1px)] bg-[size:32px_32px]"></div>

      {/* Header */}
      <header className="border-b border-app-border p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative z-50 bg-app-bg/80 backdrop-blur-xl sticky top-0">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-app-accent flex items-center justify-center rounded-xl shadow-[0_0_25px_rgba(16,185,129,0.2)]">
            <Cpu className="text-black w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tighter flex items-center gap-2 text-white">
              EQUITYLENS <span className="text-app-accent text-[9px] px-2.5 py-1 rounded-md bg-app-accent/10 border border-app-accent/20 font-bold">PRO TERMINAL</span>
            </h1>
            <p className="text-[9px] uppercase tracking-[0.3em] text-gray-500 font-bold mt-1">Neural Intelligence v3.5 • Real-time Analysis</p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-black/40 p-1.5 rounded-xl border border-white/[0.05] relative group/macro">
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 bg-app-card border border-app-border rounded-xl text-[10px] text-gray-400 leading-relaxed opacity-0 group-hover/macro:opacity-100 pointer-events-none transition-opacity z-[100] shadow-2xl">
              <p className="font-black text-app-accent uppercase tracking-widest mb-1">Macro Intelligence Mode</p>
              <span className="font-medium">
                <strong className="text-white">Risk-Off:</strong> Defensive shift. Reallocates 10% weight from Growth/Momentum to Solvency/Margins.
                <br/><br/>
                <strong className="text-white">Risk-On:</strong> Aggressive shift. Prioritizes expansion and price velocity.
              </span>
            </div>
            <button 
              onClick={() => setIsRiskOff(false)}
              className={cn(
                "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                !isRiskOff ? "bg-app-accent text-black shadow-[0_0_15px_rgba(16,185,129,0.2)]" : "text-gray-500 hover:text-gray-300"
              )}
            >
              Risk-On
            </button>
            <button 
              onClick={() => setIsRiskOff(true)}
              className={cn(
                "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                isRiskOff ? "bg-app-danger text-white shadow-[0_0_15px_rgba(239,68,68,0.2)]" : "text-gray-500 hover:text-gray-300"
              )}
            >
              Risk-Off
            </button>
          </div>

          <div className="relative">
            <button 
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={cn(
                "flex items-center gap-3 bg-black/40 px-4 py-3 rounded-xl border transition-all group",
                selectedSector !== 'ALL SECTORS' ? "border-app-accent/40 text-app-accent" : "border-white/[0.05] text-gray-400 hover:text-white"
              )}
            >
              <Filter className={cn("w-4 h-4 transition-colors", isFilterOpen || selectedSector !== 'ALL SECTORS' ? "text-app-accent" : "group-hover:text-gray-300")} />
              <span className="text-[10px] font-black uppercase tracking-widest truncate max-w-[120px]">
                {selectedSector}
              </span>
              {selectedSector !== 'ALL SECTORS' && (
                <span className="bg-app-accent/20 text-app-accent text-[8px] px-1.5 py-0.5 rounded-md font-black">
                  {sectorCounts[selectedSector] || 0}
                </span>
              )}
            </button>
            
            <AnimatePresence>
              {isFilterOpen && (
                <motion.div 
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  className="absolute top-full left-0 mt-2 w-72 bg-app-card border border-app-border rounded-2xl shadow-2xl z-[110] overflow-hidden flex flex-col"
                >
                  <div className="p-3 border-b border-app-border bg-black/20">
                    <div className="relative group">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-500 group-focus-within:text-app-accent transition-colors" />
                      <input 
                        type="text"
                        placeholder="Search sectors..."
                        value={sectorSearch}
                        onChange={(e) => setSectorSearch(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded-lg py-2 pl-9 pr-3 text-[10px] text-white outline-none focus:border-app-accent/30 transition-all font-bold"
                      />
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10 p-2 space-y-1">
                    {filteredSectors.length === 0 ? (
                      <div className="p-4 text-center text-[10px] text-gray-500 font-bold uppercase tracking-widest">
                        No sectors found
                      </div>
                    ) : (
                      filteredSectors.map(sector => (
                        <button
                          key={sector}
                          onClick={() => {
                            setSelectedSector(sector);
                            setIsFilterOpen(false);
                            setSectorSearch('');
                          }}
                          className={cn(
                            "w-full text-left px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all flex justify-between items-center group/item",
                            selectedSector === sector ? "bg-app-accent text-black" : "text-gray-400 hover:bg-white/5 hover:text-white"
                          )}
                        >
                          <span className="truncate pr-2">{sector}</span>
                          <span className={cn(
                            "text-[8px] px-1.5 py-0.5 rounded-md font-black transition-colors",
                            selectedSector === sector ? "bg-black/20 text-black" : "bg-white/5 text-gray-500 group-hover/item:bg-white/10 group-hover/item:text-gray-300"
                          )}>
                            {sector === 'ALL SECTORS' ? scoredStocks.length : (sectorCounts[sector] || 0)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>

                  {selectedSector !== 'ALL SECTORS' && (
                    <button 
                      onClick={() => {
                        setSelectedSector('ALL SECTORS');
                        setIsFilterOpen(false);
                        setSectorSearch('');
                      }}
                      className="p-3 text-[9px] font-black uppercase tracking-widest text-app-accent hover:bg-app-accent/5 transition-all border-t border-app-border"
                    >
                      Clear Filter
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <form onSubmit={handleSearch} className="flex w-full md:w-auto gap-3">
          <div className="relative flex-1 md:w-96 group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 group-focus-within:text-app-accent transition-colors" />
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="SEARCH ASSET (E.G. NVDA)"
              className="w-full input-3d py-3 pl-12 pr-4 rounded-xl text-[11px] uppercase tracking-widest outline-none font-bold"
            />
          </div>
          <button 
            disabled={loading}
            className="btn-3d text-white px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest hover:bg-app-accent hover:text-black hover:border-app-accent disabled:opacity-50 flex items-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            Analyze
          </button>
        </form>
      </div>
    </header>

      <main className="grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-80px)] relative z-10">
        {/* Left Panel: Scored List */}
        <div className="lg:col-span-3 border-r border-app-border bg-app-bg/30 backdrop-blur-md flex flex-col h-[calc(100vh-100px)]">
          <div className="p-6 border-b border-app-border flex flex-col gap-4 bg-transparent z-20 shrink-0">
            <div className="flex justify-between items-center">
              <span className="text-[10px] uppercase tracking-[0.2em] text-gray-400 flex items-center gap-2 font-black">
                <Database className="w-3.5 h-3.5" /> Market Assets
              </span>
              <span className="text-[10px] text-app-accent font-black tracking-widest">{scoredStocks.length} ASSETS</span>
            </div>
            
            <div className="flex gap-2 bg-white/[0.03] p-1.5 rounded-xl border border-white/[0.08] shadow-inner">
              <button 
                onClick={() => setSortBy('score')}
                className={cn(
                  "flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                  sortBy === 'score' ? "bg-app-accent text-black shadow-lg" : "text-gray-500 hover:text-gray-300"
                )}
              >
                <Database className="w-3 h-3" /> By Score
              </button>
              <button 
                onClick={() => setSortBy('forecast')}
                className={cn(
                  "flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                  sortBy === 'forecast' ? "bg-app-accent text-black shadow-lg" : "text-gray-500 hover:text-gray-300"
                )}
              >
                <Zap className="w-3 h-3" /> By Forecast
              </button>
              <button 
                onClick={() => setSortBy('sector')}
                className={cn(
                  "flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                  sortBy === 'sector' ? "bg-app-accent text-black shadow-lg" : "text-gray-500 hover:text-gray-300"
                )}
              >
                <Globe className="w-3 h-3" /> By Sector
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {loading && scoredStocks.length === 0 ? (
              <div className="p-12 flex flex-col items-center justify-center gap-4 text-app-gray-light">
                <Loader2 className="w-8 h-8 animate-spin text-app-accent-mellow" />
                <p className="text-[10px] uppercase tracking-widest">Compiling Market Data...</p>
              </div>
            ) : (
              <Virtuoso
                style={{ height: '100%' }}
                totalCount={scoredStocks.length}
                itemContent={(index) => StockRow(index)}
              />
            )}
          </div>
        </div>

        {/* Right Panel: Detailed Analysis */}
        <div className="lg:col-span-9 overflow-y-auto max-h-[calc(100vh-80px)] p-6 lg:p-10">
          <AnimatePresence mode="wait">
            {selectedResult ? (
              <motion.div 
                key={selectedResult.ticker}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="max-w-6xl mx-auto"
              >
                {/* Hero Section */}
                <div 
                  className="glass-3d p-10 rounded-3xl mb-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-10 relative overflow-hidden cursor-pointer group hover:border-app-accent/20 transition-all"
                  onClick={() => {
                    setSelectedMetric({ 
                      cat: { 
                        category: 'overall', 
                        displayName: 'Overall Neural Score', 
                        score: selectedResult.finalScore, 
                        weight: 1, 
                        metrics: [] 
                      } 
                    });
                    setExplanation(null);
                  }}
                >
                  <div className="absolute top-0 right-0 w-64 h-64 bg-app-accent/5 blur-[100px] -mr-32 -mt-32 rounded-full group-hover:bg-app-accent/10 transition-colors"></div>
                  <div className="flex items-center gap-8 relative z-10">
                    <div className="w-28 h-28 rounded-3xl bg-black/40 flex items-center justify-center shadow-inner border border-white/[0.03]">
                      <h2 className="text-5xl font-black tracking-tighter text-white">{selectedResult.ticker}</h2>
                    </div>
                    <div>
                      <div className="flex items-center gap-4 mb-2">
                        <h3 className="text-3xl font-black text-white tracking-tight">{selectedResult.name}</h3>
                        <span className="px-3 py-1 bg-app-accent/10 text-app-accent text-[10px] font-black rounded-lg border border-app-accent/20 tracking-widest">
                          RANK #{scoredStocks.findIndex(s => s.ticker === selectedResult.ticker) + 1}
                        </span>
                        {selectedResult.categories.esg?.metrics[0]?.rawValue && (
                          <span className={cn(
                            "px-3 py-1 text-[10px] font-black rounded-lg border tracking-widest",
                            selectedResult.categories.esg.metrics[0].rawValue < 20 ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" :
                            selectedResult.categories.esg.metrics[0].rawValue < 30 ? "bg-yellow-500/10 text-yellow-500 border-yellow-500/20" :
                            "bg-red-500/10 text-red-500 border-red-500/20"
                          )}>
                            ESG: {selectedResult.categories.esg.metrics[0].rawValue.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-gray-400 uppercase tracking-[0.2em] font-bold">{selectedResult.sector} • {selectedResult.industry}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-10 relative z-10">
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-[0.2em] text-gray-500 mb-2 font-black">Market Cap</p>
                      <p className="text-2xl font-black text-white tracking-tighter">{selectedResult.marketCap}</p>
                    </div>
                    <div className="h-16 w-px bg-white/[0.05]"></div>
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-[0.2em] text-gray-500 mb-2 font-black">Composite Score</p>
                      <div className="text-6xl font-black tracking-tighter text-app-accent">
                        {selectedResult.finalScore.toFixed(1)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Neural Price Forecast Section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                  <div className="glass-3d p-8 rounded-3xl relative overflow-hidden group border-app-accent/10 hover:border-app-accent/30 transition-all">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-app-accent/5 blur-[60px] -mr-16 -mt-16 rounded-full"></div>
                    <div className="flex items-center gap-4 mb-6">
                      <div className="p-3 bg-app-accent/10 rounded-2xl text-app-accent">
                        <Target className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-black">1-Month Neural Forecast</p>
                        <h4 className="text-2xl font-black text-white tracking-tighter">
                          ${selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Month')?.rawValue?.toFixed(2) || 'N/A'}
                        </h4>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-bold">
                      <span className="text-gray-500 uppercase tracking-widest">Expected Velocity:</span>
                      <span className={cn(
                        "px-2 py-0.5 rounded-md",
                        (selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Month')?.score || 0) > 50 ? "bg-app-accent/10 text-app-accent" : "bg-app-danger/10 text-app-danger-mellow"
                      )}>
                        {((selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Month')?.rawValue || 0) / selectedResult.price - 1 > 0 ? '+' : '')}
                        {(((selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Month')?.rawValue || 0) / selectedResult.price - 1) * 100).toFixed(2)}%
                      </span>
                    </div>
                  </div>

                  <div className="glass-3d p-8 rounded-3xl relative overflow-hidden group border-app-accent/10 hover:border-app-accent/30 transition-all">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-app-accent/5 blur-[60px] -mr-16 -mt-16 rounded-full"></div>
                    <div className="flex items-center gap-4 mb-6">
                      <div className="p-3 bg-app-accent/10 rounded-2xl text-app-accent">
                        <TrendingUp className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-black">1-Year Neural Target</p>
                        <h4 className="text-2xl font-black text-white tracking-tighter">
                          ${selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Year')?.rawValue?.toFixed(2) || 'N/A'}
                        </h4>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-bold">
                      <span className="text-gray-500 uppercase tracking-widest">Upside Potential:</span>
                      <span className={cn(
                        "px-2 py-0.5 rounded-md",
                        (selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Year')?.score || 0) > 50 ? "bg-app-accent/10 text-app-accent" : "bg-app-danger/10 text-app-danger-mellow"
                      )}>
                        {((selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Year')?.rawValue || 0) / selectedResult.price - 1 > 0 ? '+' : '')}
                        {(((selectedResult.categories.forecast?.metrics.find(m => m.name === 'prediction1Year')?.rawValue || 0) / selectedResult.price - 1) * 100).toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Categories Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
                  {Object.values(selectedResult.categories).map(cat => (
                    <div 
                      key={cat.category} 
                      onClick={() => {
                        setSelectedMetric({ cat });
                        setExplanation(null);
                      }}
                       className="glass-3d p-6 rounded-2xl relative group hover:border-app-accent/20 transition-all duration-500 cursor-pointer"
                    >
                      <AnimatePresence>
                        {infoCategory === cat.category && (
                          <motion.div 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 10 }}
                            className="absolute inset-0 z-50 bg-app-card/95 backdrop-blur-md p-6 rounded-2xl border border-app-accent/20 flex flex-col"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex justify-between items-center mb-4">
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-app-accent">Calculation Logic</h4>
                              <button onClick={() => setInfoCategory(null)}>
                                <X className="w-3 h-3 text-gray-500 hover:text-white" />
                              </button>
                            </div>
                            <p className="text-[11px] text-gray-300 leading-relaxed mb-6 font-medium">
                              {CATEGORY_EXPLANATIONS[cat.category]?.description}
                            </p>
                            <div className="space-y-3 flex-1 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-white/10">
                              <p className="text-[9px] uppercase tracking-widest text-gray-500 font-bold mb-2">Metric Weights</p>
                              {CATEGORY_EXPLANATIONS[cat.category]?.metrics.map(m => (
                                <div key={m.name} className="flex justify-between items-center text-[10px]">
                                  <span className="text-gray-400">{m.name}</span>
                                  <span className="text-app-accent font-black">{m.weight}%</span>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div className="absolute top-4 right-4 p-2 bg-white/[0.03] rounded-lg opacity-30 group-hover:opacity-100 transition-opacity">
                        {cat.category === 'valuation' && <DollarSign className="w-3.5 h-3.5" />}
                        {cat.category === 'growth' && <Zap className="w-3.5 h-3.5" />}
                        {cat.category === 'profitability' && <BarChart3 className="w-3.5 h-3.5" />}
                        {cat.category === 'risk' && <Shield className="w-3.5 h-3.5" />}
                        {cat.category === 'momentum' && <TrendingUp className="w-3.5 h-3.5" />}
                        {cat.category === 'esg' && <Globe className="w-3.5 h-3.5" />}
                        {cat.category === 'forecast' && <Target className="w-3.5 h-3.5" />}
                      </div>
                      
                      <div className="flex justify-between items-center mb-4">
                        <p className="text-[9px] uppercase tracking-[0.2em] text-gray-500 font-black">{cat.displayName}</p>
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setInfoCategory(infoCategory === cat.category ? null : cat.category);
                          }}
                          className="p-1 hover:bg-white/10 rounded-full transition-colors"
                        >
                          <Info className="w-3 h-3 text-gray-500 hover:text-app-accent" />
                        </button>
                      </div>

                      <div className="text-4xl font-black mb-6 text-white flex items-baseline gap-2 tracking-tighter">
                        {cat.score.toFixed(0)}
                        <span className="text-[10px] text-gray-600 font-bold">/100</span>
                      </div>
                      <div className="space-y-5">
                        {cat.metrics.map(m => (
                          <div 
                            key={m.name} 
                            className="group/metric cursor-help"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMetric({ cat, metric: m });
                              setExplanation(null);
                            }}
                          >
                            <div className="flex justify-between text-[9px] uppercase tracking-widest mb-2 font-bold">
                              <span className="text-gray-500 group-hover/metric:text-gray-300 transition-colors">{m.displayName}</span>
                              <span className={cn(
                                "tracking-tighter",
                                m.score! > 70 ? "text-app-accent" : m.score! < 30 ? "text-app-danger-mellow" : "text-white"
                              )}>
                                {m.rawValue !== null ? (
                                  m.name.includes('Growth') || m.name.includes('Margin') || m.name === 'roe' || m.name === 'upsidePotential' || m.name === 'relativeStrength' || m.name === 'buybackYield' || m.name === 'fcfYield' || m.name === 'sloanRatio'
                                    ? `${(m.rawValue * (m.name === 'relativeStrength' || m.name === 'buybackYield' || m.name === 'fcfYield' ? 100 : 1)).toFixed(1)}%` 
                                    : m.name.includes('prediction') || m.name === 'price'
                                      ? `$${m.rawValue.toFixed(2)}`
                                      : m.rawValue > 1000000 
                                        ? `${(m.rawValue / 1000000000).toFixed(1)}B` 
                                        : m.rawValue.toFixed(2)
                                ) : 'N/A'}
                              </span>
                            </div>
                            <div className="h-1 bg-black/40 w-full rounded-full overflow-hidden shadow-inner">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${m.score}%` }}
                                transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
                                className={cn(
                                  "h-full rounded-full", 
                                  m.score! > 70 ? "bg-app-accent shadow-[0_0_10px_rgba(16,185,129,0.3)]" : m.score! < 30 ? "bg-app-danger shadow-[0_0_10px_rgba(239,68,68,0.3)]" : "bg-gray-600"
                                )}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Price History Chart */}
                <div className="glass-3d p-8 rounded-2xl mb-10 min-w-0">
                  <h3 className="text-[11px] uppercase tracking-[0.2em] text-white mb-8 flex items-center gap-2 font-bold">
                    <TrendingUp className="w-4 h-4 text-app-accent" /> Price Performance Trajectory
                  </h3>
                  <div className="h-64 w-full min-h-[256px] relative">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={100}>
                      <AreaChart data={historyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ffffff10" />
                        <XAxis 
                          dataKey="date" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 9, fill: '#9ca3af' }}
                          minTickGap={20}
                        />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip 
                          contentStyle={{ backgroundColor: '#141416', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '11px', color: '#fff', boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}
                          itemStyle={{ color: '#10b981', fontWeight: 'bold' }}
                          formatter={(value: number) => [`$${value.toFixed(2)}`, 'Price']}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="value" 
                          stroke="#10b981" 
                          strokeWidth={2.5} 
                          fillOpacity={1} 
                          fill="url(#colorValue)" 
                          animationDuration={1500}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Peer Comparison Section */}
                <div className="glass-3d p-8 rounded-2xl mb-10 min-w-0">
                  <h3 className="text-[11px] uppercase tracking-[0.2em] text-white mb-8 flex items-center gap-2 font-bold">
                    <BarChart3 className="w-4 h-4 text-app-accent" /> Peer Benchmark Analysis
                  </h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                    {[
                      { label: 'P/E Ratio vs Peers', key: 'peRatio' },
                      { label: 'EV/EBITDA vs Peers', key: 'evToEbitda' },
                      { label: 'Revenue Growth % vs Peers', key: 'revenueGrowth' },
                      { label: 'ROE % vs Peers', key: 'roe' }
                    ].map(chart => (
                      <div key={chart.key} className="h-56 min-h-[224px] min-w-0 relative">
                        <p className="text-[9px] uppercase tracking-[0.2em] text-gray-500 mb-6 font-black">{chart.label}</p>
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0} debounce={100}>
                          <BarChart data={getComparisonData(chart.key as keyof StockMetrics)}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ffffff03" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#6b7280' }} />
                            <YAxis hide />
                            <Tooltip 
                              cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                              contentStyle={{ backgroundColor: '#141416', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', fontSize: '11px', color: '#fff', boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}
                            />
                            <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={24}>
                              {getComparisonData(chart.key as keyof StockMetrics).map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.isTarget ? '#10b981' : '#2c2c2e'} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Analyst Target Visualization */}
                <div className="glass-3d p-8 rounded-2xl mb-10 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 opacity-[0.03]">
                    <Globe className="w-48 h-48" />
                  </div>
                  <h3 className="text-[11px] uppercase tracking-[0.2em] text-white mb-10 flex items-center gap-2 font-bold">
                    <TrendingUp className="w-4 h-4 text-app-accent-mellow" /> Target Price Trajectory
                  </h3>
                  
                  <div className="flex flex-col md:flex-row items-center gap-16">
                    <div className="flex-1 w-full">
                      <div className="flex justify-between text-xs mb-6 font-semibold">
                        <span className="text-gray-400">Current: <span className="text-white">${selectedResult.price.toFixed(2)}</span></span>
                        <span className="text-app-accent-mellow">Target: <span className="text-white">${selectedResult.analystTarget ? selectedResult.analystTarget.toFixed(2) : '---'}</span></span>
                      </div>
                      <div className="relative h-6 bg-black/30 rounded-full overflow-hidden border border-white/5 shadow-inner">
                        <div className="absolute top-0 bottom-0 left-0 bg-app-accent/10 w-full" />
                        <motion.div 
                          className="absolute top-0 bottom-0 left-0 bg-app-accent-mellow w-1.5 shadow-[0_0_10px_rgba(34,197,94,0.5)]"
                          initial={{ left: "50%" }}
                          animate={{ left: `${50 + (selectedResult.categories.risk.metrics.find(m => m.name === 'upsidePotential')?.rawValue || 0) / 2}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] uppercase tracking-widest mt-4 text-app-gray-light font-bold">
                        <span>Bear Case</span>
                        <span>Base Case</span>
                        <span>Bull Case</span>
                      </div>
                    </div>
                    
                    <div className="flex gap-12">
                      <div className="text-center">
                        <div className="text-5xl font-bold text-app-accent-mellow mb-1">
                          {selectedResult.categories.risk.metrics.find(m => m.name === 'upsidePotential')?.rawValue?.toFixed(1)}%
                        </div>
                        <div className="text-[10px] uppercase tracking-widest text-app-gray-light font-bold">Implied Upside</div>
                      </div>
                      <div className="text-center">
                        <div className="text-5xl font-bold text-white mb-1">
                          {selectedResult.categories.valuation.metrics.find(m => m.name === 'evToEbitda')?.rawValue?.toFixed(1)}x
                        </div>
                        <div className="text-[10px] uppercase tracking-widest text-app-gray-light font-bold">EV/EBITDA</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ESG & Sustainability */}
                {selectedResult.categories.esg && selectedResult.categories.esg.metrics.length > 0 && (
                  <div className="glass-3d p-8 rounded-2xl mb-10">
                    <h3 className="text-[11px] uppercase tracking-[0.2em] text-white mb-8 flex items-center gap-2 font-bold">
                      <Shield className="w-4 h-4 text-emerald-500" /> ESG Risk Profile
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                      <div className="flex flex-col items-center justify-center p-6 bg-emerald-500/5 rounded-xl border border-emerald-500/10">
                        <div className="text-4xl font-bold text-emerald-500 mb-2">
                          {selectedResult.categories.esg.metrics[0].rawValue?.toFixed(1) || 'N/A'}
                        </div>
                        <div className="text-[10px] uppercase tracking-widest text-gray-400 font-bold text-center">Total ESG Risk</div>
                      </div>
                      <div className="md:col-span-2 flex flex-col justify-center">
                        <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                          ESG Risk scores measure a company's exposure to industry-specific material environmental, social and governance risks. Lower scores indicate lower risk.
                        </p>
                        <div className="w-full h-2 bg-black/40 rounded-full overflow-hidden border border-white/5">
                          <motion.div 
                            className={cn(
                              "h-full shadow-[0_0_15px_rgba(16,185,129,0.4)]",
                              (selectedResult.categories.esg.metrics[0].rawValue || 0) < 20 ? "bg-emerald-500" : 
                              (selectedResult.categories.esg.metrics[0].rawValue || 0) < 30 ? "bg-yellow-500" : "bg-red-500"
                            )}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, (selectedResult.categories.esg.metrics[0].rawValue || 0) * 2)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[8px] uppercase tracking-widest mt-3 text-gray-500 font-bold">
                          <span>Negligible</span>
                          <span>Low</span>
                          <span>Medium</span>
                          <span>High</span>
                          <span>Severe</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* News & Sentiment */}
                <div className="glass-3d p-8 rounded-2xl mb-10">
                  <h3 className="text-[11px] uppercase tracking-[0.2em] text-white mb-8 flex items-center gap-2 font-bold">
                    <Newspaper className="w-4 h-4 text-app-accent-mellow" /> Market Intelligence & News
                  </h3>
                  
                  {analysisLoading ? (
                    <div className="flex items-center justify-center p-12">
                      <Loader2 className="w-6 h-6 animate-spin text-app-accent-mellow" />
                    </div>
                  ) : news.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {news.slice(0, 6).map((article) => (
                        <a 
                          key={article.uuid} 
                          href={article.link} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex gap-4 p-4 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] transition-all border border-white/[0.03] group"
                        >
                          {article.thumbnail && article.thumbnail.resolutions.length > 0 && (
                            <div className="w-20 h-20 shrink-0 rounded-lg overflow-hidden border border-white/[0.05]">
                              <img 
                                src={article.thumbnail.resolutions[0].url} 
                                alt="" 
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                          )}
                          <div className="flex flex-col justify-between min-w-0">
                            <div>
                              <h4 className="text-sm font-bold text-white line-clamp-2 group-hover:text-app-accent-mellow transition-colors leading-snug">
                                {article.title}
                              </h4>
                              <p className="text-[9px] text-gray-500 mt-2 font-bold uppercase tracking-widest">
                                {article.publisher}
                              </p>
                            </div>
                            <p className="text-[9px] text-gray-600 mt-2 font-medium">
                              {new Date(article.providerPublishTime * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                            </p>
                          </div>
                        </a>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center p-12 text-gray-500 text-[10px] uppercase tracking-[0.2em] font-bold">
                      No recent news found for this asset.
                    </div>
                  )}
                </div>

                {/* Insights & Warnings */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
                  <div className="space-y-8">
                    <div className="glass-3d p-8 rounded-2xl">
                      <h3 className="text-[10px] uppercase tracking-[0.2em] text-app-accent mb-6 flex items-center gap-2 font-black">
                        <Zap className="w-3.5 h-3.5" /> Competitive Advantages
                      </h3>
                      <div className="space-y-4">
                        {selectedResult.strengths.length > 0 ? selectedResult.strengths.map((s, i) => (
                          <div key={i} className="text-[11px] border-l-2 border-app-accent/40 pl-5 py-2.5 text-gray-300 bg-app-accent/5 rounded-r-xl font-medium leading-relaxed">{s}</div>
                        )) : (
                          <div className="text-[10px] text-gray-500 italic py-2">Fundamental profile is currently balanced with no extreme positive outliers.</div>
                        )}
                      </div>
                    </div>
                    <div className="glass-3d p-8 rounded-2xl">
                      <h3 className="text-[10px] uppercase tracking-[0.2em] text-app-danger-mellow mb-6 flex items-center gap-2 font-black">
                        <AlertTriangle className="w-3.5 h-3.5" /> Strategic Risks
                      </h3>
                      <div className="space-y-4">
                        {selectedResult.weaknesses.length > 0 ? selectedResult.weaknesses.map((w, i) => (
                          <div key={i} className="text-[11px] border-l-2 border-app-danger/40 pl-5 py-2.5 text-gray-300 bg-app-danger/5 rounded-r-xl font-medium leading-relaxed">{w}</div>
                        )) : (
                          <div className="text-[10px] text-gray-500 italic py-2">Quantitative risk metrics are currently within stable institutional ranges.</div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="glass-3d p-10 rounded-2xl flex flex-col relative overflow-hidden cursor-pointer group hover:border-app-accent/20 transition-all"
                    onClick={() => {
                      setSelectedMetric({ 
                        cat: { 
                          category: 'summary', 
                          displayName: 'Neural Intelligence Summary', 
                          score: selectedResult.finalScore, 
                          weight: 1, 
                          metrics: [] 
                        } 
                      });
                      setExplanation(null);
                    }}
                  >
                    <div className="absolute top-0 right-0 w-32 h-32 bg-app-accent/5 blur-[60px] -mr-16 -mt-16 rounded-full group-hover:bg-app-accent/10"></div>
                    <h3 className="text-[10px] uppercase tracking-[0.2em] text-gray-500 mb-8 flex items-center gap-2 font-black">
                      <Activity className="w-3.5 h-3.5" /> Neural Intelligence Summary
                    </h3>
                    <p className="text-base leading-relaxed text-white font-medium italic mb-10 relative z-10">
                      "{selectedResult.summary}"
                    </p>
                    {selectedResult.warnings.length > 0 && (
                      <div className="mt-auto pt-8 border-t border-white/[0.05] space-y-4 relative z-10">
                        {selectedResult.warnings.map((w, i) => (
                          <div key={i} className="text-[10px] text-yellow-500/90 uppercase tracking-[0.1em] flex items-center gap-3 font-black">
                            <ChevronRight className="w-3.5 h-3.5 text-yellow-500" /> {w}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Detailed Analysis */}
                <div className="glass-3d p-8 rounded-2xl">
                  <h3 className="text-xs uppercase tracking-widest text-app-gray-light mb-10 flex items-center gap-2 font-bold">
                    <Globe className="w-4 h-4 text-app-accent-mellow" /> Deep Fundamental Intelligence
                  </h3>
                  {analysisLoading ? (
                    <div className="flex flex-col items-center justify-center py-24 text-app-gray-light">
                      <Loader2 className="w-12 h-12 animate-spin mb-6 text-app-accent-mellow" />
                      <p className="text-[10px] uppercase tracking-widest font-bold">Synthesizing Market Data...</p>
                    </div>
                  ) : (
                    <div className="prose prose-invert prose-sm max-w-none text-gray-400 font-sans leading-relaxed">
                      <Markdown>{detailedAnalysis || ""}</Markdown>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-24 text-center text-app-gray-light opacity-30">
                <Cpu className="w-32 h-32 mb-8" />
                <h3 className="text-5xl font-bold tracking-tighter uppercase text-white">Awaiting Selection</h3>
                <p className="text-xs uppercase tracking-[0.4em] mt-6 font-bold">Select an asset to initialize deep neural analysis</p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Status Bar */}
      <footer className="border-t border-app-border p-4 flex justify-between items-center text-[9px] uppercase tracking-[0.2em] text-app-gray-light relative z-10 bg-app-bg">
        <div className="flex gap-10">
          <span className="flex items-center gap-2 font-bold"><div className="w-2 h-2 rounded-full bg-app-accent-mellow shadow-[0_0_8px_rgba(34,197,94,0.4)]" /> Engine: Operational</span>
          <span className="font-bold">Latency: 42ms</span>
          <span className="font-bold">Sync: Real-time</span>
        </div>
        <div className="flex gap-6 font-bold">
          <span>© 2026 EquityLens Intelligence</span>
          <span className="text-app-accent-mellow">Secure Terminal</span>
        </div>
        {/* Metric Explanation Modal */}
      <AnimatePresence>
        {selectedMetric && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="glass-3d w-full max-w-2xl p-10 rounded-3xl relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-64 h-64 bg-app-accent/5 blur-[100px] -mr-32 -mt-32 rounded-full"></div>
              
              <button 
                onClick={() => setSelectedMetric(null)}
                className="absolute top-6 right-6 p-2 text-gray-500 hover:text-white transition-colors"
              >
                <X className="w-6 h-6" />
              </button>

              <div className="relative z-10">
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-12 h-12 bg-app-accent/10 rounded-xl flex items-center justify-center border border-app-accent/20">
                    {selectedMetric.cat.category === 'valuation' && <DollarSign className="w-6 h-6 text-app-accent" />}
                    {selectedMetric.cat.category === 'growth' && <Zap className="w-6 h-6 text-app-accent" />}
                    {selectedMetric.cat.category === 'profitability' && <BarChart3 className="w-6 h-6 text-app-accent" />}
                    {selectedMetric.cat.category === 'risk' && <Shield className="w-6 h-6 text-app-accent" />}
                    {selectedMetric.cat.category === 'momentum' && <TrendingUp className="w-6 h-6 text-app-accent" />}
                    {selectedMetric.cat.category === 'esg' && <Globe className="w-6 h-6 text-app-accent" />}
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-white tracking-tighter uppercase">
                      {selectedMetric.metric ? selectedMetric.metric.displayName : selectedMetric.cat.displayName}
                    </h2>
                    <p className="text-[10px] text-app-accent font-black tracking-[0.2em] uppercase">
                      Current Score: {selectedMetric.metric ? selectedMetric.metric.score?.toFixed(1) : selectedMetric.cat.score.toFixed(1)}/100
                    </p>
                  </div>
                </div>

                <div className={cn(
                  "min-h-[200px] max-h-[60vh] overflow-y-auto pr-4 flex flex-col scrollbar-thin scrollbar-thumb-app-accent/20 scrollbar-track-transparent",
                  explanation ? "justify-start" : "justify-center"
                )}>
                  {!explanation && !explaining && (
                    <button 
                      onClick={async () => {
                        setExplaining(true);
                        const text = await getMetricExplanation(selectedResult!.ticker, selectedMetric.cat, selectedMetric.metric, isRiskOff);
                        setExplanation(text);
                        setExplaining(false);
                      }}
                      className="btn-3d text-white px-8 py-4 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-app-accent hover:text-black self-center"
                    >
                      Generate AI Intelligence Report
                    </button>
                  )}

                  {explaining && (
                    <div className="flex flex-col items-center gap-6 py-10">
                      <Loader2 className="w-10 h-10 animate-spin text-app-accent" />
                      <p className="text-[10px] uppercase tracking-[0.3em] text-gray-500 font-bold animate-pulse">Consulting Neural Network...</p>
                    </div>
                  )}

                  {explanation && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="prose prose-invert prose-sm max-w-none"
                    >
                      <div className="text-gray-300 leading-relaxed space-y-4 text-sm font-medium">
                        <Markdown>{explanation}</Markdown>
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </footer>
    </div>
  );
}
