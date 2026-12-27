import { readFileSync } from "fs";
import { resolve } from "path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");
const types = read("src/types/settings.types.ts");
const panel = read("src/ui/settings-tab.ts");
const buildCss = read("scripts/build-css.mjs");

const removedFields = [
  "pluginCompat:",
  "canvasBorder:",
  "externalFilter:",
  "dailyNoteFolders:",
  "colorfulCheckbox:",
  "colors: string[]",
  "iconSize:",
  "style: string",
  "fontStyle:",
];

const requiredPanelIds = [
  "canvas-card-border-width",
  "file-names-untrim",
  "focus-indicator-codeblock-line-number",
  "p-spacing",
  "p-spacing-br",
  "new-tab-image",
  "checkbox-radius",
  "embed-border-radius",
  "homepage-project-archive",
  "graph-view-enabled",
  "graph-nebula-intensity",
  "graph-motion-enabled",
  "graph-motion-speed",
  "graph-starfield-enabled",
  "graph-local-boost",
  "graph-compact-controls",
  "graph-reset-defaults",
];

const failures = [];
for (const field of removedFields) {
  if (types.includes(field)) failures.push(`废弃字段仍存在于设置类型：${field}`);
}
for (const id of requiredPanelIds) {
  if (!panel.includes(`"${id}"`)) failures.push(`必要设置未进入面板：${id}`);
}
if (buildCss.includes("@settings") || buildCss.includes("settings-blocks")) {
  failures.push("CSS 构建仍包含 Style Settings 元数据入口");
}

if (failures.length) {
  console.error(failures.map((message) => `- ${message}`).join("\n"));
  process.exit(1);
}

console.log("✓ 设置契约检查通过");

// 执行面板共用的搜索与恢复逻辑，不触碰实际设置。
const { transform } = await import("esbuild");
const { strict: assert } = await import("node:assert");
const { code } = await transform(read("src/ui/settings-operations.ts"), { loader: "ts", format: "esm" });
const { buildResetPatch, matchesSetting } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const current = { homepage: { weather: false, count: 9, keep: "原值" }, other: {} };
const defaults = { homepage: { weather: true, count: 5, keep: "默认" } };
const fields = ["weather", "count"].map((key) => ({
  type: key === "weather" ? "toggle" : "number",
  get: (s) => s.homepage[key],
  set: (s, value) => ({ homepage: { ...s.homepage, [key]: value } }),
}));
assert.deepEqual(buildResetPatch(current, defaults, [...fields, { type: "button" }]),
  { homepage: { weather: true, count: 5, keep: "原值" } });
assert.equal(current.homepage.weather, false);
const weather = { titleZh: "天气位置", id: "homepage-weather-location" };
assert(matchesSetting(weather, ["主页", "位置"], "项目 / 智能主页"));
assert(!matchesSetting(weather, ["主页", "图谱"], "项目 / 智能主页"));
console.log("✓ 分组搜索与批量恢复设置");
