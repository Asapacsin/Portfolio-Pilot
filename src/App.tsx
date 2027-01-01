import { useEffect, useRef, useState } from "react";
import {
  calculatePlan,
  saleRuleError,
  balancedTargets,
  exclusion,
  monthlyDefaults,
  numberInput,
  type MonthlyInputs,
  defaultRules,
  historyEvaluation,
  type PortfolioData,
  type Rules,
  type SaleChoices,
  type StockRule,
} from "./model";
import { readWorkbook } from "./workbook";
import { SalePlanner } from "./SalePlanner";
import { ActivityReview, ReviewSelector, SnapshotNotes } from "./ReviewPanels";
import { reviewPeriod, refreshRules, type ReviewRange } from "./review";
import styles from "./styles.css";

export interface DashboardBridge {
  load?: () => Promise<PortfolioData>;
  refresh?: (revision: string) => Promise<PortfolioData | null>;
  readSettings: () => Promise<string | null>;
  saveSettings: (value: string) => Promise<void>;
}

const emptyData: PortfolioData = {
  source: "",
  currency: "USD",
  positions: [],
  history: [],
  warnings: [],
};
const tabs = ["Holdings", "Performance", "Strategy", "Buy & sell"] as const;
type Tab = (typeof tabs)[number];

type Terms = Pick<
  MonthlyInputs,
  "rate" | "buffer" | "perShare" | "minimum" | "extra"
