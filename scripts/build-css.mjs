/**
 * CSS build script for ZENdian plugin.
 * Merges CSS source files into a single styles.css,
 * controlling cascade order.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

// CSS files in merge order (later files override earlier ones)
const CSS_MERGE_ORDER = [
  "css/design-system.css",           // 设计系统（基础样式）
  "css/base/border-theme.css",
  "css/overlays/phycat-overlay.css",
  "css/overlays/graph.css",
  "css/overlays/banner.css",
  "css/overlays/focus-clock.css",
  "css/overlays/homepage.css",
  "css/overlays/resume-panel.css",
  "css/overlays/week-plan.css",
  "css/overlays/month-calendar.css",
  "css/overlays/task-list-panel.css",
  "css/overlays/project-directory-tree.css",
  "css/overlays/version-history-panel.css",
  "css/overlays/search-results-panel.css",
  "css/overlays/daily-review-panel.css",
  "css/overlays/stats-panel.css",
  "css/overlays/project-overview-panel.css",
  "css/overlays/task-detail-drawer.css",
  "css/overlays/project-form-panel.css",
  "css/overlays/ai-bridge-panel.css",
  "css/overlays/console-enhanced.css", // 项目控制台增强样式
  "css/ui/style-settings-ui.css",
  "css/ui/unified-ui.css",
  "css/ui/workspace.css",
  "css/overlays/markdown.css",
];

function countUnescapedQuotes(text, quote) {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== quote) continue;
    let backslashes = 0;
    for (let j = i - 1; j >= 0 && text[j] === "\\"; j--) backslashes++;
    if (backslashes % 2 === 0) count++;
  }
  return count;
}

function build() {
  const parts = [];

  // 阶段 1: 验证所有文件存在且语法正确
  console.log("🔍 Validating CSS files...");
  for (const relPath of CSS_MERGE_ORDER) {
    const fullPath = resolve(ROOT, relPath);

    // 错误检查 1: 文件是否存在
    if (!existsSync(fullPath)) {
      console.error(`❌ CSS file not found: ${relPath}`);
      process.exit(1);
    }

    // 读取文件内容
    let cssText;
    try {
      cssText = readFileSync(fullPath, "utf-8");
    } catch (err) {
      console.error(`❌ Failed to read ${relPath}:`, err.message);
      process.exit(1);
    }

    // 错误检查 2: 基本 CSS 语法检查（括号匹配）
    const openBraces = (cssText.match(/{/g) || []).length;
    const closeBraces = (cssText.match(/}/g) || []).length;

    if (openBraces !== closeBraces) {
      console.error(`❌ CSS syntax error in ${relPath}:`);
      console.error(`   Mismatched braces: ${openBraces} open, ${closeBraces} close`);
      process.exit(1);
    }

    // 错误检查 3: 检测常见语法错误
    const lines = cssText.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      // 检测未闭合的字符串
      const singleQuotes = countUnescapedQuotes(line, "'");
      const doubleQuotes = countUnescapedQuotes(line, '"');

      if (singleQuotes % 2 !== 0 || doubleQuotes % 2 !== 0) {
        console.warn(`⚠️  Possible unclosed string in ${relPath}:${i + 1}`);
        console.warn(`   ${line}`);
      }
    }

    console.log(`✅ ${relPath}`);
  }

  // 阶段 2: 合并 CSS 文件
  console.log("\n🔨 Building styles.css...");
  for (const relPath of CSS_MERGE_ORDER) {
    const fullPath = resolve(ROOT, relPath);
    const cssText = readFileSync(fullPath, "utf-8");
    if (relPath === "css/ui/workspace.css") {
      // Keep the release self-contained even when installed by a plugin updater.
      const landscape = readFileSync(resolve(ROOT, "css/overlays/shanyin-pavilion.png")).toString("base64");
      parts.push(cssText
        .replace("../overlays/shanyin-pavilion.png", `data:image/png;base64,${landscape}`)
        .replace(/\.\.\/overlays\/project-art\/([a-z]+)\.jpg/g, (_, kind) => {
          const art = readFileSync(resolve(ROOT, `css/overlays/project-art/${kind}.jpg`));
          return `data:image/jpeg;base64,${art.toString("base64")}`;
        }));
    } else {
      parts.push(cssText);
    }
  }

  const output = parts.join("\n\n");

  const distDir = resolve(ROOT, "dist");
  if (!existsSync(distDir)) {
    mkdirSync(distDir, { recursive: true });
  }

  const outputPath = resolve(distDir, "styles.css");
  writeFileSync(outputPath, output, "utf-8");

  const sizeKB = Math.round(Buffer.byteLength(output, "utf-8") / 1024);
  console.log(`\n✅ Built styles.css: ${sizeKB} KB`);
}

build();
