# Portfolio Pilot

Plan monthly purchases or combine buys and sales in one batch. Enter local currency, USD, or both to see which whole shares fit your targets, how much to exchange and what cash will remain after fees.

**Want help getting started?** [OpenAI Codex](https://openai.com/codex/) and [Google Antigravity](https://antigravity.google/) are AI tools you can chat with. Pick either one to help you run the demo, explain a trade or review an Excel workbook. Portfolio Pilot also works on its own.

[Start with Codex or Antigravity](#start-with-codex-or-antigravity) · [Set up manually](#quick-start) · [Plan a batch](#plan-a-batch) · [Try the $500 example](#try-the-500-example) · [Import an Excel portfolio](#import-an-excel-portfolio)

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

## Start with Codex or Antigravity

1. **[Download Portfolio Pilot (ZIP)](https://github.com/Asapacsin/Portfolio-Pilot/archive/refs/heads/main.zip)** and unzip it.
2. Download and install **one** of these tools. Open the unzipped folder containing this README and [AGENTS.md](AGENTS.md), the instructions for the AI.
   - **[Download ChatGPT Desktop for Codex](https://chatgpt.com/download/)** — sign in and select **Codex**.
   - **[Download Google Antigravity](https://antigravity.google/download)** — choose the desktop version for your computer.
3. Paste this message into the chat.

> Read README.md and AGENTS.md. Help me start Portfolio Pilot on this computer using only the fictional demo. Check which tools are already installed and ask before installing anything missing. Give me the local link when the app is running. Then walk me through the $500 example and explain why the plan skips LEAF. Leave my personal files alone.

The demo should suggest **3 CORE and 2 WAVE** and leave **$248** after fees. You can [check the calculation](#try-the-500-example) without sharing any financial information.

Prefer to run it yourself? Follow the manual steps below. You can skip them if the demo is already running.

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

## Get help with your own portfolio

Portfolio Pilot calculates trades and returns on your computer. It uses saved prices. For help checking deposits, researching price moves or drafting a review, ask **Codex or Google Antigravity** in a separate chat. Web research and file editing depend on the access you give the tool.

**Keep your records private.** Check the tool’s data sharing settings first. For market research, share only public tickers and dates. For Excel help, use a copy of your [compatible workbook](#import-an-excel-portfolio) outside the project folder. Remove account numbers and other identifying details.

After you approve any changes, recalculate and save the copy in Excel. In Portfolio Pilot, select **Open Excel** and reopen the copy. Dated Review Log entries appear under **Performance → Investing activity**. Chat replies alone do not change the dashboard.

### More messages to try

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
