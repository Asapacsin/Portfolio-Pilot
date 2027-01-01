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
  sp500?: number | null;
  nasdaq?: number | null;
  notes?: { cell: string; label: string; text: string }[];
}

export interface ReviewEntry {
  date: string;
  subject: string;
  action: string;
  reason: string;
  source: string;
  fee: number | null;
  fxCost: number | null;
  rule: string;
}

export interface PortfolioData {
  source: string;
  revision?: string;
  commentary?: Record<string, import("./commentary").YearComment>;
  stockPrices?: { date: string; prices: Record<string, number> }[];
  currency: string;
  positions: Position[];
  history: HistoryPoint[];
  warnings: string[];
  marketDate?: string | null;
  deposits?: { date: string; amount: number; note?: string }[];
  journal?: ReviewEntry[];
  allocations?: { date: string; weights: Record<string, number> }[];
  reviewIssues?: string[];
  performance?: { twr: number | null; moneyWeighted: number | null };
}

export interface StockRule {
  target: string;
  trimTo?: string;
  reviewAt?: string;
  ratio: string;
  ceiling: string;
  metric: "P/E" | "P/B";
}
export type Rules = Record<string, StockRule>;

export function trimTarget(position: Position, rule: StockRule) {
  return (
    rule.trimTo ?? (position.symbol.toUpperCase() === "CORE" ? "40" : "30")
  );
}

export function saleReview(rule: StockRule) {
  const level = numberInput(rule.reviewAt ?? "");
  const ratio = numberInput(rule.ratio);
  if (!rule.reviewAt?.trim()) return "No alert";
  if (!level || level < 0) return "Check level";
  if (!ratio || ratio < 0) return "Check ratio";
  return ratio >= level ? "Review now" : "Below level";
}

export function saleRuleError(position: Position, rule: StockRule) {
  const target = numberInput(trimTarget(position, rule));
  if (!target || target < 0 || target > 100)
    return "Enter a trim weight above 0% and up to 100%. Use Sell all to exit.";
  if (saleReview(rule) === "Check level")
    return "Enter a positive review level or leave it blank.";
  return "";
}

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

export function saleAccount(
  data: PortfolioData,
  inputs: MonthlyInputs,
  cash: string,
) {
  const usd = data.currency === "USD";
  const funds = funding({
    ...monthlyDefaults,
    usd: cash,
    minimum: usd ? inputs.minimum : "0",
    perShare: usd ? inputs.perShare : "0",
    extra: usd ? inputs.extra : "0",
  });
  if (funds.errors.length)
    return { error: "Check account cash and fee inputs." } as const;
  let total = funds.budget;
  for (const p of data.positions) {
    if (p.units === 0) continue;
    if (
      p.quoteCurrency ||
      !Number.isFinite(p.units) ||
      p.units < 0 ||
      !p.value ||
      p.value < 0 ||
      !Number.isFinite(p.value)
    )
      return {
        error:
          "Check all held units, prices and currencies before planning a sale.",
      } as const;
    total += p.value;
  }
  if (!Number.isSafeInteger(Math.round(total * 100)) || total <= 0)
    return { error: "Check portfolio value." } as const;
  return { total, cash: funds.budget, commission: funds.commission } as const;
}

