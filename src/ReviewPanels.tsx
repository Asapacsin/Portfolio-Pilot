import type { PortfolioData, HistoryPoint } from "./model";
import { stockReview, validStockAnalysis } from "./stock-review";
import {
  monthResults,
  reviewYears,
  windows,
  type ReviewRange,
  type reviewPeriod,
} from "./review";

interface ReviewProps {
  data: PortfolioData;
  period: ReturnType<typeof reviewPeriod>;
  money: (n: number | null) => string;
  percent: (n: number | null) => string;
}

export function ReviewSelector({
  data,
  points,
  period,
  range,
  select,
  money,
  percent,
}: ReviewProps & {
  points: HistoryPoint[];
  range: ReviewRange;
  select: (range: ReviewRange) => void;
}) {
  const years = reviewYears(points, data);
  const annual =
    typeof range === "number"
      ? years.find((y) => y.year === range && y.measured)
      : range === "All time" || range === "YTD"
        ? years.find(
            (y) =>
              y.measured &&
              (range === "All time" ||
                y.year === Number(period.end.slice(0, 4))),
          )
        : undefined;
  const comment =
    annual && data.currency === "USD"
      ? data.commentary?.[annual.year]
      : undefined;
  return (
    <section className="panel review">
      <div className="panel-title">
        <h2>Year in review</h2>
        <div className="windows" role="group" aria-label="Review period">
          {windows.map((item) => (
            <button
              key={item}
              aria-pressed={item === range}
              onClick={() => select(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table className="years" aria-label="Calendar year comparison">
          <thead>
            <tr>
              <th>Year</th>
              <th>Snapshot dates</th>
              <th>Net deposits</th>
              <th>Gain</th>
              <th>Return</th>
              <th>S&amp;P 500</th>
              <th>Nasdaq-100</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year} className={range === y.year ? "selected" : ""}>
                <td>
                  <button
                    className="text-button"
                    aria-pressed={range === y.year}
                    onClick={() => select(y.year)}
                  >
                    {y.year}
                  </button>
                </td>
                <td>
                  {y.measured ? (
                    <>
                      <bdi>
                        {y.first.date} – {y.last!.date}
                      </bdi>{" "}
                      {y.partial && <span className="badge">Partial</span>}
                    </>
                  ) : y.first ? (
                    "One snapshot"
                  ) : (
                    "No snapshots"
                  )}
                </td>
                <td data-label="Net deposits">{money(y.net)}</td>
                <td data-label="Gain">{money(y.gain)}</td>
                <td data-label="Return">
                  <strong>{percent(y.linkedReturn)}</strong>
                </td>
                <td data-label="S&P 500">{percent(y.sp500)}</td>
                <td data-label="Nasdaq-100">{percent(y.nasdaq)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Choose a year to see its details. Rolling periods end at the latest
        account snapshot{points.length ? " (" + points.at(-1)!.date + ")" : ""}.
        Index changes use saved Excel levels, which may include index fund
        estimates.
      </p>
      <div className="period-summary">
        <strong>
          {range} ·{" "}
          {period.measured ? (
            <bdi>
              {period.first.date} – {period.last!.date}
            </bdi>
          ) : (
            "Insufficient history"
          )}
        </strong>
        {period.measured && (
          <span>
            Portfolio <b>{percent(period.linkedReturn)}</b>　 S&amp;P 500{" "}
            <b>{percent(period.sp500)}</b>　 Nasdaq-100{" "}
            <b>{percent(period.nasdaq)}</b>
          </span>
        )}
      </div>
      {!period.measured ? (
        <p className="muted">
          Two snapshots inside this period are needed to measure performance.
          Dated entries are still shown below.
        </p>
      ) : (
        period.partial && (
          <p className="muted">
            Partial coverage. The requested dates are {period.start} to{" "}
            {period.end}. Returns cover only the snapshot dates above.
          </p>
        )
      )}
      {annual && range !== "YTD" && data.currency === "USD" && (
        <StockOverview
          data={data}
          year={annual.year}
          money={money}
          percent={percent}
        />
      )}
      {annual && data.revision && (
        <div className="interpretation">
          <h3>
            Codex review · {annual.year}
            {annual.partial ? " through " + annual.last!.date : ""}
          </h3>
          {comment ? (
            <>
              <p>{comment.verdict}</p>
              <details key={annual.year}>
                <summary>{comment.question}</summary>
                <div className="interpretation-grid">
                  <div>
                    <strong>What worked</strong>
                    <p>{comment.strength}</p>
                  </div>
                  <div>
                    <strong>What changes the picture</strong>
                    <p>{comment.weakness}</p>
                  </div>
                </div>
                <p className="muted">
                  <b>What’s still uncertain</b> · {comment.evidence}
                </p>
                <div className="next-check">
                  <strong>How to test it</strong>
                  <p>{comment.nextCheck}</p>
                </div>
              </details>
            </>
          ) : (
            <p className="muted">
              {data.currency === "USD"
                ? "Written review pending for this workbook version. The figures above reflect the saved snapshots."
                : "The written review uses USD. Select USD to read it."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function StockOverview({
  data,
  year,
  money,
  percent,
}: Omit<ReviewProps, "period"> & { year: number }) {
  const model = stockReview(data, year);
  if (!model)
    return (
      <p className="muted">
        Stock comparison needs prior December 31 prices and a dated price in{" "}
        {year}.
      </p>
    );
  const analysis = data.commentary?.[year]?.stocks;
  const explained = validStockAnalysis(analysis, model) ? analysis : undefined;
  const signed = (n: number, format: ReviewProps["money"]) =>
    (n > 0 ? "+" : "") + format(n);
  const scale = Math.max(1, ...model.rows.map((r) => Math.abs(r.impact)));
  return (
    <section className="stock-overview" aria-label="Stock performance">
      <div className="panel-title">
        <div>
          <h3 dir="auto">What moved your stocks in {year}?</h3>
          <span className="muted">
            <bdi>
              {model.start} – {model.end}
            </bdi>{" "}
            · Saved prices
          </span>
        </div>
        {model.rate !== null && (
          <div className="model-total">
            <span>Fixed-share estimate</span>
            <strong dir="ltr">
              {signed(model.rate, percent)} · {signed(model.impact, money)}
            </strong>
          </div>
        )}
      </div>
      <p className="muted" dir="auto">
        Assumes today’s shares were held throughout. Actual account results
        appear above.
      </p>
      {model.missing.length > 0 && (
        <p className="muted">
          No comparable USD prices for {model.missing.join(", ")}. Portfolio
          estimate withheld.
        </p>
      )}
      {explained ? (
        <p className="stock-story" dir="auto">
          {explained.overview}
        </p>
      ) : (
        data.revision &&
        model.rows.length > 0 && (
          <p className="muted">
            Stock explanations pending for this workbook version.
          </p>
        )
      )}
      {model.rows.length > 0 && (
        <>
          <table className="stock-moves" aria-label="Stock price changes">
            <thead>
              <tr>
                <th>Stock</th>
                <th>Change</th>
                <th>Key factor</th>
              </tr>
            </thead>
            <tbody>
              {model.rows.map((r) => {
                const driver = explained?.drivers[r.symbol];
                return (
                  <tr key={r.symbol}>
                    <td>
                      <strong title={r.name}>{r.symbol}</strong>
                    </td>
                    <td>
                      <bdi className={r.change < 0 ? "decline" : "advance"}>
                        {signed(r.change, percent)}
                      </bdi>
                    </td>
                    <td>
                      {driver ? (
                        <a
                          href={driver.sources[0].url}
                          title={driver.sources[0].label}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="auto"
                        >
                          {driver.reason}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <details key={year}>
            <summary>Prices, estimated impact and sources</summary>
            {model.rows.map((r) => (
              <div key={r.symbol} className="stock-detail">
                <div>
                  <strong>
                    {r.symbol} · {r.name}
                  </strong>{" "}
                  <bdi>
                    {money(r.from)} → {money(r.to)}
                  </bdi>{" "}
                  <bdi dir="ltr">× {r.units}</bdi>{" "}
                  <strong>
                    <bdi>{signed(r.impact, money)}</bdi>
                  </strong>
                </div>
                <div className="impact-bar" aria-hidden="true">
                  <span
                    style={{
                      width: (Math.abs(r.impact) / scale) * 100 + "%",
                      backgroundColor:
                        r.impact < 0 ? "#b04c30" : "var(--green)",
                    }}
                  />
                </div>
                <div className="driver-links">
                  {explained?.drivers[r.symbol].sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="auto"
                    >
                      {s.label} ↗
                    </a>
                  ))}
                </div>
              </div>
            ))}
            <p className="muted" dir="auto">
              Bars compare estimated dollar impacts. Prices come from Portfolio
              Series{model.useHoldings ? " and the latest Holdings quote" : ""}.
              Historical adjustments may differ from spot quotes. Estimates
              exclude trades, cash and fees. News may explain only part of a
              move.
            </p>
          </details>
        </>
      )}
    </section>
  );
}

export function ActivityReview({ data, period, money, percent }: ReviewProps) {
  const flows = (data.deposits ?? []).filter((d) => period.dated(d.date));
  const deposits = flows.filter((d) => d.amount > 0);
  const entries = (data.journal ?? [])
    .filter((e) => period.dated(e.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  const allocations = (data.allocations ?? [])
    .filter((a) => period.dated(a.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const months = monthResults(period.sorted);
  const costs = (key: "fee" | "fxCost") => {
    const amounts = entries.flatMap((e) => (e[key] === null ? [] : [e[key]]));
    return amounts.length ? money(amounts.reduce((sum, n) => sum + n, 0)) : "—";
  };
  const rules = entries.filter((e) => /^(yes|no)$/i.test(e.rule));
  const monthLabel = (item: (typeof months)[number]) =>
    item.month + " (" + percent(item.rate) + ")";
  return (
    <section className="panel review">
      <div className="panel-title">
        <h2>Investing activity</h2>
        <span className="muted">Dated records in the selected period</span>
      </div>
      <div className="activity-grid">
        <div>
          Months with deposits
          <strong>
            {data.deposits
              ? new Set(deposits.map((d) => d.date.slice(0, 7))).size
              : "—"}
          </strong>
        </div>
        <div>
          Recorded buys / sells
          <strong>
            {entries.length
              ? ["buy", "sell"]
                  .map(
                    (action) =>
                      entries.filter((e) => e.action.toLowerCase() === action)
                        .length,
                  )
                  .join(" / ")
              : "—"}
          </strong>
        </div>
        <div>
          Fees / FX costs logged
          <strong>
            {costs("fee")} / {costs("fxCost")}
          </strong>
        </div>
        <div>
          Rule followed
          <strong>
            {rules.length
              ? rules.filter((e) => /^yes$/i.test(e.rule)).length +
                " of " +
                rules.length
              : "—"}
          </strong>
        </div>
      </div>
      <p className="muted">
        {months.length >= 2
          ? "Best month " +
            monthLabel(months[months.length - 1]) +
            " · Worst month " +
            monthLabel(months[0])
          : "Best and worst months need at least two complete months with month-end snapshots."}
      </p>
      <h3>Decisions and reasons</h3>
      {entries.length === 0 && (
        <p className="muted">
          No decisions logged for this period. The app only counts trades
          explicitly recorded in Excel.
        </p>
      )}
      {entries.map((entry, i) => (
        <article key={i}>
          <span className="muted">
            {entry.date} · {entry.source || "Source unspecified"}
          </span>
          <div>
            <strong>
              {[entry.action, entry.subject].filter(Boolean).join(" · ") ||
                "Review"}
            </strong>
            <p dir="auto">{entry.reason || "No reason recorded."}</p>
            <span className="muted">
              {[
                entry.fee !== null && "Fee " + money(entry.fee),
                entry.fxCost !== null && "FX cost " + money(entry.fxCost),
                entry.rule && "Rule followed: " + entry.rule,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </article>
      ))}
      <details>
        <summary>How to record a decision in Excel</summary>
        <p>
          Add a Review Log sheet with Date, Subject, Action, Reason and Source
          in A1–E1. Optional columns F–H are Fee, FX cost and Rule followed. Use
          Buy or Sell for completed trades, and Idea for proposals. Enter the
          actual source, such as ChatGPT, only when known.
        </p>
        <p>
          For a snapshot explanation, add a Reason column to row 5 of Asset
          History. Excel cell notes appear with the dated snapshots below.
        </p>
      </details>
      {flows.length > 0 && (
        <details open>
          <summary>Cash flow log · {flows.length}</summary>
          {flows.map((d, i) => (
            <article key={i}>
              <span>{d.date}</span>
              <div>
                <strong>{money(d.amount)}</strong> ·{" "}
                {d.note || (d.amount > 0 ? "Deposit" : "Withdrawal")}
              </div>
            </article>
          ))}
        </details>
      )}
      {allocations.length > 0 && (
        <details open>
          <summary>Recorded allocations · {allocations.length}</summary>
          {allocations.map((a, i) => (
            <article key={i}>
              <span>{a.date}</span>
              <div>
                {Object.entries(a.weights)
                  .map(([ticker, weight]) => ticker + " " + percent(weight))
                  .join("　 ")}
              </div>
            </article>
          ))}
        </details>
      )}
    </section>
  );
}

export function SnapshotNotes({ point }: { point: HistoryPoint }) {
  if (!point.notes?.length) return <>—</>;
  return (
    <details className="snapshot-notes">
      <summary>Excel notes ({point.notes.length})</summary>
      {point.notes.map((n) => (
        <p key={n.cell}>
          <b>
            {n.label} · {n.cell}
          </b>
          <br />
          <span dir="auto">{n.text}</span>
        </p>
      ))}
    </details>
  );
}
