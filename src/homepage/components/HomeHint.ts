import type { boreProjectGateway } from "../../services/bore-project-gateway";
import { formatDate } from "../../utils/date";

type Gateway = ReturnType<typeof boreProjectGateway>;
type Overview = Awaited<ReturnType<Gateway["overview"]>>;
export interface HomeSource {
  gateway: Gateway;
  revision: number;
  advice?(items: Overview["actions"]): {at:number;index:number;text:string}|undefined;
  order(items: Overview["actions"]): number | undefined;
}

// Poll only the in-memory lease. Read the overview once per source change or local day.
export function mountHomeHint(card: HTMLElement, source: () => HomeSource | undefined) {
  let gateway: Gateway | undefined;
  let key = "";
  let data: Overview | undefined;
  let button: HTMLButtonElement | undefined;
  let shown = "";
  let generation = 0;
  const clear = () => {
    button?.remove();
    button = undefined;
    shown = "";
  };
  const visibleSource = () => card.isConnected && !card.closest("[hidden]") &&
    !card.ownerDocument.hidden && card.isShown?.() !== false ? source() : undefined;
  const lease = (s = visibleSource()) => {
    if (!s || s.gateway !== gateway) return "";
    const grant = s?.gateway.patrol.permit()?.grant;
    return grant ? JSON.stringify([grant, s.gateway.access(), s.revision, formatDate(new Date())]) : "";
  };
  const tick = () => {
    const s = visibleSource();
    const replaced = gateway !== s?.gateway;
    gateway = s?.gateway;
    const next = s ? lease(s) : "";
    if (replaced || key !== next) {
      clear();
      key = next;
      data = undefined;
      const ticket = ++generation;
      if (s && next) void s.gateway.overview(undefined, true).then(result => {
        if (generation !== ticket) return;
        if (lease() !== next) {
          key = "";
          return;
        }
        data = result;
        tick();
      }).catch(() => {});
    }
    if (!s || !data || !next) return;
    const snapshot = data;
    const selected = (current?: HomeSource) => {
      const i = current?.order(snapshot.actions);
      return i !== undefined && snapshot.actions[i]?.homeEligible ? i : undefined;
    };
    const index = selected(s);
    const item = index === undefined ? snapshot.recommendation : snapshot.actions[index];
    const open = s.gateway.patrol.openProject;
    if (!open || !item?.version || !item.isCurrent()) return clear();
    const report=s.advice?.(snapshot.actions);
    const ai=report&&report.index===index?report:undefined;
    const label = index === undefined ? "本机规则" : ai?"AI 建议 · "+new Date(ai.at).toLocaleString():"AI 辅助排序";
    if (shown === label + index) return;
    clear();
    shown = label + index;
    const title = "进入项目 · " + item.project + " · " + item.title + " · " + item.reason + " · " + label;
    const row = button = card.createEl("button", {cls:"zd-home-hint",attr:{type:"button",title,"aria-label":title}});
    card.querySelector(".zd-focus")?.before(row);
    row.createEl("strong",{text:"→ " + item.project});
    row.createSpan({text:ai?.text??item.reason.replace(/^\d{4}-(\d{2})-(\d{2})/, "$1/$2")});
    if (index !== undefined) row.createEl("small",{text:label});
    const valid = () => row.isConnected && row === button && lease() === next &&
      selected(source()) === index && item.isCurrent();
    row.onclick = async () => {
      row.disabled = true;
      try {
        if (!valid()) throw Error();
        const check = await item.validate();
        if (!valid() || !check()) throw Error();
        await open(item.projectId,item.taskId,valid,() => valid() && check());
      } catch {
        if (button === row) {
          clear();
          if (lease() === next && selected(source()) === index) data = undefined;
        }
      } finally { row.disabled = false; }
    };
  };
  const timer = window.setInterval(tick, 2000);
  tick();
  return () => { ++generation; window.clearInterval(timer); clear(); };
}