export function previewSale(
  account: ReturnType<typeof saleAccount>,
  p: Position,
  action: "trim" | "all",
  targetText: string,
) {
  if (account.error !== undefined) return { error: account.error };
  const { total, commission } = account;
  const price = p.price;
  if (
    exclusion(p) ||
    !price ||
    price <= 0 ||
    !Number.isFinite(price) ||
    !(p.units > 0) ||
    !p.value ||
    Math.abs(p.value - price * p.units) > 0.005
  )
    return { error: "Check the selected holding and price." };
  let shares = p.units;
  if (action === "trim") {
    const target = numberInput(targetText);
    if (!target || target < 0 || target > 100)
      return {
        error: "Enter a weight above 0% and up to 100%. Use Sell all to exit.",
      };
    // Proceeds stay in the account. Only fees reduce the denominator.
    const fits = (n: number) =>
      (p.units - n) * price <= (target / 100) * (total - commission(n)) + 1e-9;
    if (fits(0))
      return { error: "Already at or below your target. No sale needed." };
    let low = 1,
      high = Math.ceil(p.units) - 1;
    if (!Number.isSafeInteger(high) || high < 1 || !fits(high))
      return {
        error:
          "A whole-share trim cannot reach this weight and keep a position. Raise the target or choose Sell all.",
      };
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (fits(mid)) high = mid;
      else low = mid + 1;
    }
    shares = low;
  }
  const gross = shares * price;
  const fee = commission(shares);
  if (fee >= gross)
    return { error: "Estimated fees would consume the sale proceeds." };
  const remaining = p.units - shares;
  return {
    shares,
    remaining,
    gross,
    fee,
    net: gross - fee,
    weight: (remaining * price) / (total - fee),
    oneFewerWeight:
      action === "trim" && shares > 1
        ? ((remaining + 1) * price) / (total - commission(shares - 1))
        : null,
  };
}

export type SaleChoice = "suggest" | "hold" | "trim" | "all" | "buy";
export type SaleChoices = Partial<Record<string, SaleChoice>>;

export function batchSales(
  account: ReturnType<typeof saleAccount>,
  positions: Position[],
  rules: Rules,
  choices: SaleChoices,
) {
  if (account.error !== undefined) return { error: account.error };
  const selected = positions.filter(
    (p) =>
      p.units > 0 &&
      !exclusion(p) &&
      Object.hasOwn(choices, p.id) &&
      choices[p.id] &&
      choices[p.id] !== "buy",
  );
  if (new Set(selected.map((p) => p.id)).size !== selected.length)
    return { error: "Check duplicate holdings before planning sales." };

  const { total, cash, commission } = account;
  function decide(p: Position, otherFees: number) {
    const choice = choices[p.id]!;
    const rule = rules[p.id];
    const target = trimTarget(p, rule);
    const hold = (reason: string) => ({
      stock: p,
      shares: 0,
      remaining: p.units,
      gross: 0,
      fee: 0,
      net: 0,
      oneFewerWeight: null,
      reason,
    });
    if (choice === "hold") return hold("You chose to hold.");
    let reason =
      choice === "all"
        ? "You chose a full exit."
        : "You chose a trim to " + target + "%.";
    if (choice === "suggest") {
      const issue = saleRuleError(p, rule);
      if (issue) return hold(issue);
      const status = saleReview(rule);
      if (status === "Check ratio")
        return hold("Check the current " + rule.metric + " before selling.");
      if (status === "Below level")
        return hold(rule.metric + " is below your review level.");
      reason =
        (status === "Review now"
          ? rule.metric + " reached your level. "
          : "Weight only. ") +
        "Above the " +
        target +
        "% target.";
    }
    const result = previewSale(
      { total: total - otherFees, cash, commission },
      p,
      choice === "all" ? "all" : "trim",
      target,
    );
    if (result.error !== undefined) return hold(result.error);
    return { stock: p, ...result, reason };
  }

  // Each preview prices its own commission. Recheck all targets against the
  // other orders' fees until every order uses the same final account value.
  let fees = selected.map(() => 0);
  for (let pass = 0; pass < selected.length + 32; pass++) {
    const feeCents = fees.reduce((sum, fee) => sum + fee, 0);
    const orders = selected.map((p, i) =>
      decide(p, (feeCents - fees[i]) / 100),
    );
    const next = orders.map((order) => Math.round(order.fee * 100));
    if (next.every((fee, i) => fee === fees[i])) {
      const fee = feeCents / 100;
      const gross = orders.reduce((sum, order) => sum + order.gross, 0);
      const net = gross - fee;
      const after = total - fee;
      const lines = orders.map((order) => ({
        ...order,
        before: order.stock.value! / total,
        weight: (order.stock.value! - order.gross) / after,
      }));
      return { lines, gross, fee, net, cashAfter: cash + net, after };
    }
    fees = next;
  }
  return {
    error:
      "The combined fees change which trims fit. Adjust a target or hold one of the selected stocks.",
  };
}

