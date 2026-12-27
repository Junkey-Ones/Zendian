import type { PluginSettings } from "../types/settings.types";

interface SettingBase {
  id: string;
  titleZh: string;
  descZh?: string;
  keywords?: string[];
  advanced?: boolean;
  visible?: (s: PluginSettings) => boolean;
}

interface ToggleDef extends SettingBase {
  type: "toggle";
  get: (s: PluginSettings) => boolean;
  set: (s: PluginSettings, val: boolean) => Partial<PluginSettings>;
}

interface SelectDef extends SettingBase {
  type: "select";
  get: (s: PluginSettings) => string;
  set: (s: PluginSettings, val: string) => Partial<PluginSettings>;
  options?: { label: string; value: string }[];
}

interface NumberDef extends SettingBase {
  type: "number";
  get: (s: PluginSettings) => number;
  set: (s: PluginSettings, val: number) => Partial<PluginSettings>;
  min?: number;
  max?: number;
  step?: number;
  format?: string;
}

interface SliderDef extends SettingBase {
  type: "number-slider";
  get: (s: PluginSettings) => number;
  set: (s: PluginSettings, val: number) => Partial<PluginSettings>;
  min: number;
  max: number;
  step: number;
  format?: string;
}

interface TextDef extends SettingBase {
  type: "text" | "color";
  get: (s: PluginSettings) => string;
  set: (s: PluginSettings, val: string) => Partial<PluginSettings>;
  placeholder?: string;
}

interface ButtonDef extends SettingBase {
  type: "button";
  buttonText: string;
  get: (s: PluginSettings) => boolean;
  set: (s: PluginSettings, val: boolean) => Partial<PluginSettings>;
}

export type SettingDef = ToggleDef | SelectDef | NumberDef | SliderDef | TextDef | ButtonDef;

/** 同一模块内的后续 setter 必须看到前面已恢复的字段。 */
export function buildResetPatch(
  current: PluginSettings, defaults: PluginSettings, defs: readonly SettingDef[],
): Partial<PluginSettings> {
  const draft = { ...current };
  const updates: Partial<PluginSettings> = {};
  for (const def of defs) {
    if (def.type === "button") continue;
    const patch = def.set(draft, def.get(defaults) as never);
    Object.assign(draft, patch);
    Object.assign(updates, patch);
  }
  return updates;
}

export function matchesSetting(def: SettingDef, terms: string[], path: string): boolean {
  const text = [path, def.titleZh, def.descZh, def.id, ...(def.keywords ?? [])].join(" ").toLowerCase();
  return terms.every((term) => text.includes(term));
}