>;
interface Settings {
  rules: Record<string, Rules>;
  terms: Record<string, Terms>;
}
function parseSettings(raw: string | null): Settings {
  const saved = JSON.parse(raw ?? "{}");
  const parsed: unknown = saved?.version === 2 ? saved.rules : saved;
  const terms = saved?.version === 2 ? saved.terms : {};
  if (!terms || typeof terms !== "object" || Array.isArray(terms))
    throw new Error("Invalid bank settings.");
  for (const item of Object.values(terms)) {
    if (
      !item ||
      typeof item !== "object" ||
      !["rate", "buffer", "perShare", "minimum", "extra"].every(
        (k) => typeof (item as Record<string, unknown>)[k] === "string",
      )
    )
      throw new Error("Invalid bank settings.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("Invalid saved settings.");
  for (const source of Object.values(parsed)) {
    if (!source || typeof source !== "object" || Array.isArray(source))
      throw new Error("Invalid saved strategy.");
    for (const rule of Object.values(source)) {
      if (!rule || typeof rule !== "object")
        throw new Error("Invalid saved stock rule.");
      const fields = rule as Record<string, unknown>;
      if (
        typeof fields.target !== "string" ||
        typeof fields.ratio !== "string" ||
        typeof fields.ceiling !== "string" ||
        (fields.trimTo !== undefined && typeof fields.trimTo !== "string") ||
        (fields.reviewAt !== undefined &&
          typeof fields.reviewAt !== "string") ||
        (fields.metric !== "P/E" && fields.metric !== "P/B")
      ) {
        throw new Error("Invalid saved stock rule.");
      }
    }
  }
  return { rules: parsed as Record<string, Rules>, terms };
}

export function App({ bridge }: { bridge: DashboardBridge }) {
  const [data, setData] = useState(emptyData);
  const [rules, setRules] = useState<Rules>({});
  const [sales, setSales] = useState<SaleChoices>({});
  const [includeBuys, setIncludeBuys] = useState(true);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [tab, setTab] = useState<Tab>("Strategy");
  const [range, setRange] = useState<ReviewRange>("All time");
  const [syncError, setSyncError] = useState(false);
  const [budget, setBudget] = useState("");
  const [monthly, setMonthly] = useState(true);
  const [inputs, setInputs] = useState(monthlyDefaults);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [fractional, setFractional] = useState(false);
  const [currencyConfirmed, setCurrencyConfirmed] = useState(false);
  const [calculated, setCalculated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const sourceGeneration = useRef(0);
  const settingsRef = useRef<Settings>({ rules: {}, terms: {} });
  const fileRef = useRef<HTMLInputElement>(null);

  function adopt(next: PortfolioData, stored: Settings, automatic = false) {
    setSales({});
    setIncludeBuys(true);
    setSelectedOnly(false);
    setRange("All time");
    setSyncError(false);
    setData(next);
    setMonthly(
      next.currency === "USD" && next.source !== "Wealthfolio accounts",
    );
    setPrices({});
    const terms = stored.terms[next.source];
    setInputs(
      terms
        ? {
            ...monthlyDefaults,
            rate: terms.rate,
            minimum: terms.minimum,
            perShare: terms.perShare,
            buffer: terms.buffer,
            extra: terms.extra,
          }
        : monthlyDefaults,
    );
    setBudget("");
    const defaults = defaultRules(next.positions);
    const previous = stored.rules[next.source] ?? {};
    setRules(
      Object.fromEntries(
        Object.entries(defaults).map(([id, rule]) => [
          id,
          previous[id]
            ? {
                ...previous[id],
                ratio:
                  previous[id].metric === rule.metric &&
                  id.startsWith("workbook:")
                    ? rule.ratio
                    : previous[id].ratio,
              }
            : rule,
        ]),
      ),
    );
    setCurrencyConfirmed(
      automatic &&
        (next.source === "Fictional demo" ||
          next.source === "Wealthfolio accounts"),
    );
    setCalculated(false);
  }

  useEffect(() => {
    let active = true;
    setBusy(true);
    void (async () => {
      let stored: Settings = { rules: {}, terms: {} };
      try {
        stored = parseSettings(await bridge.readSettings());
      } catch {
        if (active)
          setMessage(
            "Saved settings could not be loaded. Review the strategy inputs before calculating.",
          );
      }
      if (!active) return;
      settingsRef.current = stored;
      try {
        if (bridge.load) {
          const next = await bridge.load();
          if (active) adopt(next, stored, true);
        }
      } catch (cause) {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Portfolio could not be loaded. You can open an Excel workbook.",
          );
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [bridge]);

  // A manually opened file has no server revision, even with the same name.
  useEffect(() => {
    const { revision } = data;
    const refresh = bridge.refresh;
    if (!refresh || !revision || busy || tab !== "Performance") return;
    let active = true,
      pending = false;
    const generation = sourceGeneration.current;
    const check = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const next = await refresh(revision);
        if (!active || generation !== sourceGeneration.current) return;
        setSyncError(false);
        if (!next) return;
        const saved = settingsRef.current.rules[next.source] ?? {};
        setRules((current) => refreshRules(data, next, current, saved));
        setSales({});
        setData({ ...next, currency: data.currency });
        setCalculated(false);
        setMessage(
          "Excel updated. Review and holdings refreshed. Check any manual strategy overrides before trading.",
        );
      } catch {
        if (active) setSyncError(true);
      } finally {
        pending = false;
      }
    };
    void check();
    const timer = window.setInterval(check, 10000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [bridge, busy, data, tab]);

  async function importFile(file: File) {
    const generation = ++sourceGeneration.current;
    setBusy(true);
    setError("");
    try {
      if (file.size > 20 * 1024 * 1024)
        throw new Error("Choose an Excel workbook smaller than 20 MB.");
      const next = await readWorkbook(await file.arrayBuffer(), file.name);
      if (generation === sourceGeneration.current) {
        adopt(next, settingsRef.current);
        setMessage(
          "Workbook loaded. Review reporting currency and strategy inputs.",
        );
      }
    } catch (cause) {
      if (generation === sourceGeneration.current)
        setError(
          cause instanceof Error ? cause.message : "Workbook import failed.",
        );
    } finally {
      if (generation === sourceGeneration.current) setBusy(false);
    }
  }

  function updateRule(id: string, patch: Partial<StockRule>) {
    setRules((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
    setCalculated(false);
    setMessage("");
  }

  async function saveStrategy() {
    for (const p of data.positions) {
      if (exclusion(p) || !p.units) continue;
      const issue = saleRuleError(p, rules[p.id]);
      if (issue) {
        setError(`Buy & sell · ${p.symbol} · ${issue}`);
        return;
      }
    }
    const { rate, minimum, perShare, buffer, extra } = inputs;
    const check = calculatePlan(
      data,
      rules,
      "0",
      false,
      monthly
        ? {
            ...monthlyDefaults,
            pay: "0",
            rate,
            minimum,
            perShare,
            buffer,
            extra,
          }
        : undefined,
    );
    if (check.errors.length) {
      setError(check.errors.join(" "));
      return;
    }
    setError("");
    setBusy(true);
    const saved = settingsRef.current;
    const next = {
      version: 2,
      rules: { ...saved.rules, [data.source]: rules },
      terms: {
        ...saved.terms,
        [data.source]: { rate, minimum, perShare, buffer, extra },
      },
    };
    try {
      await bridge.saveSettings(JSON.stringify(next));
      settingsRef.current = next;
      setMessage(
        "Strategy saved. Reopen your workbook to refresh prices and matching ratios.",
      );
    } catch {
      setError(
        "Strategy could not be saved. Your edits are still on this page.",
      );
    } finally {
      setBusy(false);
    }
  }

  const money = (value: number | null) =>
    value === null
      ? "—"
      : new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: data.currency,
          maximumFractionDigits: 2,
        }).format(value);
  const percent = (value: number | null) =>
    value === null
      ? "—"
      : new Intl.NumberFormat(undefined, {
          style: "percent",
          maximumFractionDigits: 2,
        }).format(value);
  const quantity = (value: number) =>
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(
      value,
    );
  const localAmount = (n: number) =>
    "Local " +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const planningData = {
    ...data,
    positions: data.positions.map((p) => {
      if (!prices[p.id]?.trim() || exclusion(p)) return p;
      const price = numberInput(prices[p.id]);
      return {
        ...p,
        price,
        value: price && price > 0 ? price * p.units : null,
      };
    }),
  };
  const plan = calculatePlan(
    planningData,
    rules,
    budget,
    fractional,
    monthly ? inputs : undefined,
  );
  const settlement = plan.settlement;
  const overall = historyEvaluation(data.history, data.deposits);
  const reviewing =
    tab === "Performance" && data.source !== "Wealthfolio accounts";
  const period = reviewPeriod(overall.sorted, reviewing ? range : "All time");
  const history = reviewing && range !== "All time" ? period : overall;
  const total = data.positions.every((p) => p.value !== null)
    ? data.positions.reduce((s, p) => s + p.value!, 0)
    : null;
  const byId = new Map(plan.lines.map((line) => [line.id, line]));
  const latest = history.sorted.at(-1);
  const held = data.positions.filter((p) => p.units > 0);
  const topTwo = held
    .map((p) => p.value ?? 0)
    .sort((a, b) => b - a)
    .slice(0, 2)
    .reduce((s, v) => s + v, 0);

  function balance() {
    const coreWeight = data.positions.find((p) => p.symbol === "CORE");
    const weight = coreWeight ? numberInput(rules[coreWeight.id].target) : 40;
    const targets = balancedTargets(
      data.positions,
      weight !== null && weight >= 0 && weight <= 100 ? weight : 40,
    );
    setRules(
      Object.fromEntries(
        data.positions.map((p) => [
          p.id,
          { ...rules[p.id], target: targets[p.id] },
        ]),
      ),
    );
    setCalculated(false);
    setMessage("");
  }

  function useCurrentWeights() {
    if (!total || plan.totalValue <= 0) return;
    let assigned = 0;
    const eligibleTotal = planningData.positions.reduce(
      (sum, p) => sum + (exclusion(p) ? 0 : (p.value ?? 0)),
      0,
    );
    if (!eligibleTotal) return;
    const finalHolding = planningData.positions
      .filter((p) => (p.value ?? 0) > 0 && !exclusion(p))
      .at(-1)?.id;
    const next = { ...rules };
    planningData.positions.forEach((p) => {
      const target = exclusion(p)
        ? 0
        : p.id === finalHolding
          ? Math.max(0, Math.round((100 - assigned) * 100) / 100)
          : Math.floor(((p.value ?? 0) / eligibleTotal) * 10000) / 100;
      assigned += target;
      next[p.id] = { ...next[p.id], target: target.toFixed(2) };
    });
    setRules(next);
    setCalculated(false);
  }

  function exportPlan() {
    const rows = [
      [
        "Ticker",
        "Metric",
        "Current ratio",
        "Ceiling",
        "Target %",
        `Amount (${data.currency})`,
        "Estimated shares",
        "Price",
        "Fee",
        "Cost with fees",
        "With cash %",
        "Stocks only %",
        "Decision",
      ],
      ...planningData.positions.map((p) => {
        const line = byId.get(p.id)!;
        const rule = rules[p.id];
        return [
          p.symbol,
          rule.metric,
          rule.ratio,
          rule.ceiling,
          String(line.target),
          line.amount.toFixed(6),
          line.shares.toString(),
          p.quoteCurrency ? "" : String(p.price ?? ""),
          line.fee.toFixed(2),
          (line.amount + line.fee).toFixed(2),
          plan.totalAfterCash > 0
            ? (
                (((p.value ?? 0) + line.amount) * 100) /
                plan.totalAfterCash
              ).toFixed(2)
            : "",
          plan.totalValue + plan.spent > 0
            ? (
                (((p.value ?? 0) + line.amount) * 100) /
                (plan.totalValue + plan.spent)
              ).toFixed(2)
            : "",
          line.status,
        ];
      }),
      [
        "Remaining buying power",
        "",
        "",
        "",
        "",
        plan.cashLeft.toFixed(6),
        "",
        "",
      ],
      ...(settlement
        ? [
            ["Market snapshot", data.marketDate ?? "unknown"],
            ["Monthly cap Local", inputs.pay],
            ["Protected Local", inputs.reserve],
            ["USD available", inputs.usd],
            ["Local per USD", inputs.rate],
            ["Buffer %", inputs.buffer],
            ["Order cost USD", plan.cost.toFixed(2)],
            ["USD to buy", settlement.convert.toFixed(2)],
            ["Total Local including buffer", settlement.required.toFixed(2)],
            ["Unallocated Local", settlement.keep.toFixed(2)],
            ["USD remaining", settlement.remainingUSD.toFixed(2)],
          ]
        : []),
    ];
    // Prefix spreadsheet control characters in user-provided labels.
    const csv = rows
      .map((row) =>
        row
          .map((value) => {
            const safe = /^[=+@\-\t\r]/.test(value) ? `'${value}` : value;
            return `"${safe.replace(/"/g, '""')}"`;
          })
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `purchase-plan-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div
      className="strategy-dashboard"
      dir={document.documentElement.dir || "ltr"}
    >
      <style>{styles}</style>
      <aside className="side">
        <div className="brand">
          <span className="brand-mark">↗</span> Portfolio
        </div>
        <p className="side-caption">YOUR INVESTMENT WORKSPACE</p>
        <nav aria-label="Portfolio views">
          {tabs.map((item, index) => (
            <button
              key={item}
              aria-current={tab === item ? "page" : undefined}
              className={tab === item ? "nav active" : "nav"}
              onClick={() => setTab(item)}
            >
              <span aria-hidden="true">{["◫", "↗", "◎", "↘"][index]}</span>
              {item}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <strong>Your buy rule</strong>
          <p>Buy only below your P/E or P/B ceiling.</p>
          <span className="local-dot" /> Local portfolio data
        </div>
      </aside>
      <main>
        <header>
          <div>
            <p className="eyebrow">PORTFOLIO WORKSPACE</p>
            <h1>
              {tab === "Strategy"
                ? "Monthly purchase plan"
                : tab === "Buy & sell"
                  ? "Plan your trades"
                  : tab === "Performance"
                    ? "Your investment history"
                    : "Your portfolio at a glance"}
            </h1>
            <p className="subtitle">
              {data.source
                ? `${data.source} · Saved prices${data.marketDate ? " · " + data.marketDate : ""} · No live quotes`
                : "Open your Excel portfolio to get started."}
            </p>
          </div>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            Open Excel
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx"
            hidden
            aria-label="Open Excel portfolio"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void importFile(file);
              event.currentTarget.value = "";
            }}
          />
        </header>
        {busy && (
          <div role="status" className="notice">
            Loading…
          </div>
        )}
        {error && (
          <div role="alert" className="notice error">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="notice">
            {message}
          </div>
        )}
        {!busy && data.positions.length === 0 && (
          <section className="empty">
            <h2>Your portfolio starts here</h2>
            <p>
              Open a compatible Excel workbook to view holdings and recorded
              history.
            </p>
            <button className="button" onClick={() => fileRef.current?.click()}>
              Choose workbook
            </button>
          </section>
        )}
        {data.positions.length > 0 && (
          <>
            <div className="source-settings">
              <label>
                Reporting currency{" "}
                <select
                  aria-label="Reporting currency"
                  value={data.currency}
                  onChange={(event) => {
                    setData({ ...data, currency: event.target.value });
                    setSales({});
                    setMonthly(event.target.value === "USD");
                    setCurrencyConfirmed(false);
                    setCalculated(false);
                  }}
                >
                  {[
                    "USD",
                    "SGD",
                    "MYR",
                    "HKD",
                    "TWD",
                    "JPY",
                    "KRW",
                    "EUR",
                    "GBP",
                  ].map((code) => (
                    <option key={code}>{code}</option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={currencyConfirmed}
                  onChange={(event) => {
                    setCurrencyConfirmed(event.target.checked);
                    setCalculated(false);
                  }}
                />
                Use this currency for holdings and history
              </label>
            </div>
            {tab === "Buy & sell" && (
              <SalePlanner
                choices={sales}
                setChoices={setSales}
                includeBuys={includeBuys}
                setIncludeBuys={setIncludeBuys}
                selectedOnly={selectedOnly}
                setSelectedOnly={setSelectedOnly}
                setInputs={setInputs}
                localAmount={localAmount}
                key={sourceGeneration.current + data.currency}
                data={planningData}
                rules={rules}
                inputs={inputs}
                updateRule={updateRule}
                save={saveStrategy}
                busy={busy}
                confirmed={currencyConfirmed}
                money={money}
                percent={percent}
                quantity={quantity}
                editStrategy={() => setTab("Strategy")}
                overrides={prices}
                setPrice={(id, value) => {
                  setPrices({ ...prices, [id]: value });
                  setCalculated(false);
                }}
                savedPositions={data.positions}
              />
            )}
            {tab === "Holdings" && (
              <>
                <div className="stats">
                  <Stat label="Listed stock value" value={money(total)} />
                  <Stat label="Active holdings" value={String(held.length)} />
                  <Stat
                    label="Top two holdings"
                    value={total ? percent(topTwo / total) : "—"}
                  />
                  <Stat
                    label="Latest history snapshot"
                    value={latest?.date ?? "—"}
                  />
                </div>
                <section className="panel">
                  <div className="panel-title">
                    <h2>Current holdings</h2>
                    <button
                      className="text-button"
                      onClick={() => setTab("Strategy")}
                    >
                      Plan a contribution →
                    </button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Holding</th>
                          <th>Theme</th>
                          <th>Units</th>
                          <th>Saved price</th>
                          <th>Value</th>
                          <th>Weight</th>
                          <th>Valuation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.positions.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.symbol}</strong>
                              <small>{p.name}</small>
                            </td>
                            <td>{p.theme || "—"}</td>
                            <td>{quantity(p.units)}</td>
                            <td>
                              {p.quoteCurrency
                                ? "KRW " + (p.price?.toLocaleString() ?? "—")
                                : money(p.price)}
                            </td>
                            <td>{money(p.value)}</td>
                            <td>
                              {total && p.value !== null
                                ? percent(p.value / total)
                                : "—"}
                            </td>
                            <td>
                              {p.ratio === null
                                ? "—"
                                : `${p.ratio.toFixed(2)}× ${p.metric}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                <section className="panel">
                  <h2>Allocation by theme</h2>
                  {[...new Set(held.map((p) => p.theme || "Other"))].map(
                    (theme, index) => {
                      const value = data.positions
                        .filter((p) => (p.theme || "Other") === theme)
                        .reduce((sum, p) => sum + (p.value ?? 0), 0);
                      return (
                        <div className="theme-row" key={theme}>
                          <span>{theme}</span>
                          <div className="bar-track">
                            <div
                              className={`bar color-${index % 4}`}
                              style={{
                                width: `${total ? (value / total) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          <strong>
                            {total ? percent(value / total) : "—"}
                          </strong>
                        </div>
                      );
                    },
                  )}
                </section>
              </>
            )}
            {tab === "Performance" && (
              <>
                {reviewing && (
                  <>
                    <p className="muted">
                      {data.revision
                        ? "Linked Excel file · Checks for saved changes every 10 seconds while this view is open."
                        : "Excel snapshot · Reopen the file to see saved changes."}
                    </p>
                    {syncError && (
                      <div role="alert" className="notice error">
                        Excel could not refresh. Showing the last loaded
                        version. Check the file and local server.
                      </div>
                    )}
                    {data.reviewIssues?.map((issue) => (
                      <div key={issue} role="alert" className="notice error">
                        {issue}
                      </div>
                    ))}
                    <ReviewSelector
                      data={data}
                      points={overall.sorted}
                      period={period}
                      range={range}
                      select={setRange}
                      money={money}
                      percent={percent}
                    />
                  </>
                )}
                {(!reviewing || period.measured) && (
                  <div className="stats">
                    <Stat
                      label="Closing account value"
                      value={money(latest?.value ?? null)}
                    />
                    <Stat
                      label="Gain after recorded cash flows"
                      value={money(history.gain)}
                    />
                    <Stat
                      label={
                        data.performance
                          ? "Time-weighted return"
                          : "Linked Modified Dietz return"
                      }
                      value={percent(
                        data.performance?.twr ?? history.linkedReturn,
                      )}
                    />
                    <Stat
                      label={
                        data.performance
                          ? "Money-weighted return"
                          : "Net external flows"
                      }
                      value={
                        data.performance
                          ? percent(data.performance.moneyWeighted)
                          : money(period.net)
                      }
                    />
                  </div>
                )}
                {reviewing && (
                  <ActivityReview
                    data={data}
                    period={period}
                    money={money}
                    percent={percent}
                  />
                )}
                {history.sorted.length > 0 ? (
                  <>
                    {!data.performance &&
                      range === "All time" &&
                      history.capital !== null && (
                        <section className="panel">
                          <h2>What your money earned</h2>
                          <div className="stats compact">
                            <Stat
                              label="Opening value + net flows"
                              value={money(history.capital)}
                            />
                            <Stat
                              label="Gain ÷ contributed capital"
                              value={
                                history.capital > 0 && history.gain !== null
                                  ? percent(history.gain / history.capital)
                                  : "—"
                              }
                            />
                            <Stat
                              label="Annualized return · XIRR"
                              value={percent(history.xirr)}
                            />
                          </div>
                          <p className="muted">
                            XIRR uses actual deposit dates. It appears when the
                            deposit log reconciles with every snapshot and has
                            no withdrawals. The linked return compounds period
                            returns to reduce the impact of deposits.
                          </p>
                        </section>
                      )}
                    {history.sorted.length > 1 && (
                      <section className="panel">
                        <div className="panel-title">
                          <h2>Account value over time</h2>
                          <span className="muted">
                            Includes deposits and withdrawals
                          </span>
                        </div>
                        <HistoryChart points={history.sorted} money={money} />
                      </section>
                    )}
                    <section className="panel">
                      <h2>Recorded snapshots</h2>
                      {!data.performance && (
                        <p className="muted">
                          To add a month, insert a row after the last snapshot
                          in Asset History. Enter date, account value including
                          cash, and net external flows in A–C. Use 0 for no
                          flows. Add each deposit or withdrawal to the dated
                          external cash flow log, then save.
                        </p>
                      )}
                      <p className="muted">
                        {data.performance
                          ? "Returns use Wealthfolio’s performance engine."
                          : "Modified Dietz uses dated external flows where available, otherwise the saved period return. Compounding these estimates gives the linked return."}
                      </p>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Account value</th>
                              <th>External cash flow</th>
                              <th>Period gain</th>
                              <th>Period return</th>
                              {reviewing && <th>Reasons &amp; sources</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {history.sorted.map((point, i) => (
                              <tr key={point.date}>
                                <td>{point.date}</td>
                                <td>{money(point.value)}</td>
                                <td>
                                  {i === 0 && reviewing && range !== "All time"
                                    ? "Opening balance"
                                    : money(point.flow)}
                                </td>
                                <td>
                                  {money(history.periods[i - 1]?.gain ?? null)}
                                </td>
                                <td>{percent(i ? point.returnRate : null)}</td>
                                {reviewing && (
                                  <td>
                                    <SnapshotNotes point={point} />
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </>
                ) : overall.sorted.length === 0 ? (
                  <section className="panel empty">
                    <h2>History is unavailable</h2>
                    <p>
                      Add dated account values and cash flows to Asset History,
                      then reopen the saved workbook.
                    </p>
                  </section>
                ) : null}
              </>
            )}
            {tab === "Strategy" && (
              <>
                {data.currency === "USD" && (
                  <div className="strategy-controls modes">
                    <button
                      className={monthly ? "button" : "button secondary"}
                      onClick={() => {
                        setMonthly(true);
                        setCalculated(false);
                      }}
                    >
                      Local + USD
                    </button>
                    <button
                      className={!monthly ? "button" : "button secondary"}
                      onClick={() => {
                        setMonthly(false);
                        setCalculated(false);
                      }}
                    >
                      Direct cash simulation
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => setTab("Buy & sell")}
                    >
                      Include sales
                    </button>
                  </div>
                )}
                {monthly ? (
                  <section className="panel payday">
                    <h2>How much can you invest this month?</h2>
                    <p className="muted">
                      Enter either amount or both. Existing USD goes first. Only
                      the shortfall needs conversion.
                    </p>
                    <div className="budget-row">
                      <label>
                        Salary available to convert
                        <span className="cash-input">
                          <span>Local</span>
                          <input
                            aria-label="Monthly limit Local"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={inputs.pay}
                            onChange={(e) =>
                              setInputs({ ...inputs, pay: e.target.value })
                            }
                          />
                        </span>
                      </label>
                      <label>
                        Cash already in your account
                        <span className="cash-input">
                          <span>USD</span>
                          <input
                            aria-label="Available cash USD"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={inputs.usd}
                            onChange={(e) =>
                              setInputs({ ...inputs, usd: e.target.value })
                            }
                          />
                        </span>
                      </label>
                      <div>
                        Buying power after FX buffer
                        <strong>
                          {plan.funds?.errors.length ? "—" : money(plan.budget)}
                        </strong>
                      </div>
                    </div>
                    <details>
                      <summary>
                        Exchange and fee estimates · {inputs.rate} Local/USD ·{" "}
                        {inputs.buffer}% buffer ·{" "}
                        {money(numberInput(inputs.minimum))} minimum fee{" "}
                        {Number(inputs.reserve) > 0
                          ? "· " + inputs.reserve + " Local protected"
                          : ""}
                      </summary>
                      <div className="fields">
                        {(
                          [
                            "reserve",
                            "rate",
                            "buffer",
                            "minimum",
                            "perShare",
                            "extra",
                          ] as const
                        ).map((field) => fundingField(field))}
                      </div>
                      <p className="muted">
                        Enter your own exchange rate and commission schedule.
                        The demo rates and fees are illustrative.
                      </p>
                    </details>
                    <p className="muted">
                      CORE first up to its target, then other eligible stocks.
                      Targets include unspent investment cash. No orders are
                      sent.
                    </p>
                    {!inputs.pay && !inputs.usd && (
                      <p className="muted">
                        Update Excel and reopen here each month. Enter a budget
                        above to see share counts and the amount to exchange.
                      </p>
                    )}
                  </section>
                ) : (
                  <section className="contribution">
                    <div>
                      <h2>Available money</h2>
                      <p>Proportional allocation without fees or FX.</p>
                    </div>
                    <label className="cash-input">
                      <span>{data.currency}</span>
                      <input
                        aria-label="Available money"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={budget}
                        onChange={(event) => {
                          setBudget(event.target.value);
                          setCalculated(false);
                        }}
                      />
                    </label>
                    <button
                      className="button"
                      disabled={busy || !currencyConfirmed}
                      onClick={() => setCalculated(true)}
                    >
                      Calculate decision <span aria-hidden="true">→</span>
                    </button>
                  </section>
                )}
                {results()}
                <section className="panel">
                  <div className="panel-title">
                    <div>
                      <h2>Your allocation strategy</h2>
                      <p className="muted">
                        Only positive ratios strictly below the ceiling qualify.
                        Price overrides apply to this session only.
                      </p>
                    </div>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => void saveStrategy()}
                    >
                      Save strategy
                    </button>
                  </div>
                  <div className="strategy-controls">
                    <button className="text-button" onClick={balance}>
                      Balance others around CORE
                    </button>
                    <button className="text-button" onClick={useCurrentWeights}>
                      Use current weights as targets
                    </button>
                    {!monthly && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={fractional}
                          onChange={(event) => {
                            setFractional(event.target.checked);
                            setCalculated(false);
                          }}
                        />
                        Allow fractional shares
                      </label>
                    )}
                    <span
                      className={
                        Math.abs(plan.totalTarget - 100) < 0.0001
                          ? "badge good"
                          : "badge"
                      }
                    >
                      Targets {plan.totalTarget.toFixed(2)}% / 100%
                    </span>
                  </div>
                  <div className="table-wrap">
                    <table className="rules">
                      <thead>
                        <tr>
                          <th>Holding</th>
                          <th>Current weight</th>
                          <th>Target %</th>
                          <th>Price ({data.currency})</th>
                          <th>Metric</th>
                          <th>Current ratio</th>
                          <th>Buy below</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.positions.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.symbol}</strong>
                              <small>{exclusion(p) || p.theme}</small>
                            </td>
                            <td>
                              {percent(
                                (byId.get(p.id)?.currentWeight ?? 0) / 100,
                              )}
                            </td>
                            <td>
                              <input
                                aria-label={`${p.symbol} target percent`}
                                inputMode="decimal"
                                disabled={!!exclusion(p)}
                                value={
                                  exclusion(p)
                                    ? "0"
                                    : (rules[p.id]?.target ?? "")
                                }
                                placeholder="Set target"
                                onChange={(event) =>
                                  updateRule(p.id, {
                                    target: event.target.value,
                                  })
                                }
                              />
                            </td>
                            <td>
                              {exclusion(p) ? (
                                "—"
                              ) : (
                                <input
                                  aria-label={`${p.symbol} price`}
                                  inputMode="decimal"
                                  placeholder={
                                    p.price?.toString() ?? "Required"
                                  }
                                  value={prices[p.id] ?? ""}
                                  onChange={(e) => {
                                    setPrices({
                                      ...prices,
                                      [p.id]: e.target.value,
                                    });
                                    setCalculated(false);
                                  }}
                                />
                              )}
                            </td>
                            <td>
                              <select
                                disabled={!!exclusion(p)}
                                aria-label={`${p.symbol} valuation metric`}
                                value={rules[p.id]?.metric ?? p.metric}
                                onChange={(event) =>
                                  updateRule(p.id, {
                                    metric: event.target
                                      .value as StockRule["metric"],
                                    ratio: "",
                                    ceiling: "",
                                    reviewAt: "",
                                  })
                                }
                              >
                                <option>P/E</option>
                                <option>P/B</option>
                              </select>
                            </td>
                            <td>
                              <input
                                aria-label={`${p.symbol} current ratio`}
                                disabled={!!exclusion(p)}
                                inputMode="decimal"
                                value={rules[p.id]?.ratio ?? ""}
                                placeholder="Required"
                                onChange={(event) =>
                                  updateRule(p.id, {
                                    ratio: event.target.value,
                                  })
                                }
                              />
                            </td>
                            <td>
                              <input
                                aria-label={`${p.symbol} valuation ceiling`}
                                disabled={!!exclusion(p)}
                                inputMode="decimal"
                                value={rules[p.id]?.ceiling ?? ""}
                                placeholder={exclusion(p) ? "—" : "Required"}
                                onChange={(event) =>
                                  updateRule(p.id, {
                                    ceiling: event.target.value,
                                  })
                                }
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="footnote">
                    Targets apply to stocks plus available cash after fees. A
                    total below 100% leaves part unassigned. Balancing splits
                    the remainder equally across other active holdings. Zero
                    targets stay on watch. Update prices and valuation ratios
                    together.
                  </p>
                </section>
              </>
            )}
            <footer>
              {data.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </footer>
          </>
        )}
      </main>
    </div>
  );

  function fundingField(key: keyof MonthlyInputs) {
    const labels = {
      pay: "Monthly limit",
      reserve: "Keep aside · Local",
      usd: "Available cash · USD",
      rate: "Local per USD",
      buffer: "FX buffer %",
      minimum: "Minimum per order · USD",
      perShare: "Per share · USD",
      extra: "Other fees per order · USD",
    };
    return (
      <label key={key}>
        {labels[key]}
        <input
          inputMode="decimal"
          value={inputs[key]}
          onChange={(e) => {
            setInputs({ ...inputs, [key]: e.target.value });
            setMessage("");
          }}
        />
      </label>
    );
  }
  function results() {
    const ready =
      currencyConfirmed &&
      (monthly ? !!(inputs.pay.trim() || inputs.usd.trim()) : calculated);
    return (
      <>
        {!currencyConfirmed && (
          <p className="notice">
            Confirm the reporting currency above to enable calculation.
          </p>
        )}
        {ready && plan.errors.length > 0 && (
          <div className="notice error" role="alert">
            <strong>Complete your inputs</strong>
            <ul>
              {plan.errors.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {ready && plan.errors.length === 0 && (
          <section className="panel result" aria-live="polite">
            <div className="panel-title">
              <h2>
                {plan.spent
                  ? "Plan for " +
                    plan.lines
                      .filter((l) => l.shares > 0)
                      .map(
                        (l) =>
                          quantity(l.shares) +
                          " × " +
                          data.positions.find((p) => p.id === l.id)!.symbol,
                      )
                      .join("  ·  ")
                  : "Keep this month’s cash"}
              </h2>
              <button className="button secondary" onClick={exportPlan}>
                Export CSV
              </button>
            </div>
            {settlement && (
              <div className="settle">
                <div>
                  <span>Buy USD</span>
                  <strong>{money(settlement.convert)}</strong>
                </div>
                <div>
                  <span>Allow including buffer</span>
                  <strong>{localAmount(settlement.required)}</strong>
                </div>
                <div>
                  <span>Unallocated Local</span>
                  <strong>{localAmount(settlement.keep)}</strong>
                </div>
                <div>
                  <span>USD left in account</span>
                  <strong>{money(settlement.remainingUSD)}</strong>
                </div>
              </div>
            )}
            {settlement && (
              <p>
                Orders total <strong>{money(plan.cost)}</strong> including{" "}
                {money(plan.fees)} in fees. Use {money(settlement.usedUSD)} of
                existing USD.{" "}
                {settlement.convert ? (
                  <>
                    Exchange approximately {localAmount(settlement.base)} for{" "}
                    {money(settlement.convert)} and keep{" "}
                    {localAmount(settlement.margin)} as a cushion.
                  </>
                ) : (
                  "No conversion needed."
                )}
              </p>
            )}
            {plan.limited && (
              <p className="notice">
                Search limit reached. Another combination might invest more.
              </p>
            )}
            {!monthly && (
              <div className="stats compact">
                <Stat label="Available" value={money(plan.budget)} />
                <Stat label="Planned purchases" value={money(plan.spent)} />
                <Stat label="Cash remaining" value={money(plan.cashLeft)} />
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Holding</th>
                    <th>Decision</th>
                    <th>Price</th>
                    <th>Amount</th>
                    {monthly && <th>Fee</th>}
                    <th>Estimated shares</th>
                    <th>With cash</th>
                    <th>Stocks only</th>
                  </tr>
                </thead>
                <tbody>
                  {planningData.positions.map((p) => {
                    const line = byId.get(p.id)!;
                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.symbol}</strong>
                        </td>
                        <td>
                          <span
                            className={line.amount > 0 ? "badge good" : "badge"}
                          >
                            {line.amount > 0 ? "Buy" : "Skip"}
                          </span>
                          <small>{line.status}</small>
                        </td>
                        <td>{p.quoteCurrency ? "—" : money(p.price)}</td>
                        <td>{money(line.amount)}</td>
                        {monthly && <td>{money(line.fee)}</td>}
                        <td>{quantity(line.shares)}</td>
                        <td>
                          {plan.totalAfterCash > 0
                            ? percent(
                                ((p.value ?? 0) + line.amount) /
                                  plan.totalAfterCash,
                              )
                            : "—"}
                        </td>
                        <td>
                          {plan.totalValue + plan.spent > 0
                            ? percent(
                                ((p.value ?? 0) + line.amount) /
                                  (plan.totalValue + plan.spent),
                              )
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="footnote">
              Targets include unspent investment cash. Stocks-only weights
              exclude it. Check prices, bank quote and fees before trading.
            </p>
          </section>
        )}
      </>
    );
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function HistoryChart({
  points,
  money,
}: {
  points: PortfolioData["history"];
  money: (value: number | null) => string;
}) {
  const values = points.map((point) => point.value);
  const min = Math.min(...values) * 0.92;
  const max = Math.max(...values) * 1.05;
  const span = max - min || 1;
  const start = Date.parse(points[0].date);
  const duration = Date.parse(points.at(-1)!.date) - start || 1;
  const coords = points.map((point) => ({
    x: 30 + ((Date.parse(point.date) - start) / duration) * 900,
    y: 205 - ((point.value - min) / span) * 180,
    point,
  }));
  return (
    <div className="history-chart">
      <svg
        role="img"
        aria-label="Account value by recorded date"
        viewBox="0 0 960 235"
      >
        {[25, 85, 145, 205].map((y) => (
          <line
            key={y}
            x1="30"
            x2="930"
            y1={y}
            y2={y}
            stroke="currentColor"
            opacity="0.1"
          />
        ))}
        <polyline
          points={coords.map(({ x, y }) => `${x},${y}`).join(" ")}
          fill="none"
          stroke="#0c7764"
          strokeWidth="3"
        />
        {coords.map(({ x, y, point }) => (
          <circle key={point.date} cx={x} cy={y} r="4" fill="#0c7764">
            <title>
              {point.date} · {money(point.value)}
            </title>
          </circle>
        ))}
      </svg>
      <div className="chart-labels">
        <span>
          {points[0].date} · {money(points[0].value)}
        </span>
        <span>
          {points.at(-1)!.date} · {money(points.at(-1)!.value)}
        </span>
      </div>
    </div>
  );
}
