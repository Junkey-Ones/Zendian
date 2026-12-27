import type { App } from "obsidian";

const pinsKey = "zendian:project-pins";
const visitsKey = "zendian:project-visits";

function read(app: App, key: string): unknown[] {
  try {
    const value: unknown = app.loadLocalStorage(key);
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

export function projectPins(app: App): Set<string> {
  return new Set(read(app, pinsKey).filter((id): id is string => typeof id === "string"));
}

export function toggleProjectPin(app: App, id: string): void {
  const pins = projectPins(app);
  if (!pins.delete(id)) pins.add(id);
  app.saveLocalStorage(pinsKey, [...pins]);
}

export function projectVisits(app: App): Map<string, number> {
  const visits = new Map<string, number>();
  for (const entry of read(app, visitsKey)) {
    if (Array.isArray(entry) && typeof entry[0] === "string" && Number.isFinite(entry[1])) {
      visits.set(entry[0], entry[1]);
    }
  }
  return visits;
}

export function recordProjectVisit(app: App, id: string): void {
  if (!id) return;
  const visits = projectVisits(app);
  visits.delete(id);
  visits.set(id, Date.now());
  try {
    app.saveLocalStorage(visitsKey, [...visits].slice(-100));
  } catch { /* 本地存储不可用时仍允许打开项目。 */ }
}
