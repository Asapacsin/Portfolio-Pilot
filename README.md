# Portfolio Pilot

Portfolio Pilot helps you decide how to invest a monthly contribution without selling existing holdings. Enter cash you already have in USD, money you plan to convert from another currency, or both. The dashboard estimates whole-share purchases, fees, the amount to exchange and the cash left over.

It runs locally in your browser and starts with a fictional portfolio. You can try it without a spreadsheet, brokerage login or API key. Prices come from the demo or your Excel file. The app does not fetch live quotes or place orders.

## Quick start

Install [Node.js 24](https://nodejs.org/) and [pnpm](https://pnpm.io/installation) 10 or later. Run these commands in a terminal.

```sh
git clone https://github.com/Asapacsin/Portfolio-Pilot.git
cd Portfolio-Pilot
pnpm install --frozen-lockfile
pnpm run build
pnpm start
```

Open [the local dashboard](http://127.0.0.1:4281). Keep the terminal open while using the app. Press Ctrl+C to stop it. After the first build, Windows users can also start the server by double-clicking **Run Demo.cmd**.

## Try the $500 example

1. Open **Strategy** and select **Local + USD**.
2. Leave local currency blank and enter **500** in the USD field.
3. Review the plan. With the original demo settings, you should see the following results.

| Fictional stock | Planned shares | Share cost | Estimated fee | Why |
| --- | ---: | ---: | ---: | --- |
| CORE | 3 | $150 | $1 | Gets first priority up to its 40% target |
| LEAF | 0 | $0 | $0 | Its P/E of 24 exceeds the ceiling of 18 |
| WAVE | 2 | $100 | $1 | A third share would exceed its 30% target after fees |

The plan uses **$252** and leaves **$248** in cash. Try raising LEAF’s ceiling above 24 to see how the plan changes.

## Plan a monthly contribution

- **Set the budget.** Enter only money available to invest. If you enter your full pay, set aside expenses and savings in the cost settings. Avoid counting the same cash in both fields.
- **Check conversion and fees.** Replace the example exchange rate with the number of local currency units needed to buy one USD. Set the FX buffer, minimum commission, per-share fee and extra fees. The planner uses existing USD first and estimates how much local currency to reserve for the shortfall.
- **Review your rules.** Set target weights and a P/E or P/B ceiling for each holding. A positive ratio must be strictly below its ceiling. A zero target excludes a stock from purchases. Targets include unspent investment cash and cannot total more than 100%.
- **Review and export.** Compare projected weights including cash with stocks-only weights. Use **Export CSV** for a copy of the plan. Verify prices, exchange rates and actual fees before trading.

The demo gives the literal ticker CORE first priority. With no CORE row, eligible holdings compete without that preference. The planner searches for the largest purchase value within the remaining budget and targets. It prefers smaller squared dollar shortfalls on ties. A warning appears if the search limit prevents a complete comparison. **Direct cash simulation** uses a separate proportional calculation without FX or fees.

## Import an Excel portfolio

Choose **Open Excel**, select an `.xlsx` file and confirm the reporting currency. Use USD prices and values for the monthly planner. On a worksheet named **Holdings**, put the exact headers `Ticker` in A1 and `Forward P/E` in AP1. Start data on row 2 and use one row per ticker.

| Columns | Contents |
| --- | --- |
| A, B, C | Ticker, company name, theme. Use `Benchmark` as the theme to exclude an index. |
| D, E | Units owned and USD price per share |
| M | `Forward PE` or `Forward PB` |
| AP, AQ | Current forward P/E and its ceiling |
| AR, AS | Current P/B and its ceiling |

Save Excel after recalculating formulas. **Save strategy** stores preferences in this browser by file name. Reloading starts the fictional demo again. Reopen your file to use updated holdings and ratios.

### Track performance

On an optional **Asset History** worksheet, put `Date` in A5. From row 6, enter consecutive snapshots in ascending date order.

| A | B | C | D |
| --- | --- | --- | --- |
| Date | Total USD account value including cash | Net external flow since the last snapshot | Period return as a decimal |

Record deposits as positive amounts, withdrawals as negative amounts and no flow as zero. Buying a stock with existing account cash is an internal trade. For annualized XIRR, put `EXTERNAL CASH FLOW LOG` in column A below the snapshots, followed by one header row and then actual deposit dates and USD amounts in A and B. Include opening funding. XIRR requires a reconciled deposit history without withdrawals.

**Performance** separates gains from contributions and shows linked Modified Dietz returns. Update Excel with actual trades and balances each month. A proposed purchase never changes your holdings.

## Privacy and development

The local server serves the app files. Excel imports are processed in the browser. Keep personal workbooks and exported plans outside the repository, especially when sharing changes. Saved settings can remain in browser storage on a shared computer.

Run `pnpm test` for calculator and workbook tests. Run `pnpm run build` after source changes.

This standalone browser app grew out of a custom dashboard developed alongside [Wealthfolio](https://github.com/wealthfolio/wealthfolio). It runs independently of the Wealthfolio host and add-on SDK.
