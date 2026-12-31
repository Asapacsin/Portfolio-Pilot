export interface Position {
  id: string;
  symbol: string;
  name: string;
  theme: string;
  units: number;
  price: number | null;
  value: number | null;
  metric: "P/E" | "P/B";
  ratio: number | null;
  ceiling: number | null;
  quoteCurrency?: "KRW";
}

export interface HistoryPoint {
  date: string;
  value: number;
  flow: number | null;
  returnRate: number | null;
}

export interface PortfolioData {
  source: string;
  currency: string;
  positions: Position[];
  history: HistoryPoint[];
  warnings: string[];
  marketDate?: string | null;
  deposits?: { date: string; amount: number }[];
  performance?: { twr: number | null; moneyWeighted: number | null };
}

export interface StockRule {
  target: string;
  ratio: string;
  ceiling: string;
  metric: "P/E" | "P/B";
}
export type Rules = Record<string, StockRule>;

export function numberInput(value: string): number | null {
  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function moneyInput(value: string): number | null {
  const stripped = value.trim().replace(/^[$£€¥]\s*/, "");
  if (stripped.includes(",") && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(stripped))
    return null;
  return numberInput(stripped.replace(/,/g, ""));
}

export function exclusion(p: Position) {
  if (p.quoteCurrency) return "KRW watchlist";
  if (p.symbol.toUpperCase() === "INDEX" || p.theme === "Benchmark")
    return "Benchmark only";
  return "";
}

export function balancedTargets(positions: Position[], coreWeight = 40) {
  const active = positions.filter((p) => !exclusion(p));
  const priority = active.find((p) => p.symbol === "CORE");
  const others = active.filter((p) => p !== priority && p.units > 0);
  const rest = 10000 - (priority ? Math.round(coreWeight * 100) : 0);
  const targets: Record<string, string> = Object.fromEntries(
    positions.map((p) => [p.id, "0"]),
  );
  if (priority)
    targets[priority.id] = String(Math.round(coreWeight * 100) / 100);
  others.forEach((p, i) => {
    targets[p.id] = (
      (Math.floor(rest / others.length) + Number(i < rest % others.length)) /
      100
    ).toFixed(2);
  });
  return targets;
}

export function defaultRules(positions: Position[]): Rules {
  const targets = balancedTargets(positions);
  return Object.fromEntries(
    positions.map((p) => [
      p.id,
      {
        target: p.id.startsWith("workbook:") ? targets[p.id] : "",
        ratio: p.ratio?.toString() ?? "",
        ceiling: p.ceiling?.toString() ?? "",
        metric: p.metric,
      },
    ]),
  );
}

export interface PlanLine {
  id: string;
  currentWeight: number;
  target: number;
  amount: number;
  shares: number;
  fee: number;
  status: string;
}

export const monthlyDefaults = {
  pay: "",
  reserve: "0",
  usd: "",
  rate: "1",
  buffer: "2",
  minimum: "1",
  perShare: "0.01",
  extra: "0",
};
export type MonthlyInputs = typeof monthlyDefaults;
const up = (usd: number) => (usd === 0 ? 0 : Math.ceil(usd * 100 - 1e-8) / 100);
const down = (usd: number) => Math.floor(usd * 100 + 1e-8) / 100;

export function funding(inputs: MonthlyInputs) {
  const errors: string[] = [];
  function field(key: keyof MonthlyInputs, label: string, precision = 2) {
    const n = moneyInput(inputs[key]);
    if (
      n === null ||
      n < 0 ||
      n > 1e9 ||
      (inputs[key].trim().split(".")[1]?.length ?? 0) > precision
    ) {
      errors.push(`Check ${label} (nonnegative, up to ${precision} decimals).`);
      return 0;
    }
    return n;
  }
  const pay = inputs.pay.trim() ? field("pay", "Local limit") : 0;
  const usd = inputs.usd.trim() ? field("usd", "USD cash") : 0;
  const reserve = field("reserve", "money to keep");
  const rate = field("rate", "Local per USD", 6),
    buffer = field("buffer", "buffer");
  const minimum = field("minimum", "minimum commission"),
    perShare = field("perShare", "commission per share", 6),
    extra = field("extra", "other fees");
  if (rate < 0.01 || buffer > 100)
    errors.push(
      "Use an exchange rate of at least 0.01 and a buffer from 0 to 100%.",
    );
  if (reserve > pay) errors.push("Money to keep exceeds the amount available.");
  const available = down(Math.max(0, pay - reserve));
  const paddedRate = rate * (1 + buffer / 100);
  const budget = errors.length ? 0 : down(available / paddedRate + usd);
  function commission(shares: number) {
    return shares ? up(Math.max(minimum, perShare * shares) + extra) : 0;
  }
  function settlement(cost: number) {
    const convert = up(Math.max(0, cost - usd));
    const base = up(convert * rate);
    const required = up(convert * paddedRate);
    return {
      convert,
      base,
      required,
      margin: up(required - base),
      keep: down(available - required),
      remainingUSD: down(Math.max(0, usd - cost)),
      usedUSD: Math.min(usd, cost),
    };
  }
  return { errors, budget, commission, settlement, available, paddedRate };
}

export function calculatePlan(
  data: PortfolioData,
  rules: Rules,
  budgetText: string,
  fractional: boolean,
  monthly?: MonthlyInputs,
) {
  const funds = monthly ? funding(monthly) : null;
  const errors: string[] = [...(funds?.errors ?? [])];
  if (funds && data.currency !== "USD")
    errors.push("Monthly Local planning requires USD holdings.");
  const budget = funds?.budget ?? moneyInput(budgetText);
  if (budget === null || budget < 0)
    errors.push("Enter an available cash amount of zero or more.");
  const totalValue = data.positions.reduce((sum, p) => sum + (p.value ?? 0), 0);
  if (data.positions.length === 0)
    errors.push("Import holdings to calculate a plan.");
  if (
    data.positions.some(
      (p) =>
        p.value === null ||
        !Number.isFinite(p.value) ||
        p.value < 0 ||
        p.units < 0,
    )
  ) {
    errors.push(
      "Every holding needs a nonnegative value. This calculator supports long positions.",
    );
  }
  let totalTarget = 0;
  for (const p of data.positions) {
    if (exclusion(p)) continue;
    const target = numberInput(rules[p.id]?.target ?? "");
    if (target === null || target < 0 || target > 100) {
      errors.push(`Enter a target from 0 to 100% for ${p.symbol}.`);
    } else totalTarget += target;
  }
  if (totalTarget > 100 + 1e-9)
    errors.push(
      "Stock targets cannot exceed 100%. Reduce one or more targets.",
    );
  const gross = totalValue + (budget ?? 0);
  if (!Number.isSafeInteger(Math.round(gross * 100)))
    errors.push("Check holding values and available money.");
  const candidates = data.positions.map((p) => {
    const rule = rules[p.id];
    const target = exclusion(p) ? 0 : (numberInput(rule?.target ?? "") ?? 0);
    const ratio = numberInput(rule?.ratio ?? "");
    const ceiling = numberInput(rule?.ceiling ?? "");
    const gap = Math.max(0, (gross * target) / 100 - (p.value ?? 0));
    let status = "Eligible";
    if (exclusion(p)) status = exclusion(p);
    else if (target === 0) status = "No allocation";
    else if (gap < 0.005) status = "At or above target";
    else if (p.price === null || !Number.isFinite(p.price) || p.price <= 0)
      status = "Missing usable price";
    else if (ratio === null || ceiling === null || ratio <= 0 || ceiling <= 0)
      status = "Review valuation inputs";
    else if (ratio >= ceiling) status = `${rule!.metric} at or above ceiling`;
    return { p, target, gap, status };
  });
  const eligibleGap = candidates.reduce(
    (sum, c) => sum + (c.status === "Eligible" ? c.gap : 0),
    0,
  );
  const deployable =
    errors.length === 0 ? Math.min(budget ?? 0, eligibleGap) : 0;
  const basket = new Map<
    string,
    { shares: number; amount: number; fee: number }
  >();
  let orders = new Map(basket),
    fees = 0,
    best = 0,
    bestBalance = Infinity;
  let limited = false;
  if (funds && errors.length === 0) {
    // Maximize CORE first, then share value, then minimize squared target gaps.
    // Consider larger shortfalls first if the search reaches its work limit.
    const eligible = candidates
      .filter((c) => c.status === "Eligible" && c.gap + 1e-9 >= c.p.price!)
      .sort(
        (a, b) =>
          Number(b.p.symbol === "CORE") - Number(a.p.symbol === "CORE") ||
          b.gap - a.gap,
      );
    const { commission, budget: cap } = funds;
    let visits = 0;
    function search(
      index: number,
      invested: number,
      charges: number,
      minimumAssets: number,
      imbalance: number,
    ): void {
      if (++visits > 25000) {
        limited = true;
        return;
      }
      if (index === eligible.length) {
        if (invested > best || (invested === best && imbalance < bestBalance)) {
          best = invested;
          fees = charges;
          bestBalance = imbalance;
          orders = new Map(basket);
        }
        return;
      }
      const { p, target, gap } = eligible[index];
      const remaining = cap - invested - charges;
      const price = p.price!;
      let low = 0,
        high = Math.floor((Math.min(gap, remaining) + 1e-9) / price);
      if (!Number.isSafeInteger(high)) high = 0;
      // Binary search for the largest affordable integral order.
      while (low < high) {
        const n = low + Math.ceil((high - low) / 2);
        const fee = commission(n),
          amount = up(n * price);
        const net = gross - charges - fee;
        if (
          amount + fee <= remaining + 1e-9 &&
          net + 1e-9 >= minimumAssets &&
          (p.value ?? 0) + amount <= (net * target) / 100 + 1e-9
        )
          low = n;
        else high = n - 1;
      }
      // A later fee must never push an earlier purchase over its cap.
      const floor =
        p.symbol === "CORE" || index === eligible.length - 1 ? low : 0;
      for (let shares = low; shares >= floor && !limited; shares--) {
        const fee = commission(shares),
          amount = up(shares * price);
        basket.set(p.id, { shares, amount, fee });
        const required = shares
          ? (((p.value ?? 0) + amount) * 100) / target
          : 0;
        search(
          index + 1,
          up(invested + amount),
          up(charges + fee),
          Math.max(minimumAssets, required),
          imbalance + (gap - amount) ** 2,
        );
        basket.delete(p.id);
      }
    }
    search(0, 0, 0, 0, 0);
  }
  const totalAfterCash = gross - fees;
  const lines: PlanLine[] = candidates.map(({ p, target, gap, status }) => {
    const ideal =
      status === "Eligible" && eligibleGap > 0
        ? (deployable * gap) / eligibleGap
        : 0;
    // Round down so the displayed plan never spends more than the cash budget.
    const order = orders.get(p.id);
    const shares = funds
      ? (order?.shares ?? 0)
      : p.price && ideal > 0
        ? Math.floor((ideal / p.price) * (fractional ? 1e6 : 1) + 1e-9) /
          (fractional ? 1e6 : 1)
        : 0;
    const amount = order?.amount ?? shares * (p.price ?? 0);
    return {
      id: p.id,
      currentWeight: totalValue > 0 ? ((p.value ?? 0) / totalValue) * 100 : 0,
      target,
      shares,
      fee: order?.fee ?? 0,
      amount,
      status:
        status === "Eligible" && shares === 0
          ? funds
            ? "One share exceeds cash or target after fees"
            : "Cash below one share"
          : status,
    };
  });
  const sum = lines.reduce((sum, line) => sum + line.amount, 0);
  const spent = funds ? up(sum) : sum;
  const cost = funds ? up(spent + fees) : spent;
  const settlement = funds?.settlement(cost);
  if (settlement && (settlement.keep < 0 || cost > funds!.budget))
    errors.push(
      "The order total exceeds the cash limit. Check the amounts and conversion rate.",
    );
  return {
    errors,
    lines,
    totalValue,
    totalTarget,
    spent,
    fees,
    cost,
    funds,
    settlement,
    limited,
    cashLeft: funds
      ? down(funds.budget - cost)
      : Math.max(0, (budget ?? 0) - spent),
    budget,
    totalAfterCash,
  };
}

// A deposits-only log gives a monotone future-value equation with one root.
// Omit XIRR if timing is unknown or the snapshot totals disagree with the log.
function annualReturn(points: HistoryPoint[], log: PortfolioData["deposits"]) {
  if (!log?.length || points.length < 2) return null;
  const last = points.at(-1)!;
  const deposits = log.filter((d) => d.date <= last.date);
  if (
    !deposits.some((d) => d.date < last.date && d.amount > 0) ||
    deposits.some((d) => d.amount < 0 || d.date < points[0].date) ||
    points[0].value !== points[0].flow
  )
    return null;
  for (const [i, point] of points.entries()) {
    const subtotal = deposits.reduce(
      (sum, d) =>
        d.date <= point.date && (!i || d.date > points[i - 1].date)
          ? sum + d.amount
          : sum,
      0,
    );
    if (point.flow === null || Math.abs(subtotal - point.flow) > 0.005)
      return null;
  }
  function endValue(r: number) {
    return deposits.reduce(
      (sum, d) =>
        sum +
        d.amount *
          (1 + r) **
            ((Date.parse(last.date) - Date.parse(d.date)) / 31536000000),
      0,
    );
  }
  let low = -1,
    high = 1;
  while (high < 1e6 && endValue(high) < last.value) high *= 2;
  if (endValue(low) >= last.value || endValue(high) < last.value) return null;
  for (let i = 0; i < 90; i++) {
    const mid = (low + high) / 2;
    if (endValue(mid) < last.value) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export function historyEvaluation(
  points: HistoryPoint[],
  log?: PortfolioData["deposits"],
) {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const periods = sorted.slice(1).map((point, index) => ({
    ...point,
    startDate: sorted[index].date,
    // The workbook owns its Modified Dietz calculation and deposit timing.
    // A missing return stays missing rather than treating deposits as profit.
    gain:
      point.flow === null
        ? null
        : point.value - sorted[index].value - point.flow,
  }));
  const complete =
    periods.length > 0 &&
    periods.every((p) => p.returnRate !== null && p.returnRate > -1);
  const linkedReturn = complete
    ? periods.reduce((product, p) => product * (1 + p.returnRate!), 1) - 1
    : null;
  const flowComplete =
    periods.length > 0 && periods.every((p) => p.flow !== null);
  const gain = flowComplete
    ? periods.reduce((sum, p) => sum + p.gain!, 0)
    : null;
  const capital = gain === null ? null : sorted.at(-1)!.value - gain;
  const xirr = annualReturn(sorted, log);
  return { sorted, periods, linkedReturn, gain, capital, xirr };
}
