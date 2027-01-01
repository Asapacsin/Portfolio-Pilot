import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readWorkbook } from "./workbook.ts";
import { matchCommentary, reviewBrief } from "./commentary.ts";
import { stockReview, validStockAnalysis } from "./stock-review.ts";

test("annual commentary is limited to measured years and the exact reviewed file", async () => {
  const data = await fixture(125, "Comment");
  const brief = reviewBrief(data);
  assert.deepEqual(
    brief.map((y) => y.year),
    [2025],
  );
  assert.equal(brief[0].intervals[0].gain, 25);
  const entry = {
    question: "Did new purchases help?",
    verdict: "Gained",
    strength: "Growth",
    weakness: "Lag",
    evidence: "Snapshots",
    nextCheck: "Compare to the starting holdings.",
  };
  const file = { workbookHash: "original", years: { 2025: entry } };
  assert.equal(matchCommentary(file, "original", [2025])?.[2025], entry);
  assert.equal(matchCommentary(file, "updated", [2025]), undefined);
  assert.equal(matchCommentary(file, "original", [2025, 2026]), undefined);
  for (const key of ["question", "nextCheck"]) {
    const incomplete = { ...file, years: { 2025: { ...entry, [key]: " " } } };
    assert.equal(matchCommentary(incomplete, "original", [2025]), undefined);
  }
  entry.weakness = " ";
  assert.equal(matchCommentary(file, "original", [2025]), undefined);
});
import { defaultRules, type HistoryPoint } from "./model.ts";
import {
  reviewYears,
  reviewPeriod,
  monthResults,
  refreshRules,
} from "./review.ts";

function point(
  date: string,
  value = 100,
  flow: number | null = 0,
  returnRate: number | null = 0,
): HistoryPoint {
  return { date, value, flow, returnRate };
}

test("the brief separates later account performance and dated deposits", async () => {
  const data = await fixture(125, "Updated");
  assert.equal(reviewBrief(data)[0].afterFirstInterval, null);
  data.history = [
    { ...point("2024-12-31", 100, 100, null), nasdaq: 100 },
    { ...point("2025-03-31", 120, 0, 0.2), nasdaq: 100 },
    { ...point("2025-12-31", 242, 110, 0.1), nasdaq: 115 },
  ];
  data.deposits = [
    { date: "2024-12-31", amount: 100 },
    { date: "2025-12-31", amount: 110 },
  ];
  const [year] = reviewBrief(data);
  assert.equal(year.openingValue, 100);
  assert.deepEqual(year.datedFlows, [data.deposits[1]]);
  assert.ok(Math.abs(year.returnRate! - 0.32) < 1e-10);
  assert.equal(year.afterFirstInterval!.from, "2025-03-31");
  assert.ok(Math.abs(year.afterFirstInterval!.returnRate! - 0.1) < 1e-10);
  assert.ok(Math.abs(year.afterFirstInterval!.nasdaq! - 0.15) < 1e-10);
  assert.equal(year.afterFirstInterval!.sp500, null);
});

test("year, YTD and trailing periods exclude opening flows and compare matching endpoints", () => {
  const points = [
    { ...point("2024-12-31", 100, 100, null), sp500: 200, nasdaq: 100 },
    point("2025-06-30", 110, 0, 0.1),
    { ...point("2025-12-31", 171, 50, 0.1), sp500: 220, nasdaq: 90 },
  ];
  for (const range of [2025, "1Y", "YTD"] as const) {
    const p = reviewPeriod(points, range);
    assert.equal(p.partial, false);
    assert.equal(p.net, 50);
    assert.equal(p.gain, 21);
    assert.ok(Math.abs(p.linkedReturn! - 0.21) < 1e-10);
    assert.ok(Math.abs(p.sp500! - 0.1) < 1e-10);
    assert.ok(Math.abs(p.nasdaq! + 0.1) < 1e-10);
    assert.equal(p.dated("2024-12-31"), false);
    assert.equal(p.dated("2025-12-31"), true);
    assert.equal(p.dated("2026-01-01"), false);
  }
  assert.equal(reviewPeriod(points, 2024).linkedReturn, null);
  assert.equal(reviewPeriod(points, "1M").sp500, null);
  assert.equal(reviewPeriod(points, "3Y").partial, true);
});

