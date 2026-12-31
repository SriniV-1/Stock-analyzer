# EquityLens Pro

Real-time institutional grade stock screening and scoring platform.

## Research example

[Microsoft FY2025 earnings case](research/msft-fy2025.md) tests how Intelligent Cloud margin pressure affects diluted EPS and valuation. The historical example uses filing data independently of the live screener. Run `node research/msft-fy2025.mjs` to verify the calculations offline without installing packages.

## Features
- Real-time data from Yahoo Finance
- Proprietary scoring algorithm based on Valuation, Growth, Profitability, and Risk
- Peer comparison benchmarks
- Price history trajectory charts
- 3D Mellow Aesthetic UI

## Setup and Run

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Run Development Server**:
   ```bash
   npm run dev
   ```
   The application will be available at `http://localhost:3000`.

3. **Build for Production**:
   ```bash
   npm run build
   npm start
   ```

## Architecture
- **Frontend**: React 19, Vite, Tailwind CSS, Recharts, Motion
- **Backend**: Node.js, Express, Yahoo-Finance2
- **Data Source**: Yahoo Finance API (via yahoo-finance2)
