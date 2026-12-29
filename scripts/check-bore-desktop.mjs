// Explicit, local, read-only smoke test. Opens the Bore view and settings, never sends a prompt.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
async function inspect(app) {
  if (app.vault.getName() !== "Zendian_test") throw Error("Wrong vault");
  const wait = n => new Promise(resolve => setTimeout(resolve,n));
  const plugin = app.plugins.plugins.zendian;
  await plugin.bore.ready;
  const views = () => app.workspace.getLeavesOfType("zendian-bore-view");
  if (!views().length) app.commands.executeCommandById("zendian-bore:open-view");
  await wait(800);
  const patrol = plugin.bore.patrol;
  const before = JSON.stringify(patrol.history());
  const enabled = patrol.enabled;
  const bell = views()[0].view.containerEl.querySelector('button[aria-label="智能管家"]');
  if (!bell) throw Error("Missing local review control");
  const intervalControl = () => document.querySelector('select[aria-label="本机巡检间隔"]');
  const allowed=!!patrol.gateway.permit();
  const header=views()[0].view.containerEl.querySelector('.zendian-bore-overview');
  const summary=header.querySelector('button'),entry=bell;
  if(!entry.offsetWidth||header.innerText.includes('智能管家'))throw Error("Missing steward entry");
  const expanded=summary.getAttribute('aria-expanded');
  summary.click();
  if(expanded===summary.getAttribute('aria-expanded'))throw Error("Summary not interactive");
  summary.click();
  const view=views()[0].view;
  const active=()=>view.tabManager.getActiveTab();
  const steward=()=>view.plugin.getConversationSummary(active().conversationId)?.boreKind==='steward';
  if(!active().controllers.drafts.isEmpty||active().state.isStreaming)throw Error('busy');
  if(!steward())entry.click();
  for(let n=0;n<100&&(entry.disabled||!steward());n++)await wait(80);
  await wait(300);
  if(!steward()||!active().dom.inputEl.offsetWidth||view.contentEl.querySelector('.zendian-bore-steward input'))throw Error('not native');
  const review=[...header.querySelectorAll('button')].find(b=>b.textContent==='巡检记录');
  if(!review?.offsetWidth)throw Error('missing review');
  const identity=active().conversationId;
  const nativeCount=(await view.plugin.loadConversationList()).filter(c=>c.boreKind==='steward'&&!c.isArchived).length;
  if(nativeCount!==1)throw Error('duplicate steward');
  if(header.querySelector(".bore-ledger")?.hasChildNodes())review.click();
  review.click();
  for (let n=0;n<30 && (!document.body.innerText.includes("般若本机只读巡检") || (allowed && !intervalControl()));n++) await wait(100);
  const activity = document.body.innerText.includes("般若本机只读巡检") &&
    enabled === patrol.enabled && before === JSON.stringify(patrol.history());
  const interval = intervalControl();
  const controls = interval ? [...interval.options].map(o=>o.value) : [];
  if(header.querySelector(".bore-ledger")?.hasChildNodes())review.click();
  await app.setting.open();
  try {
    await app.setting.openTabById("zendian");
    await wait(550);
    const root = app.setting.activeTab.containerEl;
    root.querySelector('[data-tab-id="bore"]').click();
    const tabs = [...root.querySelectorAll(".zendian-bore-settings-tabs button")];
    tabs[1].click();
    await wait(300);
    return JSON.stringify({
      native:identity===active().conversationId, nativeCount, activity, enabled, controls, allowed, locale: plugin.bore.settings.locale,
      view: views()[0]?.view.getDisplayText(),
      composer: !!views()[0]?.view.containerEl.querySelector(".zendian-bore-input"),
      tabs: tabs.length,
      providers: ["Claude","Codex","Pi","DeepSeek","OpenCode","Grok","Antigravity"].filter(s=>[...root.querySelectorAll('select[aria-label="当前提供商"] option')].some(o=>o.textContent.includes(s))),
      claudianEnabled: !!app.plugins.plugins.realclaudian
    });
  } finally { app.setting.close(); }
}
const out = execFileSync("obsidian",["vault=Zendian_test","eval","code=("+inspect.toString()+")(app)"],{encoding:"utf8",timeout:30000});
const result = JSON.parse(out.split("\n").find(line=>line.startsWith("=> {")).slice(3));
console.log(result);
assert.equal(result.view,"般若 Bore");
assert.ok(result.composer&&result.native);
assert.equal(result.activity,true);
assert.deepEqual(result.controls,result.allowed ? ["1","6","24"] : []);
assert.equal(result.tabs,7);
assert.equal(result.providers.length,7);
