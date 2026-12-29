import { execFileSync } from "node:child_process";
import { copyFile, readFile } from "node:fs/promises";
import esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const prod = process.argv[2] === "production";

// Keep the upstream SDK transforms intact. Only the desktop branch evaluates this factory.
const bore = path.join(projectRoot, "vendor/bore");
execFileSync(process.execPath, ["esbuild.config.mjs", "production"], { cwd: bore, stdio: "inherit" });
const asset = async name => (await readFile(path.join(bore,name),"utf8")).replaceAll("claudian-", "zendian-bore-");
const factory = `function loadBoreDesktop(){
  const module = {exports:{}};
  (function(module,exports){${await asset("main.js")}
  })(module,module.exports);
  return { Runtime:module.exports.default, css:${JSON.stringify(await asset("styles.css"))} };
}`;

const context = await esbuild.context({
  footer: { js: factory },
  absWorkingDir: projectRoot,
  entryPoints: [path.join(projectRoot, "src/main.ts")],
  bundle: true,
  // Obsidian provides the CodeMirror runtime used by MarkdownView. Keeping
  // both packages external prevents extension values from being created by a
  // second bundled @codemirror/state instance and rejected at editor startup.
  external: ["obsidian", "@codemirror/view", "@codemirror/state"],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  loader: {
    ".png": "dataurl",
    ".jpg": "dataurl",
    ".jpeg": "dataurl",
  },
  outfile: path.join(projectRoot, "dist/main.js"),
  minify: prod,
});

if (prod) {
  await context.rebuild();
  await copyFile(path.join(projectRoot, "scripts/zendian-mcp.mjs"), path.join(projectRoot, "dist/zendian-mcp.mjs"));
  process.exit(0);
} else {
  await context.watch();
}
