import type { PortfolioData } from "./model.ts";

export interface StockAnalysis {
  overview: string;
  drivers: Record<
    string,
    { reason: string; sources: { label: string; url: string }[] }
  >;
}

// Fixed quantities isolate the effect of stock moves. The account return
// uses its own valuations and cash flows and never consumes these estimates.
export function stockReview(data: PortfolioData, year: number) {
  const held = data.positions.filter(
    (p) => p.units > 0 && p.theme !== "Benchmark",
  );
  const start = `${year - 1}-12-31`;
  const opening = data.stockPrices?.find((p) => p.date === start);
  if (!opening || !held.length) return null;
  const series = data
    .stockPrices!.filter((p) => p.date.startsWith(year + "-"))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = series.at(-1);
  const useHoldings =
    !!data.marketDate?.startsWith(year + "-") &&
    (!latest || data.marketDate >= latest.date);
  const end = useHoldings ? data.marketDate! : latest?.date;
  if (!end) return null;
  const missing: string[] = [];
  const rows = held
    .flatMap(({ symbol, name, units, price, quoteCurrency }) => {
      const from = opening.prices[symbol],
        to = useHoldings ? price : latest?.prices[symbol];
      if (quoteCurrency || !(from > 0) || !to || to <= 0) {
        missing.push(symbol);
        return [];
      }
      const history = series
        .filter((s) => s.date < end && s.prices[symbol] > 0)
        .map((s) => ({ date: s.date, price: s.prices[symbol] }));
      return [
        {
          symbol,
          name,
          units,
          from,
          to,
          change: to / from - 1,
          impact: (to - from) * units,
          history,
        },
      ];
    })
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  const base = rows.reduce((sum, r) => sum + r.from * r.units, 0);
  const impact = rows.reduce((sum, r) => sum + r.impact, 0);
  return {
    start,
    end,
    useHoldings,
    rows,
    missing,
    impact,
    rate: base && !missing.length ? impact / base : null,
  };
}

export function validStockAnalysis(
  input: unknown,
  model: ReturnType<typeof stockReview>,
): input is StockAnalysis {
  if (!model?.rows.length || !input || typeof input !== "object") return false;
  const a = input as StockAnalysis;
  if (
    typeof a.overview !== "string" ||
    !a.overview.trim() ||
    !a.drivers ||
    typeof a.drivers !== "object"
  )
    return false;
  return model.rows.every((r) => {
    const d = a.drivers[r.symbol];
    return (
      d &&
      typeof d.reason === "string" &&
      !!d.reason.trim() &&
      Array.isArray(d.sources) &&
      d.sources.length > 0 &&
      d.sources.every((s) => {
        if (
          typeof s?.label !== "string" ||
          !s.label.trim() ||
          typeof s.url !== "string"
        )
          return false;
        try {
          const url = new URL(s.url);
          return url.protocol === "https:" && !url.username && !url.password;
        } catch {
          return false;
        }
      })
    );
  });
}
