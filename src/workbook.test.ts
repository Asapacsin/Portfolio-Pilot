import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readWorkbook } from "./workbook.ts";

test("reads cached zero flows and formula dates, then stops at the end of account history", async () => {
  const book = new ExcelJS.Workbook();
  const holdings = book.addWorksheet("Holdings");
  holdings.getCell("A1").value = "Ticker";
  holdings.getCell("AP1").value = "Forward P/E";
  holdings.getCell("A2").value = "TEST";
  holdings.getCell("D2").value = 10;
  holdings.getCell("E2").value = 100;
  holdings.getCell("AP2").value = 15;
  holdings.getCell("AQ2").value = 20;
  const history = book.addWorksheet("Asset History");
  history.getCell("A5").value = "Date";
  history.getCell("A6").value = new Date("2025-01-01T00:00:00Z");
  history.getCell("B6").value = 1000;
  history.getCell("C6").value = { formula: "0", result: 0 };
  history.getCell("A7").value = {
    formula: "DATE(2025,2,1)",
    result: new Date("2025-02-01T00:00:00Z"),
  };
  history.getCell("A7").numFmt = "yyyy-mm-dd";
  history.getCell("B7").value = 1100;
  history.getCell("C7").value = { formula: "0", result: 0 };
  history.getCell("D7").value = { formula: "B7/B6-1", result: 0.1 };
  history.getCell("A9").value = "OTHER HISTORY TABLE";
  history.getCell("A10").value = new Date("2025-03-01T00:00:00Z");
  history.getCell("B10").value = 100;
  const buffer = await book.xlsx.writeBuffer();
  const data = await readWorkbook(new Uint8Array(buffer).buffer, "test.xlsx");
  assert.equal(data.positions.length, 1);
  assert.equal(data.positions[0].value, 1000);
  assert.deepEqual(
    data.history.map((point) => point.date),
    ["2025-01-01", "2025-02-01"],
  );
  assert.equal(data.history[1].flow, 0);
  assert.equal(data.history[1].returnRate, 0.1);
});

test("additional Excel snapshots use dated deposits or an explicit zero, never stale flow totals", async () => {
  const book = new ExcelJS.Workbook();
  const stocks = book.addWorksheet("Holdings");
  stocks.getCell("A1").value = "Ticker";
  stocks.getCell("AP1").value = "Forward P/E";
  stocks.getCell("A2").value = "EXAMPLE.KS";
  stocks.getCell("D2").value = 0;
  stocks.getCell("E2").value = 1124000;
  const h = book.addWorksheet("Asset History");
  h.getCell("A5").value = "Date";
  h.addRow(["2026-01-01", 1000, 1000]);
  h.addRow(["2026-01-11", 1310, 200]);
  h.addRow(["2026-01-21", 1441, 0]);
  h.addRow(["2026-01-31", 1650, 0]);
  h.addRow(["EXTERNAL CASH FLOW LOG"]);
  h.addRow(["Date", "Amount"]);
  h.addRow(["2026-01-01", 1000]);
  h.addRow(["2026-01-06", 200]);
  h.addRow(["2026-01-29", 200]);
  const data = await readWorkbook(
    new Uint8Array(await book.xlsx.writeBuffer()).buffer,
    "test.xlsx",
  );
  assert.equal(data.positions[0].quoteCurrency, "KRW");
  assert.deepEqual(
    data.history.map((p) => p.returnRate),
    [null, 0.1, 0.1, null],
  );
  assert.equal(data.history[3].flow, null);
});
