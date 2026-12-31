import { createRoot } from "react-dom/client";
import { App, type DashboardBridge } from "./App";
import { sample } from "./sample";
const bridge: DashboardBridge = {
  async load() {
    return sample;
  },
  async readSettings() {
    return localStorage.getItem("pilot-demo-settings-v1");
  },
  async saveSettings(value) {
    localStorage.setItem("pilot-demo-settings-v1", value);
  },
};

const root = document.getElementById("root");
if (new URLSearchParams(location.search).get("dir") === "rtl")
  document.documentElement.dir = "rtl";
if (!root) throw new Error("Dashboard root is missing.");
createRoot(root).render(<App bridge={bridge} />);
