import ExcelJS from "exceljs";
import type { PortfolioData } from "./model";

function numeric(cell: ExcelJS.Cell): number | null {
  const value = cell.value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof cell.result === "number") {
    return Number.isFinite(cell.result) ? cell.result : null;
  }
  return null;
}

function text(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value && typeof value === "object" && "result" in value)
    return String(value.result ?? "").trim();
  return cell.text.trim();
}

function note(cell: ExcelJS.Cell) {
  const value = cell.note;
  return (
    typeof value === "string"
      ? value
      : (value?.texts?.map((t) => t.text).join("") ?? "")
  ).trim();
}

function dateKey(cell: ExcelJS.Cell): string | null {
  if (cell.value instanceof Date) return cell.value.toISOString().slice(0, 10);
  if (cell.result instanceof Date)
    return cell.result.toISOString().slice(0, 10);
  const number = numeric(cell);
  if (number !== null && number > 0 && number < 2958466)
    return new Date(Date.UTC(1899, 11, 30) + number * 86400000)
      .toISOString()
      .slice(0, 10);
  const value = text(cell);
  const match = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!match) return null;
  const key = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  const parsed = new Date(key);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().startsWith(key)
    ? key
    : null;
}

function readJournal(sheet: ExcelJS.Worksheet, data: PortfolioData) {
  const headers = [
    "Date",
    "Subject",
    "Action",
    "Reason",
    "Source",
    "Fee",
    "FX cost",
    "Rule followed",
  ];
  const issues = (data.reviewIssues ??= []);
  if (
    headers
      .slice(0, 5)
      .some(
        (name, i) =>
          text(sheet.getRow(1).getCell(i + 1)).toLowerCase() !==
          name.toLowerCase(),
      )
  ) {
    issues.push(
      "Check Review Log headers A1:E1. Expected Date, Subject, Action, Reason, Source.",
    );
    return;
  }
  data.journal = [];
  sheet.eachRow((row, i) => {
    if (i === 1 || !row.hasValues) return;
    const date = dateKey(row.getCell(1));
    const subject = text(row.getCell(2)),
      action = text(row.getCell(3)),
      reason = text(row.getCell(4));
    if (!date || !(subject || action || reason)) {
      issues.push(
        `Skipped Review Log row ${i}. Check the date and description.`,
      );
      return;
    }
    function optional(column: number) {
      const cell = row.getCell(column);
      if (!text(cell)) return "";
      if (
        text(sheet.getRow(1).getCell(column)).toLowerCase() ===
        headers[column - 1].toLowerCase()
      )
        return text(cell);
      issues.push(
        `Check the ${headers[column - 1]} header for Review Log ${cell.address}.`,
      );
      return "";
    }
    function cost(column: number) {
      if (!optional(column)) return null;
      const value = numeric(row.getCell(column));
      if (value !== null && value >= 0) return value;
      issues.push(
        `Check the cost in Review Log ${row.getCell(column).address}.`,
      );
      return null;
    }
    data.journal!.push({
      date,
      subject,
      action,
      reason,
      source: text(row.getCell(5)),
      fee: cost(6),
      fxCost: cost(7),
      rule: optional(8),
    });
  });
}

function readAllocations(sheet: ExcelJS.Worksheet, data: PortfolioData) {
  const section = sheet
    .getColumn(1)
    .values.findIndex((v) => v === "PORTFOLIO ALLOCATION HISTORY");
  if (section < 1) return;
  const columns = new Map<number, string>();
  sheet.getRow(section + 1).eachCell((cell, i) => {
    const match = text(cell).match(/^(.+?)\s*%$/);
    if (match) columns.set(i, match[1]);
  });
  data.allocations = [];
  for (let i = section + 2; i <= sheet.rowCount; i++) {
    const date = dateKey(sheet.getCell(`A${i}`));
    if (!date) break;
    const weights: Record<string, number> = {};
    for (const [col, symbol] of columns) {
      const weight = numeric(sheet.getRow(i).getCell(col));
      if (weight !== null) weights[symbol] = weight;
    }
    if (Object.keys(weights).length) data.allocations.push({ date, weights });
  }
}