test("no return is assigned across a missing year boundary or incomplete flow", () => {
  const p = reviewPeriod(
    [
      point("2024-10-01"),
      point("2025-03-01", 200, 0, 1),
      point("2025-08-01", 180, 0, -0.1),
    ],
    2025,
  );
  assert.equal(p.partial, true);
  assert.equal(p.gain, -20);
  assert.ok(Math.abs(p.linkedReturn! + 0.1) < 1e-10);
  const missing = reviewPeriod(
    [point("2024-12-31"), point("2025-03-01", 200, null, null)],
    2025,
  );
  assert.equal(missing.net, null);
  assert.equal(missing.linkedReturn, null);
  assert.equal(reviewPeriod([], 2025).measured, false);
});

test("monthly rankings combine intramonth snapshots and skip missing months and partial months", () => {
  const points = [
    point("2023-12-31"),
    point("2024-01-15", 110, 0, 0.1),
    point("2024-01-31", 121, 0, 0.1),
    point("2024-02-29", 110, 0, -0.09),
    point("2024-04-30"),
    point("2024-05-12"),
  ];
  const results = monthResults(points);
  assert.deepEqual(
    results.map((m) => m.month),
    ["2024-02", "2024-01"],
  );
  assert.ok(Math.abs(results[1].rate - 0.21) < 1e-10);
  assert.equal(reviewPeriod([point("2024-03-31")], "1M").start, "2024-02-29");
  assert.equal(reviewPeriod([point("2024-02-29")], "1Y").start, "2023-02-28");
});

async function fixture(price: number, reason: string) {
  const book = new ExcelJS.Workbook();
  const stocks = book.addWorksheet("Holdings");
  stocks.getCell("A1").value = "Ticker";
  stocks.getCell("AP1").value = "Forward P/E";
  stocks.getCell("A2").value = "TEST";
  stocks.getCell("D2").value = 1;
  stocks.getCell("E2").value = price;
  stocks.getCell("AP2").value = price / 10;
  stocks.getCell("AQ2").value = price / 5;
  const h = book.addWorksheet("Asset History");
  h.getRow(5).values = [
    "Date",
    "Value",
    "Flow",
    "Return",
    "S&P 500",
    "",
    "Nasdaq-100",
  ];
  h.getCell("N5").value = "ChatGPT reason";
  h.addRow(["2024-12-31", 100, 100, null, 50, null, 100]);
  h.addRow(["2025-12-31", price, 0, null, price, null, 120]);
  h.getCell("N7").value = reason;
  h.getCell("E7").note = "Index source";
  h.addRow(["PORTFOLIO ALLOCATION HISTORY"]);
  h.addRow(["Date", "TEST %"]);
  h.addRow(["2025-07-15", 1]);
  const journal = book.addWorksheet("Review Log");
  journal.addRow([
    "Date",
    "Subject",
    "Action",
    "Reason",
    "Source",
    "Fee",
    "FX cost",
    "Rule followed",
  ]);
  journal.addRow(["2025-07-15", "TEST", "Idea", reason, "ChatGPT"]);
  journal.addRow([
    "2026-01-01",
    "TEST",
    "Buy",
    "Confirmed",
    "User",
    0,
    1.5,
    "Yes",
  ]);
  journal.addRow(["2025-02-30", "TEST", "Sell", "Invalid", "User"]);
  return readWorkbook(
    new Uint8Array(await book.xlsx.writeBuffer()).buffer,
    "test.xlsx",
  );
}

