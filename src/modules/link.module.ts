/**
 * 链接模块
 * 装饰样式、悬停效果、外部链接滤镜
 */

import type { IFeatureModule, ModuleContext } from "../types/module.types";
import type { PluginSettings } from "../types/settings.types";
import { setCSSVar, removeCSSVar } from "../utils/dom";

function decoration(value: string): string {
  if (value === "dotted") return "underline dotted";
  return value === "none" ? "none" : "underline";
}

const CSS_VARS = [
  "--zd-link-offset",
  "--zd-external-offset",
  "--link-decoration",
  "--link-decoration-hover",
  "--link-decoration-thickness",
  "--link-external-decoration",
  "--link-external-decoration-hover",
];

export class LinkModule implements IFeatureModule {
  readonly id = "link";
  readonly name = "链接";

  async load(ctx: ModuleContext): Promise<void> {
    this.apply(ctx.getSettings().link);
  }

  unload(): void {
    for (const v of CSS_VARS) removeCSSVar(document.body, v);
  }

  onSettingsChanged(changedKeys: string[], settings: PluginSettings): void {
    if (changedKeys.includes("link")) {
      this.apply(settings.link);
    }
  }

  private apply(s: PluginSettings["link"]): void {
    applyLinkStyle(document.body, s);
  }
}

export function applyLinkStyle(el: HTMLElement, s: PluginSettings["link"]): void {
  setCSSVar(el, "--zd-link-offset", s.decoration === "underline-offset" ? ".2em" : "auto");
  setCSSVar(el, "--zd-external-offset", s.externalDecoration === "underline-offset" ? ".2em" : "auto");
  setCSSVar(el, "--link-decoration", decoration(s.decoration));
  setCSSVar(el, "--link-decoration-hover", decoration(s.decorationHover));
  setCSSVar(el, "--link-decoration-thickness", s.decorationThickness);
  setCSSVar(el, "--link-external-decoration", decoration(s.externalDecoration));
  setCSSVar(el, "--link-external-decoration-hover", decoration(s.externalDecorationHover));
}
