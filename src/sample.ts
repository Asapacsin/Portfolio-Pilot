import type { PortfolioData } from "./model";
export const sample: PortfolioData = {
  source: "Fictional demo",
  currency: "USD",
  warnings: ["Fictional data for demonstration only."],
  positions: [
    {
      symbol: "CORE",
      name: "Example Systems",
      units: 8,
      price: 50,
      ratio: 14,
      theme: "Software",
    },
    {
      symbol: "LEAF",
      name: "Example Farms",
      units: 10,
      price: 30,
      ratio: 24,
      theme: "Food",
    },
    {
      symbol: "WAVE",
      name: "Example Marine",
      units: 6,
      price: 50,
      ratio: 13,
      theme: "Transport",
    },
  ].map((p) => ({
    ...p,
    id: "workbook:" + p.symbol,
    value: p.price * p.units,
    metric: "P/E" as const,
    ceiling: 18,
  })),
  history: [
    { date: "2023-01-01", value: 800, flow: 800, returnRate: null },
    { date: "2023-07-01", value: 840, flow: 0, returnRate: 0.05 },
    { date: "2024-01-01", value: 1000, flow: 100, returnRate: 60 / 840 },
  ],
  deposits: [
    { date: "2023-01-01", amount: 800 },
    { date: "2024-01-01", amount: 100 },
  ],
};