test("stock effects use ticker-matched prices, fixed quantities and separate price and valuation dates", async () => {
  const book = new ExcelJS.Workbook();
  const stocks = book.addWorksheet("Holdings");
  stocks.getCell("A1").value = "Ticker";
  stocks.getCell("AP1").value = "Forward P/E";
  stocks.addRow(["BIG", "Large", "Tech", 10, 8]);
  stocks.addRow(["SMALL", "Small", "Tech", 1, 30]);
  stocks.addRow(["WATCH", "Zero", "Tech", 0, 45]);
  stocks.addRow(["INDEX", "Index", "Benchmark", 1, 100]);
  stocks.getCell("AR12").value = "2026-12-30";
  const prices = book.addWorksheet("Portfolio Series");
  prices.getRow(6).values = ["Month end", "#", "SMALL", "BIG", "WATCH"];
  prices.addRow(["2024-12-31", 1, 10, 9, 100]);
  prices.addRow(["2025-12-31", 2, 20, 10, 200]);
  prices.addRow(["2026-07-31", 3, 28, 11, 250]);
  const data = await readWorkbook(
    new Uint8Array(await book.xlsx.writeBuffer()).buffer,
    "fixture.xlsx",
  );
  const prior = stockReview(data, 2025)!;
  assert.equal(prior.end, "2025-12-31");
  assert.equal(prior.impact, 20);
  const current = stockReview(data, 2026)!;
  assert.equal(current.end, "2026-12-30");
  assert.deepEqual(
    current.rows.map((r) => [r.symbol, r.impact]),
    [
      ["BIG", -20],
      ["SMALL", 10],
    ],
  );
  assert.equal(current.rows[0].history[0].price, 11);
  assert.equal(current.rate, -10 / 120);
  assert.equal(stockReview(data, 2024), null);
  data.positions[1].price = null;
  assert.deepEqual(stockReview(data, 2026)?.missing, ["SMALL"]);
  assert.equal(stockReview(data, 2026)?.rate, null);
});

test("stock commentary must include a reason and a secure source for each covered symbol", async () => {
  const data = await fixture(125, "Updated");
  data.stockPrices = [
    { date: "2024-12-31", prices: { TEST: 100 } },
    { date: "2025-12-31", prices: { TEST: 125 } },
  ];
  const model = stockReview(data, 2025);
  const driver = {
    reason: "Demand grew",
    sources: [{ label: "Earnings", url: "https://example.org/earnings" }],
  };
  const note = { overview: "One holding", drivers: { TEST: driver } };
  assert.ok(validStockAnalysis(note, model));
  assert.equal(validStockAnalysis({ ...note, drivers: {} }, model), false);
  driver.sources[0].url = "javascript:alert(1)";
  assert.equal(validStockAnalysis(note, model), false);
  driver.sources = [];
  assert.equal(validStockAnalysis(note, model), false);
});

test("saving another version refreshes indices, dated reasons and allocations without overwriting user edits", async () => {
  const data = await fixture(110, "Old"),
    next = await fixture(125, "Updated");
  const p = reviewPeriod(next.history, 2025);
  assert.equal(reviewPeriod(data.history, 2025).gain, 10);
  assert.equal(p.gain, 25);
  assert.equal(p.sp500, 1.5);
  assert.deepEqual(
    p.last?.notes?.map((n) => n.text),
    ["Updated", "Index source"],
  );
  assert.equal(next.allocations?.[0].weights.TEST, 1);
  assert.deepEqual(
    reviewYears(next.history, next).map((p) => p.year),
    [2026, 2025, 2024],
  );
  assert.equal(next.journal?.filter((e) => p.dated(e.date)).length, 1);
  assert.equal(next.journal?.[0].reason, "Updated");
  assert.equal(next.journal?.[0].fee, null);
  assert.equal(next.journal?.[1].fee, 0);
  assert.equal(next.journal?.[1].fxCost, 1.5);
  assert.equal(next.reviewIssues?.length, 1);
  const rules = defaultRules(data.positions),
    id = data.positions[0].id;
  rules[id].target = "37";
  assert.equal(refreshRules(data, next, rules, {})[id].ratio, "12.5");
  assert.equal(refreshRules(data, next, rules, rules)[id].ceiling, "22");
  rules[id].ratio = "13";
  rules[id].ceiling = "31";
  assert.deepEqual(refreshRules(data, next, rules, {})[id], rules[id]);
});
