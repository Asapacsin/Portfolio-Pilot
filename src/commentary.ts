import type { PortfolioData } from "./model.ts";
import { reviewPeriod, reviewYears } from "./review.ts";
import { stockReview, type StockAnalysis } from "./stock-review.ts";

export interface YearComment {
  stocks?: StockAnalysis;
  question: string;
  verdict: string;
  strength: string;
  weakness: string;
  evidence: string;
  nextCheck: string;
}

export function reviewBrief(data: PortfolioData) {
  return reviewYears(data.history, data)
    .filter((y) => y.measured)
    .map((y) => ({
      year: y.year,
      fixedShares: stockReview(data, y.year),
      partial: y.partial,
      from: y.first.date,
      through: y.last!.date,
      openingValue: y.first.value,
      closingValue: y.last!.value,
      datedFlows: data.deposits?.filter((d) => y.dated(d.date)),
      gain: y.gain,
      netFlows: y.net,
      returnRate: y.linkedReturn,
      sp500: y.sp500,
      nasdaq: y.nasdaq,
      // This comparison still measures the account, never an individual deposit.
      afterFirstInterval: afterOpening(y.sorted),
      intervals: y.periods.map((p, i) => ({
        from: p.startDate,
        through: p.date,
        gain: p.gain,
        flow: p.flow,
        returnRate: p.returnRate,
        sp500: change(y.sorted[i].sp500, p.sp500),
        nasdaq: change(y.sorted[i].nasdaq, p.nasdaq),
        notes: p.notes,
      })),
      decisions: data.journal?.filter((e) => y.dated(e.date)),
      allocations: data.allocations?.filter((e) => y.dated(e.date)),
    }));
}

function afterOpening(points: PortfolioData["history"]) {
  if (points.length < 3) return null;
  const rest = reviewPeriod(points.slice(1), "All time");
  return {
    from: rest.first.date,
    through: rest.last!.date,
    returnRate: rest.linkedReturn,
    sp500: rest.sp500,
    nasdaq: rest.nasdaq,
  };
}

function change(a?: number | null, b?: number | null) {
  return a && b && a > 0 && b > 0 ? b / a - 1 : null;
}

export function matchCommentary(
  input: unknown,
  hash: string,
  years: number[],
): Record<string, YearComment> | undefined {
  if (
    !input ||
    typeof input !== "object" ||
    !("workbookHash" in input) ||
    input.workbookHash !== hash ||
    !("years" in input)
  )
    return;
  const entries = input.years;
  if (
    !entries ||
    typeof entries !== "object" ||
    Array.isArray(entries) ||
    Object.keys(entries).length !== years.length
  )
    return;
  for (const year of years) {
    const entry = (entries as Record<string, Record<string, unknown>>)[year];
    if (
      !entry ||
      ![
        "question",
        "verdict",
        "strength",
        "weakness",
        "evidence",
        "nextCheck",
      ].every((key) => typeof entry[key] === "string" && entry[key].trim())
    )
      return;
  }
  return entries as Record<string, YearComment>;
}