export function calculatePlan(
  data: PortfolioData,
  rules: Rules,
  budgetText: string,
  fractional: boolean,
  monthly?: MonthlyInputs,
  minimumAccount = 0,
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
    search(0, 0, 0, minimumAccount, 0);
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

export function tradeBatch(
  data: PortfolioData,
  rules: Rules,
  inputs: MonthlyInputs,
  choices: SaleChoices,
  includeBuys: boolean,
  selectedOnly = false,
) {
  const usd = data.currency === "USD";
  const funds = funding(usd ? inputs : { ...monthlyDefaults, usd: inputs.usd });
  if (funds.errors.length) return { error: funds.errors.join(" ") };
  const account = saleAccount(data, inputs, funds.budget.toFixed(2));
  if (account.error !== undefined) return { error: account.error };
  const sales = batchSales(account, data.positions, rules, choices);
  if ("error" in sales) return { error: sales.error };
  const selected = new Map(sales.lines.map((line) => [line.stock.id, line]));
  const buyRules = { ...rules };
  let minimumAccount = 0;
  const positions = data.positions.map((p) => {
    const sale = selected.get(p.id);
    if (!includeBuys || sale || (selectedOnly && choices[p.id] !== "buy"))
      buyRules[p.id] = { ...rules[p.id], target: "0" };
    if (!sale?.shares) return p;
    const value = sale.remaining * p.price!;
    // Reserve enough portfolio value that later buy fees cannot undo a trim.
    if (sale.remaining > 0)
      minimumAccount = Math.max(
        minimumAccount,
        (value * 100) / Number(trimTarget(p, rules[p.id])),
      );
    return { ...p, units: sale.remaining, value };
  });
  const proceeds = down(sales.net);
  const availableUSD = down((moneyInput(inputs.usd) ?? 0) + proceeds);
  const buys = calculatePlan(
    { ...data, positions },
    buyRules,
    availableUSD.toFixed(2),
    false,
    usd ? { ...inputs, usd: availableUSD.toFixed(2) } : undefined,
    minimumAccount,
  );
  if (buys.errors.length) return { error: buys.errors.join(" ") };
  const after = sales.after - buys.fees;
  const lines = data.positions.flatMap((p, index) => {
    const sale = selected.get(p.id);
    const buy = buys.lines[index];
    if (
      !sale &&
      (!includeBuys ||
        exclusion(p) ||
        (selectedOnly && choices[p.id] !== "buy") ||
        (!p.units && !buy.target))
    )
      return [];
    const sold = sale?.shares ?? 0;
    const remaining = p.units - sold + buy.shares;
    const rule = rules[p.id];
    const reason =
      sale?.reason ??
      (buy.shares
        ? rule.metric +
          " below " +
          rule.ceiling +
          ". Room under " +
          rule.target +
          "%."
        : buy.status);
    const alternative =
      sale?.oneFewerWeight != null
        ? ((remaining + 1) * p.price!) /
          (after + sale.fee - account.commission(sold - 1))
        : null;
    return [
      {
        stock: p,
        reason,
        sold,
        bought: buy.shares,
        remaining,
        amount: sale?.gross ?? buy.amount,
        fee: sale?.fee ?? buy.fee,
        before: (p.value ?? 0) / account.total,
        weight: ((p.value ?? 0) - (sale?.gross ?? 0) + buy.amount) / after,
        alternative,
      },
    ];
  });
  return {
    lines,
    sales,
    buys,
    after,
    fees: sales.fee + buys.fees,
    cashLeft: buys.cashLeft,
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
