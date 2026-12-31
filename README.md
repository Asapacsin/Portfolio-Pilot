# Portfolio Pilot

A local contribution planner with fictional examples. Enter existing USD, an amount in local currency, or both. Set the exchange rate in local units per USD before using your own figures. All prices and fees are illustrative.

## Run locally

Use Node.js 24 and pnpm 10 or later.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run build
pnpm start
```

Open http://127.0.0.1:4281 and try 500 in the USD field. Reload to return to the fictional demo. The server serves only HTML and JavaScript. Excel imports stay in the browser. Save strategy stores settings by file name in local browser storage. Keep workbooks and exported plans outside the repository.

## Rules

The fictional CORE ticker has first priority up to its editable target. Other stocks compete for remaining cash subject to allocation caps and positive valuation ratios strictly below their ceilings. The search is bounded and may leave cash unspent. Targets include unspent cash. No live prices or trading connection.

## Optional Excel import

Choose Open Excel and confirm USD. Use a Holdings sheet with Ticker in A1 and Forward P/E in AP1. Start on row 2. Use A for symbol, B for name, C for theme, D for units, E for USD price, M for Forward PE or Forward PB, AP/AQ for current and ceiling P/E and AR/AS for P/B. Use Benchmark as the theme for excluded instruments. Use USD values only.

For performance, use Asset History with Date in A5. Enter consecutive rows of dates, account values, net external flows and period returns from row 6. Enter zero for no flows. For annualized returns include EXTERNAL CASH FLOW LOG in column A below the history, followed by a header and dated deposit amounts in A and B.

## Origin

Standalone browser adaptation of a custom dashboard developed alongside [Wealthfolio](https://github.com/wealthfolio/wealthfolio). No Wealthfolio host or add-on SDK is required. Review licensing and dependency notices before distribution.
