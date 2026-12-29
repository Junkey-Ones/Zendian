import { FileSystemAdapter, Notice, Platform, type App } from "obsidian";

/** External clients point to this vault's installed, version-matched bridge. */
export function renderAssistantConnection(host: HTMLElement, app: App, pluginDir: string): void {
  const panel = host.createEl("details", { cls: "zd-ai-connection" });
  const title = panel.createEl("summary");
  title.createEl("strong", { text: "仓库智能管家" });
  title.createSpan({ text: "MCP 与命令行接入" });
  const adapter = app.vault.adapter;
  if (!Platform.isDesktopApp || !(adapter instanceof FileSystemAdapter)) {
    panel.createEl("p", { text: "请在桌面版 Obsidian 中连接本地工具。" });
    return;
  }
  const path = pluginDir + "/zendian-mcp.mjs";
  panel.createEl("p", { text: "使用 Node.js 20+ 和 Obsidian CLI。保持本仓库打开，在 Claudian 或其他 MCP 客户端添加本地 stdio 服务。笔记正文需下方单独授权。" });
  const info = panel.createDiv({ cls: "zd-ai-connection-status", text: "检查本地桥接文件…" });
  const actions = panel.createDiv("zd-ai-connection-actions");
  const buttons = [false, true].map(write => {
    const button = actions.createEl("button", { text: write ? "复制需确认的读写配置" : "复制只读配置", attr: { type: "button" } });
    button.disabled = true;
    button.addEventListener("click", async () => {
      const args = [adapter.getBasePath() + "/" + path, "--vault", app.vault.getName()];
      if (write) args.push("--write");
      const config = { mcpServers: { zendian: { command: "node", args } } };
      try {
        await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
        new Notice("已复制 MCP 配置，请合并到客户端现有配置");
      } catch { new Notice("无法访问剪贴板，请检查系统权限"); }
    });
    return button;
  });
  void adapter.exists(path).then(found => {
    info.setText(found ? "已找到本地脚本 · 连接后调用 getCapabilities 验证权限" : "缺少 zendian-mcp.mjs，请将同版本脚本放到插件目录。");
    for (const button of buttons) button.disabled = !found;
  }).catch(() => info.setText("无法检查本地脚本，请检查插件安装目录。"));
}
