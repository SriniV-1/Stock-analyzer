# Microsoft | Can Intelligent Cloud hold its gross margin?

**Historical case · Information cutoff July 30, 2025 · Fiscal year ended June 30, 2025**

A hypothetical investor assumes Azure efficiency gains will offset the cost of expanding AI infrastructure in FY2026. **That flat-margin assumption adds $0.28 to modeled diluted EPS** compared with a case where half the previous year's margin decline recurs. The distinction matters less for valuation than the multiple an investor chooses.

This retrospective exercise uses only the FY2025 filing. The assumptions are illustrative. No market consensus, live quote, investment recommendation or realized return is implied.

## Evidence from the filing

Microsoft [filed its Form 10-K on July 30, 2025][index]. Dollar amounts below are in millions except per-share data. The FY2024 comparison uses the recast figures in the same report.

| Reported input | FY2024 | FY2025 | Source |
| --- | ---: | ---: | --- |
| Intelligent Cloud revenue | 87,464 | 106,265 | [Note 18][report] |
| Segment cost of revenue | 29,611 | 40,171 | [Note 18][report] |
| Segment operating expenses | 20,040 | 21,505 | [Note 18][report] |
| Segment operating income | 37,813 | 44,589 | [Note 18][report] |
| Consolidated revenue / operating income | — | 281,724 / 128,528 | [Income statements][filing] |
| Net other expense / pretax income / tax provision | — | (4,901) / 123,627 / 21,795 | [Income statements][filing] |
| Net income / diluted shares (millions) / diluted EPS | — | 101,832 / 7,465 / $13.64 | [Income statements][filing] |

Intelligent Cloud accounted for 37.72% of FY2025 sales. Its gross margin, calculated as one minus cost of revenue divided by revenue, fell from 66.14% to 62.20%. [Management's discussion of Intelligent Cloud][report] attributes the decline to AI infrastructure costs and says Azure efficiency gains absorbed only part of the pressure. That makes a further decline plausible. The segment includes server products and services beyond Azure, so its margin cannot isolate AI profitability.

## FY2026 earnings bridge

To isolate margin risk, assume segment sales and operating expenses repeat their FY2025 growth rates of 21.50% and 7.31%, reaching 129,107 and 23,077. Keep other segments' operating income, net other expense, the effective tax rate and diluted shares at FY2025 levels. The midpoint between no further compression and a repeat of the full decline is a sensitivity assumption.

| Half-decline case | USD millions |
| --- | ---: |
| FY2025 consolidated operating income | 128,528 |
| Incremental segment sales at FY2025 gross margin | +14,207 |
| Half the prior margin decline applied to all projected segment sales | −2,548 |
| Increase in segment operating expenses | −1,572 |
| FY2026 modeled operating income | **138,615** |

Subtract 4,901 of net other expense and apply the 17.63% tax rate (21,795 / 123,627). Net income of 110,141 divided by 7,465 million diluted shares gives **$14.75 per share**. Calculations use unrounded inputs throughout.

## Valuation sensitivity

Each dollar figure under a P/E multiple equals modeled EPS times that multiple. The three multiples are illustrative stress tests.

| Margin case | Segment gross margin | Operating income ($m) | Diluted EPS | 20× | 25× | 30× |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flat | 62.20% | 141,163 | $15.04 | $300.71 | $375.89 | $451.06 |
| Half decline | 60.22% | 138,615 | $14.75 | $295.09 | $368.86 | $442.63 |
| Full decline | 58.25% | 136,067 | $14.47 | $289.46 | $361.83 | $434.19 |

**Downside.** At 25×, moving from half to full compression costs $7.03 per share. Cutting the multiple to 20× in that stress case costs another $72.37. The combined $289.46 is **21.52% below** the $368.86 midpoint. Slower sales growth could compound the loss. This comparison excludes cash reinvestment needs and uses no market price.

**What would change the view?** Recalculate gross margin from comparable FY2026 annual segment disclosures. A margin at or above the FY2025 level would refute continued compression. A result at or below 58.25% would warrant the full stress case or worse. If segment definitions change, use recast comparatives before drawing a conclusion.

Run `node research/msft-fy2025.mjs` from the repository root. The [offline calculation](msft-fy2025.mjs) reconciles reported earnings, cross-checks the bridge against direct segment arithmetic and verifies the scenario rows and downside above.

[index]: https://www.sec.gov/Archives/edgar/data/789019/000095017025100235/0000950170-25-100235-index.htm
[filing]: https://www.sec.gov/Archives/edgar/data/789019/000095017025100235/msft-20250630.htm
[report]: https://www.microsoft.com/investor/reports/ar25/index.html