export async function readWorkbook(
  bytes: ArrayBuffer,
  name: string,
): Promise<PortfolioData> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const holdings = workbook.getWorksheet("Holdings");
  if (
    !holdings ||
    text(holdings.getCell("A1")) !== "Ticker" ||
    !text(holdings.getCell("AP1")).includes("P/E")
  ) {
    throw new Error(
      "Choose your portfolio workbook with the Holdings, Forward P/E and P/B columns.",
    );
  }
  const data: PortfolioData = {
    source: name,
    currency: "USD",
    positions: [],
    history: [],
    warnings: [],
    marketDate: dateKey(holdings.getCell("AR12")),
  };
  holdings.eachRow((row, index) => {
    if (index < 2) return;
    const symbol = text(row.getCell(1));
    if (!symbol || numeric(row.getCell(4)) === null) return;
    const units = numeric(row.getCell(4))!;
    const price = numeric(row.getCell(5));
    const korean = /^(.+\.ks)$/i.test(symbol);
    if (korean && units !== 0)
      data.warnings.push(
        "EXAMPLE.KS needs a verified USD value. Planning is paused for mixed currencies.",
      );
    const metric = text(row.getCell(13)).toLowerCase().includes("pb")
      ? "P/B"
      : "P/E";
    data.positions.push({
      id: `workbook:${symbol}`,
      symbol,
      name: text(row.getCell(2)),
      theme: text(row.getCell(3)),
      units,
      price,
      quoteCurrency: korean ? "KRW" : undefined,
      value: korean
        ? units === 0
          ? 0
          : null
        : price === null
          ? numeric(row.getCell(6))
          : units * price,
      metric,
      ratio: numeric(row.getCell(metric === "P/B" ? 44 : 42)),
      ceiling: numeric(row.getCell(metric === "P/B" ? 45 : 43)),
    });
  });
  const series = workbook.getWorksheet("Portfolio Series");
  if (series && text(series.getCell("A6")) === "Month end") {
    const columns = new Map<number, string>();
    const symbols = new Set(
      data.positions
        .filter(
          (p) => p.units > 0 && !p.quoteCurrency && p.theme !== "Benchmark",
        )
        .map((p) => p.symbol),
    );
    series.getRow(6).eachCell((cell, i) => {
      const symbol = text(cell);
      if (symbols.has(symbol)) columns.set(i, symbol);
    });
    data.stockPrices = [];
    for (let i = 7; i <= series.rowCount; i++) {
      const row = series.getRow(i);
      const date = dateKey(row.getCell(1));
      if (!date) continue;
      const prices: Record<string, number> = {};
      for (const [col, symbol] of columns) {
        const price = numeric(row.getCell(col));
        if (price !== null && price > 0) prices[symbol] = price;
      }
      if (Object.keys(prices).length) data.stockPrices.push({ date, prices });
    }
  }
  const journal = workbook.getWorksheet("Review Log");
  if (journal) readJournal(journal, data);
  const history = workbook.getWorksheet("Asset History");
  if (history && text(history.getCell("A5")) === "Date") {
    readAllocations(history, data);
    const label = (column: number) => text(history.getRow(5).getCell(column));
    const sp = /s&p 500/i.test(label(5)),
      ndx = /nasdaq[- ]100/i.test(label(7));
    const reasons: number[] = [];
    history.getRow(5).eachCell((cell, column) => {
      if (
        /reason|rationale|review|comment|notes?|explanation/i.test(text(cell))
      )
        reasons.push(column);
    });
    for (let row = 6; row <= history.rowCount; row++) {
      const date = dateKey(history.getCell(`A${row}`));
      const value = numeric(history.getCell(`B${row}`));
      if (!date) break;
      if (data.history.length && date <= data.history.at(-1)!.date) {
        data.warnings.push(
          "History stops before a duplicate or out-of-order snapshot. Check " +
            date +
            ".",
        );
        break;
      }
      if (value === null) {
        data.warnings.push(`The account value for ${date} is missing.`);
        break;
      }
      const notes = [];
      for (const column of new Set([
        ...reasons,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
      ])) {
        const cell = history.getRow(row).getCell(column);
        const body = [reasons.includes(column) ? text(cell) : "", note(cell)]
          .filter(Boolean)
          .join("\n");
        if (body)
          notes.push({ cell: cell.address, label: label(column), text: body });
      }
      data.history.push({
        date,
        value,
        sp500: sp ? numeric(history.getCell(`E${row}`)) : null,
        nasdaq: ndx ? numeric(history.getCell(`G${row}`)) : null,
        notes,
        flow: numeric(history.getCell(`C${row}`)),
        returnRate: numeric(history.getCell(`D${row}`)),
      });
    }
    const log = history
      .getColumn(1)
      .values.findIndex((value) => value === "EXTERNAL CASH FLOW LOG");
    if (log > 0) {
      data.deposits = [];
      for (let i = log + 2; i <= history.rowCount; i++) {
        const date = dateKey(history.getCell(`A${i}`));
        const amount = numeric(history.getCell(`B${i}`));
        if (!date || amount === null) break;
        data.deposits.push({
          date,
          amount,
          note: text(history.getCell(`C${i}`)),
        });
      }
    }
    // New rows can use explicit flows without extending the workbook's fixed
    // formula ranges. Reconstruct timing only from matching dated cash flows.
    for (let i = 1; i < data.history.length; i++) {
      const prev = data.history[i - 1],
        point = data.history[i];
      const entries =
        data.deposits?.filter(
          (d) => d.date > prev.date && d.date <= point.date,
        ) ?? [];
      const logged = entries.reduce((sum, d) => sum + d.amount, 0);
      if (point.flow === null && entries.length) point.flow = logged;
      if (
        point.flow === null ||
        (entries.length && Math.abs(point.flow - logged) > 0.005)
      ) {
        (data.reviewIssues ??= []).push(
          "Check the snapshot and external flow log for " +
            point.date +
            ". Use 0 for a month without deposits or withdrawals.",
        );
        point.flow = null;
        point.returnRate = null;
        continue;
      }
      if (!entries.length && point.flow !== 0) continue;
      const end = Date.parse(point.date),
        duration = end - Date.parse(prev.date);
      const base = entries.reduce(
        (value, d) =>
          value + (d.amount * (end - Date.parse(d.date))) / duration,
        prev.value,
      );
      if (base > 0)
        point.returnRate = (point.value - prev.value - point.flow) / base;
    }
  }
  if (data.positions.length === 0)
    throw new Error("This workbook has no holdings with numeric units.");
  if (new Set(data.positions.map((p) => p.id)).size !== data.positions.length) {
    throw new Error(
      "This workbook repeats a ticker. Consolidate repeated holdings before importing.",
    );
  }
  data.warnings.push(
    "Workbook values are saved snapshots. Update prices, ratios and units in Excel before planning. Account history may end on a different date.",
  );
  if (
    data.positions.some(
      (p) =>
        p.theme !== "Benchmark" && (p.ratio === null || p.ceiling === null),
    )
  ) {
    data.warnings.push(
      "Some valuation inputs are missing. Review them in Strategy before calculating.",
    );
  }
  return data;
}
