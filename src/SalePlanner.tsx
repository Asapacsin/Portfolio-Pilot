import { useState } from "react";
import {
  exclusion,
  numberInput,
  saleReview,
  trimTarget,
  tradeBatch,
  funding,
  type MonthlyInputs,
  type PortfolioData,
  type Position,
  type Rules,
  type StockRule,
  type SaleChoices,
  type SaleChoice,
} from "./model";

interface Props {
  data: PortfolioData;
  savedPositions: Position[];
  rules: Rules;
  inputs: MonthlyInputs;
  setInputs: (inputs: MonthlyInputs) => void;
  updateRule: (id: string, patch: Partial<StockRule>) => void;
  overrides: Record<string, string>;
  setPrice: (id: string, value: string) => void;
  save: () => Promise<void>;
  busy: boolean;
  confirmed: boolean;
  money: (value: number | null) => string;
  localAmount: (value: number) => string;
  percent: (value: number | null) => string;
  quantity: (value: number) => string;
  editStrategy: () => void;
  choices: SaleChoices;
  setChoices: (value: SaleChoices) => void;
  includeBuys: boolean;
  setIncludeBuys: (value: boolean) => void;
  selectedOnly: boolean;
  setSelectedOnly: (value: boolean) => void;
}

export function SalePlanner({
  data,
  savedPositions,
  rules,
  inputs,
  setInputs,
  updateRule,
  overrides,
  setPrice,
  save,
  busy,
  confirmed,
  money,
  localAmount,
  percent,
  quantity,
  editStrategy,
  choices,
  setChoices,
  includeBuys,
  setIncludeBuys,
  selectedOnly,
  setSelectedOnly,
}: Props) {
  const usd = data.currency === "USD";
  const holdings = data.positions.filter((p) => p.units > 0 && !exclusion(p));
  const selected = holdings.filter((p) => choices[p.id]);
  const funds = funding(inputs);
  const [localCash, setLocalCash] = useState("");
  const result = tradeBatch(
    data,
    rules,
    usd ? inputs : { ...inputs, usd: localCash },
    choices,
    includeBuys,
    selectedOnly,
  );
  const plan = "error" in result ? null : result;
  const total = plan ? plan.after + plan.fees : null;
  const settlement = plan?.buys.settlement;
  const operations = plan?.lines.filter((l) => l.sold || l.bought) ?? [];
  const summary = [
    ...operations.filter((l) => l.sold),
    ...operations.filter((l) => l.bought),
  ]
    .map(
      (l) =>
        (l.sold ? "Sell " : "Buy ") +
        quantity(l.sold || l.bought) +
        " " +
        l.stock.symbol,
    )
    .join(" · ");
  function toggle(p: Position) {
    const next = { ...choices };
    if (next[p.id]) delete next[p.id];
    else next[p.id] = "suggest";
    setChoices(next);
  }
  function selectMore(stocks: Position[]) {
    setChoices({
      ...Object.fromEntries(stocks.map((p) => [p.id, "suggest" as const])),
      ...choices,
    });
  }
  const flagged = holdings.filter(
    (p) => saleReview(rules[p.id]) === "Review now",
  );
  const field = (key: "pay" | "usd" | "reserve", label: string) => (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={inputs[key]}
        placeholder="0.00"
        onChange={(e) => setInputs({ ...inputs, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <>
      <section className="panel sales">
        <div className="panel-title">
          <div>
            <h2>Cash and purchases</h2>
            <p className="muted">
              Enter cash once. The plan adds net sale proceeds before sizing
              buys.
            </p>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={includeBuys}
              onChange={(e) => setIncludeBuys(e.target.checked)}
            />
            Include purchases
          </label>
        </div>
        <div className="fields sale-fields">
          {usd && field("pay", "New money · Local")}
          {usd && field("reserve", "Keep aside · Local")}
          {usd ? (
            field("usd", "Account cash · USD")
          ) : (
            <label>
              Account cash · {data.currency}
              <input
                inputMode="decimal"
                value={localCash}
                onChange={(e) => setLocalCash(e.target.value)}
              />
            </label>
          )}
          {usd && (
            <div>
              Cash before sales
              <strong>
                {money(funds.errors.length ? null : funds.budget)}
              </strong>
            </div>
          )}
        </div>
        <p className="muted">
          {usd && (
            <>
              Local budget uses {quantity(funds.paddedRate)} Local per USD
              including the buffer.{" "}
            </>
          )}
          Blank cash counts as zero.{" "}
          <button className="text-button" onClick={editStrategy}>
            Edit buy rules{usd && ", FX and fees"}
          </button>
        </p>
      </section>

      <section className="panel sales">
        <div className="panel-title">
          <div>
            <h2>Choose your batch</h2>
            <p className="muted">
              Select stocks to review for sale
              {includeBuys && " or choose Buy if eligible"}.{" "}
              {includeBuys && !selectedOnly
                ? "Unselected stocks follow your Strategy buy rules."
                : "Unselected stocks stay unchanged."}
            </p>
            {includeBuys && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={selectedOnly}
                  onChange={(e) => setSelectedOnly(e.target.checked)}
                />
                Only trade selected stocks
              </label>
            )}
          </div>
          <div className="sale-actions">
            <button
              className="text-button"
              onClick={() => selectMore(holdings)}
            >
              Select all
            </button>
            {flagged.length > 0 && (
              <button
                className="text-button"
                onClick={() => selectMore(flagged)}
              >
                Add flagged
              </button>
            )}
            <button className="text-button" onClick={() => setChoices({})}>
              Clear selection
            </button>
          </div>
        </div>
        <div className="sale-stocks">
          {holdings.map((p) => {
            const r = rules[p.id],
              status = saleReview(r),
              ratio = numberInput(r.ratio);
            return (
              <button
                key={p.id}
                aria-pressed={!!choices[p.id]}
                onClick={() => toggle(p)}
              >
                <span>
                  <strong>{p.symbol}</strong>{" "}
                  {percent(total && p.value ? p.value / total : null)}
                </span>
                <span>
                  {quantity(p.units)} {p.units === 1 ? "share" : "shares"} ·{" "}
                  {money(p.price)}
                </span>
                <span>
                  {r.metric} {ratio === null ? "—" : quantity(ratio)}
                  {r.reviewAt?.trim() && <> / {r.reviewAt}</>}
                </span>
                <span
                  className={
                    status === "Review now" ? "badge triggered" : "muted"
                  }
                >
                  {status}
                </span>
              </button>
            );
          })}
        </div>
        {selected.length > 0 && (
          <>
            <div className="sale-actions">
              <strong>{selected.length} selected</strong>
              <button
                className="text-button"
                onClick={() =>
                  setChoices(
                    Object.fromEntries(
                      selected.map((p) => [p.id, "suggest" as const]),
                    ),
                  )
                }
              >
                Review all for sale
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => void save()}
              >
                Save strategy
              </button>
            </div>
            {selected.map((p) => {
              const r = rules[p.id];
              return (
                <div key={p.id} className="fields sale-row">
                  <strong>{p.symbol}</strong>
                  <label>
                    Decision
                    <select
                      aria-label={p.symbol + " decision"}
                      value={choices[p.id]}
                      onChange={(e) =>
                        setChoices({
                          ...choices,
                          [p.id]: e.target.value as SaleChoice,
                        })
                      }
                    >
                      <option value="suggest">Review sale</option>
                      <option value="hold">Hold</option>
                      <option value="buy" disabled={!includeBuys}>
                        {includeBuys ? "Buy if eligible" : "Buying paused"}
                      </option>
                      <option value="trim">Trim to target</option>
                      <option value="all">Sell all</option>
                    </select>
                  </label>
                  <label>
                    Price · {data.currency}
                    <input
                      inputMode="decimal"
                      aria-label={p.symbol + " price"}
                      value={overrides[p.id] ?? ""}
                      placeholder={
                        savedPositions
                          .find((s) => s.id === p.id)
                          ?.price?.toString() ?? "Required"
                      }
                      onChange={(e) => setPrice(p.id, e.target.value)}
                    />
                  </label>
                  <label>
                    Current {r.metric}
                    <input
                      inputMode="decimal"
                      aria-label={p.symbol + " current " + r.metric}
                      value={r.ratio}
                      onChange={(e) =>
                        updateRule(p.id, { ratio: e.target.value })
                      }
                    />
                  </label>
                  {choices[p.id] === "buy" ? (
                    <>
                      <label>
                        Buy below {r.metric}
                        <input
                          inputMode="decimal"
                          aria-label={p.symbol + " buy ceiling"}
                          value={r.ceiling}
                          onChange={(e) =>
                            updateRule(p.id, { ceiling: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Buy target %
                        <input
                          inputMode="decimal"
                          aria-label={p.symbol + " buy target percent"}
                          value={r.target}
                          onChange={(e) =>
                            updateRule(p.id, { target: e.target.value })
                          }
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label>
                        Review at {r.metric} ≥
                        <input
                          inputMode="decimal"
                          aria-label={p.symbol + " review level"}
                          placeholder="Optional"
                          value={r.reviewAt ?? ""}
                          onChange={(e) =>
                            updateRule(p.id, { reviewAt: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Trim to %
                        <input
                          inputMode="decimal"
                          aria-label={p.symbol + " trim target percent"}
                          value={trimTarget(p, r)}
                          onChange={(e) =>
                            updateRule(p.id, { trimTo: e.target.value })
                          }
                        />
                      </label>
                    </>
                  )}
                </div>
              );
            })}
            <p className="footnote">
              Review sale suggests a trim above your target when the review
              level is reached. Leave the level blank to use weight alone. Trim
              to target overrides the valuation check. Only Sell all closes a
              position. Update prices and ratios together.
            </p>
          </>
        )}
      </section>

      {!confirmed ? (
        <p className="notice">
          Confirm the reporting currency above to preview trades.
        </p>
      ) : !plan ? (
        <p role="alert" className="notice error">
          {result.error}
        </p>
      ) : !selected.length &&
        (selectedOnly || !includeBuys || !plan.buys.budget) ? (
        <p className="notice">
          Select holdings for sale review or add cash for purchases.
        </p>
      ) : (
        <section className="panel sales result" aria-live="polite">
          <p className="eyebrow">TRADE SUGGESTION</p>
          <h2>{summary || "Hold positions and keep cash"}</h2>
          <div className="settle">
            <div>
              Sale proceeds<strong>{money(plan.sales.net)}</strong>After{" "}
              {money(plan.sales.fee)} fees
            </div>
            <div>
              Purchase cost<strong>{money(plan.buys.cost)}</strong>Includes{" "}
              {money(plan.buys.fees)} fees
            </div>
            <div>
              Total fees<strong>{money(plan.fees)}</strong>
            </div>
            <div>
              Unused budget<strong>{money(plan.cashLeft)}</strong>
            </div>
          </div>
          {settlement && (
            <p>
              {settlement.convert ? (
                <>
                  Allow {localAmount(settlement.required)} to buy{" "}
                  {money(settlement.convert)}.
                </>
              ) : (
                "No currency conversion needed."
              )}{" "}
              That leaves {money(settlement.remainingUSD)} in USD and{" "}
              {localAmount(settlement.keep)} unallocated.
            </p>
          )}
          {plan.buys.limited && (
            <p className="notice">
              Purchase search limit reached. Another combination might invest
              more.
            </p>
          )}
          <div className="table-wrap">
            <table className="trade-lines">
              <thead>
                <tr>
                  <th>Stock</th>
                  <th>Decision and reason</th>
                  <th>Shares left</th>
                  <th>Weight before → after</th>
                  <th>Trade value</th>
                  <th>Fee</th>
                </tr>
              </thead>
              <tbody>
                {[...plan.lines]
                  .sort(
                    (a, b) =>
                      Number(!!b.sold) - Number(!!a.sold) ||
                      Number(!!b.bought) - Number(!!a.bought),
                  )
                  .map((l) => (
                    <tr key={l.stock.id}>
                      <td>
                        <strong>{l.stock.symbol}</strong>
                      </td>
                      <td>
                        <span
                          className={
                            l.bought ? "badge good" : l.sold ? "badge" : "muted"
                          }
                        >
                          {l.sold
                            ? "Sell " + quantity(l.sold)
                            : l.bought
                              ? "Buy " + quantity(l.bought)
                              : l.stock.units
                                ? "Hold"
                                : "Skip"}
                        </span>
                        <small>{l.reason}</small>
                        {l.alternative !== null && (
                          <small>
                            Sell {quantity(l.sold - 1)} instead →{" "}
                            {percent(l.alternative)}
                          </small>
                        )}
                      </td>
                      <td>{quantity(l.remaining)}</td>
                      <td>
                        {percent(l.before)} → {percent(l.weight)}
                      </td>
                      <td>{money(l.amount)}</td>
                      <td>{money(l.fee)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            Weights include the full cash budget, including unconverted funds.
            Final weights deduct estimated fees.{" "}
            {usd
              ? "Check that sale proceeds are available before buying."
              : "Fees excluded for this currency."}{" "}
            Whole-share trims can fall below target. Taxes excluded. Preview
            only. No orders are sent.
          </p>
        </section>
      )}
    </>
  );
}
