import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePlan,
  balancedTargets,
  monthlyDefaults,
  funding,
  defaultRules,
  historyEvaluation,
  type PortfolioData,
} from "./model.ts";

function fixture(): PortfolioData {
  return {
    source: "test",
    currency: "USD",
    warnings: [],
    history: [],
    positions: [
      {
        id: "A",
        symbol: "A",
        name: "A",
        theme: "Tech",
        units: 6,
        price: 100,
        value: 600,
        metric: "P/E",
        ratio: 19.99,
        ceiling: 20,
      },
      {
        id: "B",
        symbol: "B",
        name: "B",
        theme: "Memory",
        units: 4,
        price: 100,
        value: 400,
        metric: "P/B",
        ratio: 1.9,
        ceiling: 2,
      },
    ],
  };
}

test("blocks P/E and P/B at the ceiling and above, permits just below", () => {
  for (const id of ["A", "B"]) {
    for (const offset of [-0.0001, 0, 0.0001]) {
      const data = fixture();
      const rules = defaultRules(data.positions);
      rules.A.target = "50";
      rules.B.target = "50";
      rules[id].ratio = String(Number(rules[id].ceiling) + offset);
      const plan = calculatePlan(data, rules, "1,000", true);
      const amount = plan.lines.find((line) => line.id === id)!.amount;
      assert.equal(amount > 0, offset < 0);
      assert.ok(plan.spent <= 1000 + 1e-8);
    }
  }
});

test("keeps excluded holdings in total value and caps purchases at targets", () => {
  const data = fixture();
  const rules = defaultRules(data.positions);
  rules.A.target = "50";
  rules.B.target = "50";
  rules.B.ratio = "2";
  const plan = calculatePlan(data, rules, "1000", true);
  assert.equal(plan.totalValue, 1000);
  assert.equal(plan.lines[0].amount, 400);
  assert.equal(plan.lines[1].amount, 0);
  assert.equal(plan.cashLeft, 600);
});

test("missing valuation, blank target and bad budget never produce purchases", () => {
  const data = fixture();
  const rules = defaultRules(data.positions);
  assert.ok(calculatePlan(data, rules, "1000", false).errors.length > 0);
  rules.A.target = "50";
  rules.B.target = "50";
  rules.A.ratio = "";
  rules.B.ceiling = "";
  assert.equal(calculatePlan(data, rules, "1000", false).spent, 0);
  assert.equal(calculatePlan(data, rules, "-100", false).spent, 0);
  assert.equal(calculatePlan(data, rules, "garbage", false).spent, 0);
});

test("whole-share plans respect cash and negative positions are rejected", () => {
  const data = fixture();
  const rules = defaultRules(data.positions);
  rules.A.target = "50";
  rules.B.target = "50";
  const plan = calculatePlan(data, rules, "151", false);
  assert.ok(plan.spent <= 151);
  assert.ok(plan.lines.every((line) => Number.isInteger(line.shares)));
  data.positions[0].units = -1;
  assert.ok(calculatePlan(data, rules, "151", false).errors.length > 0);
});

test("deposits remain cash flows and missing historical returns remain missing", () => {
  const result = historyEvaluation([
    { date: "2025-01-01", value: 1000, flow: null, returnRate: null },
    { date: "2025-02-01", value: 1600, flow: 500, returnRate: 0.1 },
  ]);
  assert.equal(result.gain, 100);
  assert.ok(Math.abs(result.linkedReturn! - 0.1) < 1e-10);
  assert.equal(
    historyEvaluation([
      { date: "2025-01-01", value: 1000, flow: null, returnRate: null },
    ]).linkedReturn,
    null,
  );
});

