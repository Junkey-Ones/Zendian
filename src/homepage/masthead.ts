/** Use the device's local calendar, including after waking from sleep. */
export function mastheadText(now: Date, name = "") {
  const hour = now.getHours();
  const phrase = hour < 5 || hour >= 23 ? "夜深了"
    : hour < 9 ? "早上好"
    : hour < 12 ? "上午好"
    : hour < 14 ? "中午好"
    : hour < 18 ? "下午好" : "晚上好";
  const user = name.trim();
  return {
    greeting: user ? phrase + "，" + user : phrase,
    date: `${now.getMonth() + 1}月${now.getDate()}日 · 星期${"日一二三四五六"[now.getDay()]}`,
  };
}
