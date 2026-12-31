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

function dateKey(cell: ExcelJS.Cell): string | null {
  if (cell.value instanceof Date) return cell.value.toISOString().slice(0, 10);
  if (cell.result instanceof Date)
    return cell.result.toISOString().slice(0, 10);
  const number = numeric(cell);
  if (number !== null)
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
  const history = workbook.getWorksheet("Asset History");
  if (history && text(history.getCell("A5")) === "Date") {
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
      data.history.push({
        date,
        value,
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
        data.deposits.push({ date, amount });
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
        data.warnings.push(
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
