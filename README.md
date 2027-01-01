# Portfolio Pilot

Plan monthly purchases or combine buys and sales in one batch. Enter local currency, USD, or both to see which whole shares fit your targets, how much to exchange and what cash will remain after fees.

**AI is optional.** The dashboard calculates trades, weights and returns locally. For help updating Excel, researching price moves or writing short reviews, [use an AI agent](#use-an-ai-agent) such as Codex, Claude Code or Gemini CLI.

[Quick start](#quick-start) · [AI workflow](#use-an-ai-agent) · [Plan a batch](#plan-a-batch) · [Try the $500 example](#try-the-500-example) · [Import an Excel portfolio](#import-an-excel-portfolio)

[![Buy and sell suggestion showing a sale of three LEAF shares, purchases of one CORE and one WAVE, and $187 remaining](docs/screenshots/suggestion.jpg)](docs/screenshots/batch.jpg)

*Fictional demo with $200 in cash. Select the image to see the full batch. Portfolio Pilot runs locally, uses saved prices and never places orders.*

<details>
<summary>Explore all four screens</summary>

| Buy & sell | Strategy |
| --- | --- |
| [![Batch planner with a LEAF valuation alert and a 20% trim target](docs/screenshots/batch.jpg)](docs/screenshots/batch.jpg) | [![Monthly plan for three CORE and two WAVE shares with $248 remaining](docs/screenshots/strategy.jpg)](docs/screenshots/strategy.jpg) |

| Holdings | Performance |
| --- | --- |
| [![Three fictional holdings and their allocation by theme](docs/screenshots/holdings.jpg)](docs/screenshots/holdings.jpg) | [![Year in review, deposits, XIRR and account value chart](docs/screenshots/performance.jpg)](docs/screenshots/performance.jpg) |

</details>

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

## Use an AI agent

Portfolio Pilot does not call an AI service, fetch live quotes or edit Excel. You can use an external agent for those tasks if it has the necessary tools and permissions. No AI account or API key is required to run the dashboard.

| Task | Dashboard | Optional agent |
| --- | --- | --- |
| Plan trades | Calculates whole shares, fees and projected weights | Explains why a proposed trade fits or misses your rules |
| Track performance | Calculates returns and XIRR when the records support them | Checks cash flows and flags missing balances |
| Review decisions | Displays dated Excel notes and review entries | Researches public events and drafts a short explanation with sources |

1. Start the dashboard using [Quick start](#quick-start). Open the repository in your agent and ask it to read [AGENTS.md](AGENTS.md). If the tool uses another instruction format, attach that file explicitly.
2. Try the fictional example below first. For personal use, give the agent access only to a working copy of a [compatible workbook](#import-an-excel-portfolio) outside the repository. Review the agent’s data sharing settings first. A cloud agent may transmit the material you share.
3. Review any proposed edits. After an approved update, recalculate and save the workbook in Excel. Choose **Open Excel** again and check **Performance → Investing activity** for dated Review Log entries. A chat response alone does not update the app.

### Example prompts

**Try the demo without sharing a workbook**

> Read AGENTS.md and src/sample.ts. Using the default demo rules and $500 in USD cash, explain why the plan buys CORE and WAVE and skips LEAF. Reconcile the fees and remaining cash. Do not edit files.

**Check a monthly update**

> Read my working copy and the deposit records I supplied. Check for duplicate cash flows and missing account values. Show proposed cell changes before saving. Keep sale proceeds separate from deposits.

**Explain performance**

> For the latest measured year, give one sentence on the main portfolio driver and one short reason per stock. Use dated public sources for market events. Separate actual returns from estimates using current shares. Show me a proposed Review Log row before writing it.

**Review a batch**

> Use the trade preview I supplied. Compare holding, trimming and fully exiting the selected position. Show the shares left, total fees, cash remaining and final weights. Flag any missing prices or assumptions. Do not record a trade.

## Plan a batch

Open **Buy & sell**. Enter your new local currency budget and existing USD once. Select several stocks and set a decision for each. Unselected stocks follow your buy rules unless you check **Only trade selected stocks**. Turn off **Include purchases** to preview just the sales.

- **Review sale** suggests a trim above the target weight. An optional P/E or P/B threshold also requires the ratio to reach that level. A blank threshold uses weight alone.
- **Trim to target** bypasses the valuation check and keeps at least one share for whole-share positions. Only **Sell all** closes a position.
- **Buy if eligible** applies your purchase target and valuation ceiling. **Hold** leaves the position untouched.

To reproduce the screenshot, enter **$200** in account cash, select **LEAF**, keep **Review sale**, set the P/E review level to **22** and trim to **20%**. The demo sells three LEAF shares and buys one each of CORE and WAVE. After $3 in fees, $187 remains. The demo starts with editable trim targets of 40% for CORE and 30% for other stocks.

The planner sizes purchases using cash plus estimated net sale proceeds. It includes unused budget in portfolio weights and deducts estimated USD commissions. Check actual prices, fees and settlement before trading. Decisions reset on reload. **Save strategy** keeps targets and review thresholds locally.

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

Select a year or rolling window to review performance. Add optional index levels in columns E and G of Asset History and notes in a column with the row 5 header Reason. A Review Log sheet can use Date, Subject, Action, Reason, Source, Fee, FX cost and Rule followed as row 1 headers. Historical stock comparisons use present quantities and illustrate price changes rather than realized trading returns.

## Privacy and development

The local server serves the app files. Excel imports are processed in the browser. Keep personal workbooks and exported plans outside the repository, especially when sharing changes. Saved settings can remain in browser storage on a shared computer.

Run `pnpm test` for calculator and workbook tests. Run `pnpm run build` after source changes.

This standalone browser app grew out of a custom dashboard developed alongside [Wealthfolio](https://github.com/wealthfolio/wealthfolio). It runs independently of the Wealthfolio host and add-on SDK.