test("Local and USD can be used separately or together, spending USD first", () => {
  const data = fixture();
  const rules = defaultRules(data.positions);
  rules.A.target = "100";
  rules.B.target = "0";
  const run = (pay: string, usd: string) =>
    calculatePlan(data, rules, "", false, { ...monthlyDefaults, pay, usd });
  for (const [pay, usd] of [
    ["103.02", ""],
    ["", "101.00"],
    ["52.02", "50"],
  ]) {
    const plan = run(pay, usd);
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.lines[0].shares, 1);
    assert.equal(plan.cost, 101.0);
    assert.equal(plan.settlement?.required, Number(pay));
    assert.equal(plan.settlement?.remainingUSD, 0);
    assert.equal(plan.settlement?.keep, 0);
  }
  assert.equal(run("103.01", "").spent, 0);
  assert.equal(run("52.01", "50").spent, 0);
  assert.equal(run("", "100.99").spent, 0);
  assert.equal(run("", "101.01").settlement?.remainingUSD, 0.01);
  assert.equal(run("0", "0").spent, 0);
  assert.ok(run("100,00", "").errors.length);
  assert.ok(run("-1", "1000").errors.length);
  assert.ok(run("", "5.555").errors.length);
});

test("CORE first, no benchmark orders, balanced targets and strict valuation cutoffs", () => {
  const data = fixture();
  const [a, b] = data.positions;
  a.symbol = "CORE";
  a.value = 0;
  a.units = 0;
  data.positions.push({ ...b, id: "Q", symbol: "INDEX", value: 500, units: 5 });
  const rules = defaultRules(data.positions);
  const targets = balancedTargets(data.positions);
  assert.deepEqual(targets, { A: "40", B: "60.00", Q: "0" });
  rules.A.target = "40";
  rules.B.target = "60";
  rules.Q.target = "100";
  for (const ratio of [19.999, 20, 20.001]) {
    rules.A.ratio = String(ratio);
    const plan = calculatePlan(data, rules, "", false, {
      ...monthlyDefaults,
      usd: "105",
    });
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.lines[0].shares, ratio < 20 ? 1 : 0);
    assert.equal(plan.lines[1].shares, ratio < 20 ? 0 : 1);
    assert.equal(plan.lines[2].shares, 0);
  }
});

test("maximizes secondary order value when a greedy order would waste cash", () => {
  const data = fixture();
  const [a, b] = data.positions;
  a.units = 0;
  a.value = 0;
  a.price = 60;
  b.units = 0;
  b.value = 0;
  b.price = 50;
  data.positions.push({ ...b, id: "Q", symbol: "INDEX", value: 200, units: 4 });
  const rules = defaultRules(data.positions);
  rules.A.target = "50";
  rules.B.target = "50";
  const plan = calculatePlan(data, rules, "", false, {
    ...monthlyDefaults,
    usd: "102",
  });
  assert.equal(plan.spent, 100);
  assert.equal(plan.lines[1].shares, 2);
  assert.equal(plan.fees, 1.0);
});

test("commission rounding, reserves and budget limits over a range of amounts", () => {
  const data = fixture(),
    rules = defaultRules(data.positions);
  const terms = {
    ...monthlyDefaults,
    rate: "1.3025",
    buffer: "2.75",
    reserve: "100",
    usd: "46.15",
    extra: "0.1",
  };
  assert.equal(funding(terms).commission(250), 2.6);
  rules.A.target = "40";
  rules.B.target = "60";
  for (let i = 10000; i < 2000000; i += 2387) {
    const plan = calculatePlan(data, rules, "", false, {
      ...terms,
      pay: (i / 100).toFixed(2),
    });
    assert.deepEqual(plan.errors, []);
    assert.ok(plan.settlement!.required <= i / 100 - 100 + 1e-8);
    assert.ok(plan.cost <= plan.budget!);
    assert.ok(plan.settlement!.keep >= 0);
    for (const [j, line] of plan.lines.entries())
      if (line.shares)
        assert.ok(
          (data.positions[j].value! + line.amount) / plan.totalAfterCash <=
            line.target / 100 + 1e-10,
        );
  }
});

test("annualized performance uses reconciled deposit timing", () => {
  const points = [
    { date: "2025-01-01", flow: 100, value: 100, returnRate: null },
    { date: "2026-01-01", flow: 50, value: 160, returnRate: 0.1 },
  ];
  const log = [
    { date: "2025-01-01", amount: 100 },
    { date: "2026-01-01", amount: 50 },
  ];
  assert.ok(Math.abs(historyEvaluation(points, log).xirr! - 0.1) < 1e-10);
  assert.equal(historyEvaluation(points, log.slice(0, 1)).xirr, null);
});
