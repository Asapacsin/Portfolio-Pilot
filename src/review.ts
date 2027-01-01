import {
  defaultRules,
  historyEvaluation,
  type HistoryPoint,
  type PortfolioData,
  type Rules,
} from "./model.ts";

export function refreshRules(
  data: PortfolioData,
  next: PortfolioData,
  current: Rules,
  saved: Rules,
): Rules {
  const oldDefaults = defaultRules(data.positions);
  return Object.fromEntries(
    Object.entries(defaultRules(next.positions)).map(([id, rule]) => {
      const previous = current[id] ?? saved[id];
      if (!previous) return [id, rule];
      const updateRatio =
        previous.metric === rule.metric &&
        (!current[id] || previous.ratio === oldDefaults[id]?.ratio);
      const updateCeiling =
        !saved[id] &&
        previous.metric === rule.metric &&
        previous.ceiling === oldDefaults[id]?.ceiling;
      return [
        id,
        {
          ...previous,
          ratio: updateRatio ? rule.ratio : previous.ratio,
          ceiling: updateCeiling ? rule.ceiling : previous.ceiling,
        },
      ];
    }),
  );
}

export const windows = [
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "3Y",
  "All time",
] as const;
export type ReviewRange = (typeof windows)[number] | number;

function monthEnd(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function bounds(range: ReviewRange, latest: string) {
  if (typeof range === "number")
    return { start: `${range - 1}-12-31`, end: `${range}-12-31` };
  if (range === "All time" || !latest) return { start: "", end: "" };
  const [year, month, day] = latest.split("-").map(Number);
  if (range === "YTD") return { start: `${year - 1}-12-31`, end: latest };
  const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36 }[range];
  const last = monthEnd(year, month - months);
  const start =
    last.slice(0, 8) +
    String(Math.min(day, Number(last.slice(8)))).padStart(2, "0");
  return { start, end: latest };
}

function indexChange(first?: number | null, last?: number | null) {
  return first && first > 0 && last && last > 0 ? last / first - 1 : null;
}

// Every point's flow and return belong to the interval ending there.
// Never carry the opening interval into a new window or prorate across gaps.
export function reviewPeriod(points: HistoryPoint[], range: ReviewRange) {
  const { start, end } = bounds(range, points.at(-1)?.date ?? "");
  const within = (date: string) => date >= start && (!end || date <= end);
  const history = historyEvaluation(points.filter((p) => within(p.date)));
  const first = history.sorted[0],
    last = history.sorted.at(-1);
  const measured = history.periods.length > 0;
  const dated = (date: string) => within(date) && date !== start;
  return {
    ...history,
    start,
    end,
    dated,
    first,
    last,
    measured,
    partial: !!start && (first?.date !== start || last?.date !== end),
    net: history.capital === null ? null : history.capital - first.value,
    sp500: measured ? indexChange(first.sp500, last?.sp500) : null,
    nasdaq: measured ? indexChange(first.nasdaq, last?.nasdaq) : null,
  };
}

export function reviewYears(points: HistoryPoint[], data: PortfolioData) {
  const dates = [
    ...points.map((p) => p.date),
    ...(data.journal ?? []).map((p) => p.date),
    ...(data.allocations ?? []).map((p) => p.date),
    ...(data.deposits ?? []).map((p) => p.date),
  ];
  return [...new Set(dates.map((date) => Number(date.slice(0, 4))))]
    .sort((a, b) => b - a)
    .map((year) => ({ year, ...reviewPeriod(points, year) }));
}

export function monthResults(points: HistoryPoint[]) {
  const results: { month: string; rate: number }[] = [];
  let opening = -1;
  points.forEach((point, i) => {
    const [year, month] = point.date.split("-").map(Number);
    if (point.date !== monthEnd(year, month)) return;
    if (opening >= 0 && points[opening].date === monthEnd(year, month - 1)) {
      const { linkedReturn } = historyEvaluation(points.slice(opening, i + 1));
      if (linkedReturn !== null)
        results.push({ month: point.date.slice(0, 7), rate: linkedReturn });
    }
    opening = i;
  });
  return results.sort((a, b) => a.rate - b.rate);
}
