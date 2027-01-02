import { ProjectRegistry } from "../homepage/services/ProjectRegistry";
import { App, Notice, setIcon, type TFile } from "obsidian";
import type { EventBus } from "../core/event-bus";
import { Events } from "../core/event-bus";
import type { SettingsManager } from "../core/settings-manager";
import type {
  ActiveFocusSession,
  FocusSessionRecord,
} from "../services/ActivityLogService";
import type { ActivityLogService } from "../services/ActivityLogService";
import type { PluginSettings } from "../types/settings.types";
import { createContentPanel } from "../ui/content-panel";
import { ContentPanels } from "../ui/popout-form";
import { resolveFocusProject, type FocusProjectCandidate } from "./focus-project";

interface BreakState {
  status: "running" | "paused";
  plannedSeconds: number;
  elapsedSeconds: number;
  activeStartedAt?: number;
}

export class FocusClockController {
  private panelEl: HTMLElement | null = null;
  private readonly panels = new ContentPanels();
  private panelOpening = false;
  private focusTimer: number | null = null;
  private panelGeneration = 0;
  private disposed = false;
  private closeAction: (() => void) | null = null;
  private heading: HTMLElement | null = null;
  private footer: HTMLElement | null = null;
  private sourceFile?: { file: TFile; path: string; basename: string };
  private targetDraft?: string;
  private breakDraft?: { enabled: boolean; value: string };
  private showingEndConfirmation = false;
  private ticker: number | null = null;
  private animationFrame: number | null = null;
  private dialEl: HTMLElement | null = null;
  private dialTimeEl: HTMLElement | null = null;
  private dialLabelEl: HTMLElement | null = null;
  private controlsEl: HTMLElement | null = null;
  private actionStageEl: HTMLElement | null = null;
  private settingsUnsub: (() => void) | null = null;
  private session: ActiveFocusSession | null = null;
  private breakState: BreakState | null = null;
  private selectedMinutes = 25;
  private durationChosen = false;
  private readonly chimes = new Map<number, AudioContext>();
  private customDurationSelected = false;
  /** undefined = follow active file; null = explicitly unassigned. */
  private projectSelection: string | null | undefined;
  private temporarilyEnabledFocusMode = false;
  private completionFlashTimer: number | null = null;

  constructor(
    private app: App,
    private statusEl: HTMLElement,
    private settingsManager: SettingsManager,
    private events: EventBus,
    private activityLog: ActivityLogService,
  ) {}

  load(): void {
    this.disposed = false;
    this.statusEl.addClass("zendian-focus-clock-status");
    this.selectedMinutes = this.settingsManager.getSettings().editorEnhance.focusClockDefaultMinutes;
    this.session = this.activityLog.getActiveFocusSession();

    if (this.session) {
      if (this.getFocusRemainingSeconds() <= 0) this.completeFocusSession("completed", true);
      else {
        this.applyTemporaryFocusMode(true);
        document.body.addClass("zendian-focus-clock-active");
        if (this.session.status === "running") this.startTicker();
      }
    }

    this.settingsUnsub = this.events.on(
      Events.SETTINGS_CHANGED,
      (changedKeys: string[], settings: PluginSettings) => {
        if (!changedKeys.includes("editorEnhance")) return;
        if (!this.durationChosen && !this.panelEl) this.selectedMinutes = settings.editorEnhance.focusClockDefaultMinutes;
        if (this.session) this.applyTemporaryFocusMode(true);
        this.renderStatus();
      },
    );
    this.renderStatus();
  }

  unload(): void {
    this.disposed = true;
    this.releasePanel();
    this.panels.closeAll();
    this.stopTicker();
    if (this.completionFlashTimer !== null) window.clearTimeout(this.completionFlashTimer);
    this.completionFlashTimer = null;
    for (const [timer, context] of this.chimes) {
      window.clearTimeout(timer);
      void context.close().catch(() => {});
    }
    this.chimes.clear();
    this.settingsUnsub?.();
    this.settingsUnsub = null;
    this.applyTemporaryFocusMode(false);
    document.body.removeClass("zendian-focus-clock-active");
    this.statusEl.empty();
  }

  openPanel(showEndConfirmation = false): void {
    if (this.disposed) return;
    const settings = this.settingsManager.getSettings();
    if (!settings.editorEnhance.focusClockEnabled && !this.session && !this.breakState) {
      new Notice("请先在 ZENdian 设置中启用专注时钟");
      return;
    }
    if (this.panelEl) {
      if (showEndConfirmation && this.session) {
        this.renderFocusActions(true);
      } else this.closeAction?.();
      return;
    }
    if (showEndConfirmation && this.session) this.showingEndConfirmation = true;
    if (this.panelOpening) return;
    this.panelOpening = true;
    const generation = ++this.panelGeneration;
    this.captureSource();
    const trigger = this.statusEl.querySelector<HTMLElement>("button") ?? this.statusEl;
    const title = "专注时钟";
    void this.panels.open(this.app, {
      key: "focus-clock", title, trigger,
      newWindow: settings.mobile.openPanelsInNewWindow ?? true,
      size: { width: 398, height: 558 },
      onClose: () => {
        if (generation !== this.panelGeneration) return;
        const separate = this.panelEl?.ownerDocument !== trigger.ownerDocument;
        this.releasePanel();
        if (separate) this.settleFocus();
        const doc = trigger.ownerDocument;
        if (!trigger.isConnected && doc.activeElement === doc.body) {
          this.statusEl.querySelector("button")?.focus({ preventScroll: true });
        }
      },
      render: (root, close) => {
        if (this.disposed || generation !== this.panelGeneration) { close(); return; }
        const { panel, main, actions, heading } = createContentPanel(root, { title, icon: "timer", actions: true });
        panel.addClass("zd-clock");
        this.panelEl = main;
        this.footer = actions;
        this.heading = heading.querySelector("h2");
        this.closeAction = close;
        this.renderCurrentPanel();
        return () => {
          if (!this.showingEndConfirmation || !this.session || generation !== this.panelGeneration) return false;
          this.renderFocusActions(false);
          return true;
        };
      },
    }).catch(() => {
      if (generation === this.panelGeneration) {
        this.releasePanel();
        new Notice("无法打开专注时钟，请重试");
      }
    }).finally(() => {
      if (generation !== this.panelGeneration) return;
      this.panelOpening = false;
      if (this.panelEl && this.panelEl.ownerDocument !== trigger.ownerDocument) this.settleFocus();
    });
  }

  // Obsidian can reset focus to body while revealing or detaching the leaf.
  private settleFocus(): void {
    const generation = this.panelGeneration;
    if (this.focusTimer !== null) window.clearTimeout(this.focusTimer);
    this.focusTimer = window.setTimeout(() => {
      this.focusTimer = null;
      if (this.disposed || generation !== this.panelGeneration) return;
      const root = this.panelEl?.closest(".zd-clock") ?? this.statusEl;
      const doc = root.ownerDocument;
      if (doc.activeElement !== doc.body) return;
      const target = root.querySelector<HTMLElement>(".is-selected, .is-confirming button, input[aria-label='自定义专注分钟数']")
        ?? root.querySelector<HTMLElement>("button:not(:disabled)");
      target?.focus({ preventScroll: true });
    }, 120);
  }

  private captureSource(): void {
    const file = this.app.workspace.getActiveFile();
    this.sourceFile = file ? { file, path: file.path, basename: file.basename } : undefined;
  }

  private releasePanel(): void {
    ++this.panelGeneration;
    if (this.focusTimer !== null) window.clearTimeout(this.focusTimer);
    this.focusTimer = null;
    this.panelOpening = false;
    this.stopPanelAnimation();
    this.resetPanelElements();
    this.panelEl = this.footer = this.heading = null;
    this.closeAction = null;
    this.showingEndConfirmation = false;
  }

  private renderPanelHeader(title: string): void {
    if (this.heading) this.heading.textContent = this.heading.title = title;
  }

  private renderCurrentPanel(): void {
    this.resetPanelElements();
    if (this.session) this.renderFocusDetail();
    else if (this.breakState) this.renderBreakDetail();
    else this.renderSetup();
  }

  togglePause(): void {
    if (this.disposed) return;
    if (this.session) {
      if (this.session.status === "running") this.pauseFocus();
      else this.resumeFocus();
      return;
    }
    if (this.breakState) {
      if (this.breakState.status === "running") {
        this.breakState.elapsedSeconds += (Date.now() - (this.breakState.activeStartedAt ?? Date.now())) / 1000;
        this.breakState.status = "paused";
        delete this.breakState.activeStartedAt;
        this.stopTicker();
      } else {
        this.breakState.status = "running";
        this.breakState.activeStartedAt = Date.now();
        this.startTicker();
      }
      this.renderStatus();
      if (this.panelEl) this.renderBreakDetail();
    }
  }

  private renderStatus(): void {
    this.statusEl.empty();
    const enabled = this.settingsManager.getSettings().editorEnhance.focusClockEnabled;
    this.statusEl.toggleClass("is-hidden", !enabled && !this.session && !this.breakState);
    if (!enabled && !this.session && !this.breakState) return;

    if (!this.session && !this.breakState) {
      const button = this.createStatusIconButton(
        this.statusEl,
        "timer",
        "打开专注时钟",
        () => this.openPanel(),
        "zendian-focus-clock-entry",
      );
      button.toggleClass("is-complete", this.completionFlashTimer !== null);
      if (this.completionFlashTimer !== null) {
        button.empty();
        setIcon(button, "check");
      }
      return;
    }

    const isBreak = Boolean(this.breakState);
    const main = this.statusEl.createEl("button", {
      cls: "zendian-focus-clock-time",
      attr: { type: "button", title: isBreak ? "查看休息计时" : "查看专注进度", "aria-label": isBreak ? "查看休息计时" : "查看专注进度" },
    });
    setIcon(main, isBreak ? "coffee" : "timer");
    main.createSpan({ cls: "zendian-focus-clock-time-text" });
    this.updateStatusTime();
    main.addEventListener("click", () => { if (main.isConnected) this.openPanel(); });

    const paused = isBreak ? this.breakState!.status === "paused" : this.session!.status === "paused";
    this.createStatusIconButton(
      this.statusEl,
      paused ? "play" : "pause",
      paused ? "继续" : "暂停",
      () => this.togglePause(),
    );
    this.createStatusIconButton(
      this.statusEl,
      isBreak ? "skip-forward" : "square",
      isBreak ? "结束休息" : "结束专注",
      () => isBreak ? this.endBreak() : this.openEndConfirmation(),
    );
  }

  private updateStatusTime(): void {
    const button = this.statusEl.querySelector<HTMLElement>(".zendian-focus-clock-time");
    if (!button) return;
    const remaining = this.breakState ? this.getBreakRemainingSeconds() : this.getFocusRemainingSeconds();
    const total = this.breakState?.plannedSeconds ?? this.session?.plannedSeconds ?? 1;
    button.querySelector(".zendian-focus-clock-time-text")?.setText(this.formatClock(remaining));
    button.style.setProperty("--zd-focus-progress", Math.max(0, Math.min(1, 1 - remaining / total)) * 360 + "deg");
  }

  private renderSetup(): void {
    if (!this.panelEl) return;
    this.stopPanelAnimation();
    this.resetPanelElements();
    this.panelEl.removeClass("is-focus-session");
    this.panelEl.addClass("is-setup-session");
    this.panelEl.empty();
    this.renderPanelHeader("专注时钟");

    const dial = this.panelEl.createDiv("zendian-focus-clock-dial");
    dial.style.setProperty("--zd-focus-progress", "0deg");
    this.dialEl = dial;
    this.dialTimeEl = dial.createDiv({ cls: "zendian-focus-clock-dial-time", text: this.formatClock(this.selectedMinutes * 60) });
    this.dialLabelEl = dial.createDiv({ cls: "zendian-focus-clock-dial-label", text: "准备专注" });

    const controls = this.panelEl.createDiv("zendian-focus-clock-controls");
    this.controlsEl = controls;
    const generation = this.panelGeneration;
    const live = () => generation === this.panelGeneration && this.controlsEl === controls &&
      controls.isConnected && !this.disposed && !this.session && !this.breakState;
    const presets = controls.createDiv({ cls: "zendian-focus-clock-presets", attr: { role: "group", "aria-label": "选择专注时长" } });
    for (const minutes of [25, 50, 90]) {
      const button = presets.createEl("button", { text: `${minutes}`, attr: { type: "button", "aria-label": `${minutes} 分钟` } });
      button.toggleClass("is-selected", !this.customDurationSelected && minutes === this.selectedMinutes);
      button.addEventListener("click", () => {
        if (!live() || controls.inert) return;
        this.durationChosen = true;
        this.selectedMinutes = minutes;
        this.customDurationSelected = false;
        this.renderSetup();
        this.panelEl?.querySelector<HTMLElement>(".is-selected")?.focus();
      });
    }
    const customSlot = presets.createDiv("zendian-focus-clock-custom-slot");
    const openCustomInput = (): void => {
      if (controls.inert || this.controlsEl !== controls) return;
      customSlot.empty();
      const custom = customSlot.createEl("input", {
        type: "number",
        value: this.customDurationSelected ? String(this.selectedMinutes) : "",
        placeholder: "输入分钟",
        attr: { min: "1", max: "180", step: "1", "aria-label": "自定义专注分钟数" },
      });
      const applyCustomValue = (): boolean => {
        if (!live()) return false;
        const value = Number(custom.value);
        if (!Number.isFinite(value) || value < 1) return false;
        this.selectedMinutes = Math.max(1, Math.min(180, Math.round(value)));
        this.durationChosen = true;
        this.customDurationSelected = true;
        custom.value = String(this.selectedMinutes);
        this.dialTimeEl!.textContent = this.formatClock(this.selectedMinutes * 60);
        presets.querySelectorAll("button").forEach((button) => button.removeClass("is-selected"));
        return true;
      };
      custom.addEventListener("input", () => { applyCustomValue(); });
      custom.addEventListener("change", () => { applyCustomValue(); });
      custom.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && applyCustomValue()) custom.blur();
      });
      custom.focus();
      custom.select();
    };
    if (this.customDurationSelected) openCustomInput();
    else {
      const customButton = customSlot.createEl("button", {
        text: "自定义",
        attr: { type: "button", "aria-label": "输入自定义专注时长" },
      });
      customButton.addEventListener("click", openCustomInput);
    }

    if (controls.ownerDocument.activeElement === controls.ownerDocument.body) {
      (presets.querySelector<HTMLElement>(".is-selected") ?? presets.querySelector("button"))?.focus();
    }
    const activeFile = this.sourceFile;
    const projectField = controls.createDiv("zendian-focus-clock-field");
    projectField.createEl("label", { text: "归属项目（可选）" });
    const projectSelect = projectField.createEl("select", { attr: { "aria-label": "归属项目（可选）" } });
    projectSelect.createEl("option", { value: "", text: "正在读取项目…" });
    projectSelect.disabled = true;
    const targetField = controls.createDiv("zendian-focus-clock-field");
    targetField.createEl("label", { text: "专注目标" });
    const targetInput = targetField.createEl("input", {
      type: "text", value: this.targetDraft ?? activeFile?.basename ?? "",
      placeholder: "例如：完成方案初稿", attr: { maxlength: "120", "aria-label": "专注目标" },
    });
    targetInput.addEventListener("input", () => { if (live()) this.targetDraft = targetInput.value; });

    const breakMinutes = this.settingsManager.getSettings().editorEnhance.focusClockBreakMinutes;
    const breakRow = controls.createDiv({ cls: "zendian-focus-clock-break-row" });
    const breakToggle = breakRow.createEl("input", { type: "checkbox", attr: { "aria-label": "完成后休息" } });
    breakToggle.checked = this.breakDraft?.enabled ?? breakMinutes > 0;
    breakRow.createSpan({ text: "完成后休息" });
    const breakInput = breakRow.createEl("input", {
      type: "number", value: this.breakDraft?.value ?? String(Math.max(1, breakMinutes || 5)),
      attr: { min: "1", max: "30", step: "1", "aria-label": "休息分钟数" },
    });
    breakRow.createSpan({ cls: "zendian-focus-clock-unit", text: "分钟" });
    breakInput.disabled = !breakToggle.checked;
    const rememberBreak = () => {
      if (!live()) return;
      breakInput.disabled = !breakToggle.checked;
      this.breakDraft = { enabled: breakToggle.checked, value: breakInput.value };
    };
    breakToggle.addEventListener("change", rememberBreak);
    breakInput.addEventListener("input", rememberBreak);

    const startButton = this.footer!.createEl("button", {
      cls: "zendian-focus-clock-primary mod-cta", attr: { type: "button" },
    });
    setIcon(startButton, "play");
    startButton.createSpan({ text: "开始专注" });
    const discover = async (): Promise<FocusProjectCandidate[]> => {
      const result = await new ProjectRegistry(this.app).discover();
      return result.projects.filter(project => project.state === "ready" && !!project.projectId);
    };
    let displayedId: string | undefined;
    let loaded = false;
    const populate = async () => {
      startButton.disabled = true;
      try {
        const projects = await discover();
        if (!live()) return;
        const auto = resolveFocusProject(projects, undefined, activeFile?.path);
        projectSelect.empty();
        projectSelect.createEl("option", { value: "", text: "不归属项目" });
        for (const project of projects.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))) {
          projectSelect.createEl("option", { value: project.projectId!, text: project.name + " · " + project.folderPath });
        }
        const choice = this.projectSelection === undefined ? auto?.projectId : this.projectSelection;
        if (choice && !projects.some(project => project.projectId === choice)) {
          projectSelect.createEl("option", { value: choice, text: "原项目不可用，请重新选择" }).disabled = true;
        }
        projectSelect.value = choice ?? "";
        displayedId = choice ?? undefined;
        if (auto && activeFile?.file.extension === "home" && this.targetDraft === undefined) targetInput.value = auto.name;
        loaded = true;
        projectSelect.disabled = false;
      } catch {
        if (!live()) return;
        projectSelect.empty();
        projectSelect.createEl("option", { value: "", text: "读取失败，请重试" });
      } finally {
        if (live()) {
          startButton.disabled = false;
          startButton.querySelector("span")?.setText(loaded ? "开始专注" : "重新读取项目");
        }
      }
    };
    projectSelect.addEventListener("change", () => {
      if (!live()) return;
      displayedId = projectSelect.value || undefined;
      this.projectSelection = displayedId ?? null;
    });
    void populate();

    startButton.addEventListener("click", async () => {
      if (!live() || startButton.disabled) return;
      if (!loaded) { void populate(); return; }
      startButton.disabled = controls.inert = true;
      const selection = this.projectSelection;
      try {
        const projects = await discover();
        if (!live()) return;
        if (!this.settingsManager.getSettings().editorEnhance.focusClockEnabled) throw new Error("专注时钟已停用");
        const project = resolveFocusProject(projects, selection, activeFile?.path);
        if (selection !== this.projectSelection || (project?.projectId ?? undefined) !== displayedId) {
          throw new Error("项目归属已变化，请重新选择");
        }
        const targetLabel = targetInput.value.trim() || activeFile?.basename || "未命名专注";
        const targetPath = activeFile && targetLabel === activeFile.basename ? activeFile.path : undefined;
        if (activeFile && (selection === undefined || targetPath) &&
            (activeFile.file.path !== activeFile.path || this.app.vault.getAbstractFileByPath(activeFile.path) !== activeFile.file)) {
          throw new Error("目标文件已变化，请重新打开专注时钟");
        }
        const selectedBreak = breakToggle.checked ? Math.max(1, Math.min(30, Number(breakInput.value) || 5)) : 0;
        this.targetDraft = this.breakDraft = undefined;
        this.startFocus(this.selectedMinutes, targetLabel, targetPath, selectedBreak, project?.projectId || undefined, project?.name);
      } catch (error) {
        if (!live()) return;
        startButton.disabled = controls.inert = false;
        new Notice(error instanceof Error ? error.message : String(error));
      }
    });
  }

  private renderFocusDetail(showConfirmation = this.showingEndConfirmation): void {
    if (!this.panelEl || !this.session) return;
    this.stopPanelAnimation();
    this.resetPanelElements();
    this.panelEl.removeClass("is-setup-session");
    this.panelEl.addClass("is-focus-session");
    this.panelEl.empty();
    this.renderPanelHeader(this.session.status === "paused" ? "专注已暂停" : "正在专注");
    const dial = this.panelEl.createDiv("zendian-focus-clock-dial");
    this.dialEl = dial;
    this.dialTimeEl = dial.createDiv({ cls: "zendian-focus-clock-dial-time" });
    this.dialLabelEl = dial.createDiv({ cls: "zendian-focus-clock-dial-label", text: this.session.status === "paused" ? "稍作停顿" : "保持此刻" });
    const controls = this.panelEl.createDiv("zendian-focus-clock-controls");
    this.controlsEl = controls;
    this.populateFocusControls(controls, showConfirmation);

    this.updatePanelProgress();
    if (this.session.status === "running") this.startPanelAnimation();

  }

  private renderBreakDetail(): void {
    if (!this.panelEl || !this.breakState) return;
    this.stopPanelAnimation();
    this.resetPanelElements();
    this.panelEl.removeClass("is-setup-session");
    this.panelEl.removeClass("is-focus-session");
    this.panelEl.empty();
    this.renderPanelHeader(this.breakState.status === "paused" ? "休息已暂停" : "休息一下");
    const dial = this.panelEl.createDiv("zendian-focus-clock-dial is-break");
    this.dialEl = dial;
    this.dialTimeEl = dial.createDiv({ cls: "zendian-focus-clock-dial-time" });
    dial.createDiv({ cls: "zendian-focus-clock-dial-label", text: "让眼睛离开屏幕" });
    const controls = this.panelEl.createDiv("zendian-focus-clock-controls");
    this.controlsEl = controls;
    const end = this.footer!.createEl("button", { cls: "zendian-focus-clock-secondary", attr: { type: "button" } });
    setIcon(end, "skip-forward");
    end.createSpan({ text: "结束休息" });
    if (end.ownerDocument.activeElement === end.ownerDocument.body) end.focus();
    const rest = this.breakState;
    end.addEventListener("click", () => { if (end.isConnected && rest === this.breakState) this.endBreak(); });
    this.updatePanelProgress();
    if (this.breakState.status === "running") this.startPanelAnimation();
  }

  private startFocus(minutes: number, targetLabel: string, targetPath: string | undefined, breakMinutes: number, projectId?: string, projectName?: string): void {
    if (this.session || this.breakState || this.disposed) return;
    const now = Date.now();
    this.session = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      status: "running",
      startedAt: now,
      plannedSeconds: Math.max(60, Math.round(minutes * 60)),
      targetLabel,
      targetPath,
      projectId,
      projectName,
      segments: [],
      activeSegmentStartedAt: now,
      breakMinutes,
    };
    this.activityLog.setActiveFocusSession(this.session);
    this.applyTemporaryFocusMode(true);
    document.body.addClass("zendian-focus-clock-active");
    this.startTicker();
    this.renderStatus();
    if (this.panelEl) this.renderFocusDetail();
  }

  private pauseFocus(): void {
    if (!this.session || this.session.status !== "running") return;
    this.finalizeActiveSegment(Date.now());
    this.session.status = "paused";
    this.activityLog.setActiveFocusSession(this.session);
    this.stopTicker();
    this.renderStatus();
    if (this.panelEl) this.refreshFocusPanelControls();
  }

  private resumeFocus(): void {
    if (!this.session || this.session.status !== "paused") return;
    this.session.status = "running";
    this.session.activeSegmentStartedAt = Date.now();
    this.activityLog.setActiveFocusSession(this.session);
    this.startTicker();
    this.renderStatus();
    if (this.panelEl) this.refreshFocusPanelControls();
  }

  private completeFocusSession(status: FocusSessionRecord["status"], natural: boolean): void {
    if (!this.session) return;
    const session = this.session;
    const endedAt = Date.now();
    // Build a completion snapshot first. Do not mutate the live session until
    // ActivityLogService accepts the record; a failed validation must leave a
    // retryable session instead of deleting its active segment and freezing it.
    const segments = session.segments.map(segment => ({ ...segment }));
    if (session.status === "running" && session.activeSegmentStartedAt !== undefined) {
      const completedSeconds = segments.reduce((sum, segment) => sum + (segment.end - segment.start) / 1000, 0);
      const remainingBeforeSegment = Math.max(0, session.plannedSeconds - completedSeconds);
      const exactEnd = Math.min(endedAt, session.activeSegmentStartedAt + remainingBeforeSegment * 1000);
      if (exactEnd > session.activeSegmentStartedAt) {
        segments.push({ start: session.activeSegmentStartedAt, end: exactEnd });
      }
    }
    const focusedSeconds = Math.round(segments.reduce((sum, segment) => sum + (segment.end - segment.start) / 1000, 0));
    const record: FocusSessionRecord = {
      id: session.id,
      startedAt: session.startedAt,
      endedAt,
      plannedSeconds: session.plannedSeconds,
      focusedSeconds,
      status,
      targetLabel: session.targetLabel,
      targetPath: session.targetPath,
      projectId: session.projectId,
      projectName: session.projectName,
    };
    if (!this.activityLog.recordFocusSession(record, segments)) {
      // Stop automatic retries when the clock/data is invalid, but retain the
      // session in a safe paused state so the user can inspect the clock and
      // resume or retry after correcting it.
      session.segments = segments;
      session.status = "paused";
      delete session.activeSegmentStartedAt;
      this.activityLog.setActiveFocusSession(session);
      this.stopTicker();
      this.renderStatus();
      if (this.panelEl) this.refreshFocusPanelControls();
      new Notice("专注时间段异常，未计入统计；会话已保留，请检查系统时间后重试");
      return;
    }
    session.segments = segments;
    delete session.activeSegmentStartedAt;
    const breakMinutes = natural && status === "completed" ? session.breakMinutes : 0;
    this.session = null;
    this.stopTicker();
    this.applyTemporaryFocusMode(false);
    document.body.removeClass("zendian-focus-clock-active");
    this.showingEndConfirmation = false;

    if (status === "abandoned") new Notice("本次专注已放弃");
    else {
      new Notice(`已记录 ${this.formatDuration(focusedSeconds)}专注时间`);
      this.playChime();
    }
    if (breakMinutes > 0) this.startBreak(breakMinutes);
    else {
      if (status !== "abandoned") this.flashCompletion();
      if (this.panelEl) { this.captureSource(); this.renderSetup(); }
    }
    this.renderStatus();
  }

  private startBreak(minutes: number): void {
    this.breakState = {
      status: "running",
      plannedSeconds: minutes * 60,
      elapsedSeconds: 0,
      activeStartedAt: Date.now(),
    };
    document.body.addClass("zendian-focus-clock-active");
    this.startTicker();
    if (this.panelEl) this.renderBreakDetail();
  }

  private endBreak(completed = false): void {
    this.breakState = null;
    this.stopTicker();
    document.body.removeClass("zendian-focus-clock-active");
    if (completed) {
      new Notice("休息结束，可以开始下一轮专注");
      this.playChime();
      this.flashCompletion();
    }
    this.renderStatus();
    if (this.panelEl) { this.captureSource(); this.renderSetup(); }
  }

  private finalizeActiveSegment(now: number): void {
    if (!this.session?.activeSegmentStartedAt) return;
    const completedSeconds = this.session.segments.reduce((sum, segment) => sum + (segment.end - segment.start) / 1000, 0);
    const remainingBeforeSegment = Math.max(0, this.session.plannedSeconds - completedSeconds);
    const exactEnd = Math.min(now, this.session.activeSegmentStartedAt + remainingBeforeSegment * 1000);
    if (exactEnd > this.session.activeSegmentStartedAt) {
      this.session.segments.push({ start: this.session.activeSegmentStartedAt, end: exactEnd });
    }
    delete this.session.activeSegmentStartedAt;
  }

  private getFocusRemainingSeconds(): number {
    return Math.ceil(this.getFocusRemainingExactSeconds());
  }

  private getFocusRemainingExactSeconds(): number {
    if (!this.session) return 0;
    let elapsed = this.session.segments.reduce((sum, segment) => sum + (segment.end - segment.start) / 1000, 0);
    if (this.session.status === "running" && this.session.activeSegmentStartedAt) {
      elapsed += (Date.now() - this.session.activeSegmentStartedAt) / 1000;
    }
    return Math.max(0, this.session.plannedSeconds - elapsed);
  }

  private getBreakRemainingSeconds(): number {
    return Math.ceil(this.getBreakRemainingExactSeconds());
  }

  private getBreakRemainingExactSeconds(): number {
    if (!this.breakState) return 0;
    let elapsed = this.breakState.elapsedSeconds;
    if (this.breakState.status === "running" && this.breakState.activeStartedAt) {
      elapsed += (Date.now() - this.breakState.activeStartedAt) / 1000;
    }
    return Math.max(0, this.breakState.plannedSeconds - elapsed);
  }

  private startTicker(): void {
    if (this.ticker !== null) return;
    const timer = window.setInterval(() => {
      if (this.disposed || this.ticker !== timer) return;
      if (this.session && this.getFocusRemainingSeconds() <= 0) {
        this.completeFocusSession("completed", true);
        return;
      }
      if (this.breakState && this.getBreakRemainingSeconds() <= 0) {
        this.endBreak(true);
        return;
      }
      this.updateStatusTime();
    }, 1000);
    this.ticker = timer;
    this.startPanelAnimation();
  }

  private stopTicker(): void {
    if (this.ticker !== null) {
      window.clearInterval(this.ticker);
      this.ticker = null;
    }
    this.stopPanelAnimation();
  }

  private resetPanelElements(): void {
    this.dialEl = null;
    this.dialTimeEl = null;
    this.dialLabelEl = null;
    this.controlsEl = null;
    this.actionStageEl = null;
    this.footer?.empty();
  }

  private populateFocusControls(controls: HTMLElement, confirming = this.showingEndConfirmation): void {
    if (!this.session) return;
    controls.empty();
    controls.createDiv({ cls: "zendian-focus-clock-target", text: this.session.targetLabel });
    this.actionStageEl = this.footer!.createDiv("zendian-focus-clock-action-stage");
    this.renderFocusActions(confirming);
  }

  private refreshFocusPanelControls(): void {
    if (!this.session) return;
    this.renderPanelHeader(this.session.status === "paused" ? "专注已暂停" : "正在专注");
    if (this.dialLabelEl) this.dialLabelEl.textContent = this.session.status === "paused" ? "稍作停顿" : "保持此刻";
    this.updatePanelProgress();
    this.renderFocusActions(this.showingEndConfirmation);
  }

  private renderFocusActions(confirming = this.showingEndConfirmation): void {
    const stage = this.actionStageEl;
    const session = this.session;
    if (!stage || !session) return;
    const wasConfirming = this.showingEndConfirmation;
    const focused = stage.contains(stage.ownerDocument.activeElement);
    this.showingEndConfirmation = confirming;
    stage.empty();
    stage.toggleClass("is-confirming", confirming);
    const action = (label: string, run: () => void, cls = "", icon?: string) => {
      const button = stage.createEl("button", { cls, attr: { type: "button" } });
      if (icon) setIcon(button, icon);
      button.createSpan({ text: label });
      button.addEventListener("click", () => {
        if (button.isConnected && this.session === session && this.actionStageEl === stage && !this.disposed) run();
      });
      return button;
    };
    if (confirming) {
      const cancel = action("继续", () => this.renderFocusActions(false));
      action("完成并记录", () => this.completeFocusSession("ended", false), "is-primary");
      action("放弃", () => this.completeFocusSession("abandoned", false), "is-danger");
      cancel.focus();
    } else {
      const extend = action("5 分钟", () => {
        if (session.plannedSeconds + 300 > 86400) { new Notice("本次专注时长已达到上限"); return; }
        session.plannedSeconds += 300;
        this.activityLog.setActiveFocusSession(session);
        this.updatePanelProgress();
        this.updateStatusTime();
      }, "", "plus");
      extend.setAttribute("aria-label", "延长 5 分钟");
      extend.title = "延长 5 分钟";
      const paused = session.status === "paused";
      const toggle = action(paused ? "继续" : "暂停", () => this.togglePause(), "", paused ? "play" : "pause");
      const end = action("结束", () => this.renderFocusActions(true), "is-danger", "square");
      if (wasConfirming) end.focus();
      else if (focused || stage.ownerDocument.activeElement === stage.ownerDocument.body) toggle.focus();
    }
  }

  private updatePanelProgress(): void {
    if (!this.dialEl || !this.dialTimeEl) return;
    const isBreak = Boolean(this.breakState);
    const plannedSeconds = isBreak ? this.breakState?.plannedSeconds : this.session?.plannedSeconds;
    const remaining = isBreak ? this.getBreakRemainingExactSeconds() : this.getFocusRemainingExactSeconds();
    if (!plannedSeconds) return;
    const progress = Math.max(0, Math.min(1, 1 - remaining / plannedSeconds));
    this.dialEl.style.setProperty("--zd-focus-progress", `${progress * 360}deg`);
    this.dialTimeEl.textContent = this.formatClock(remaining);
  }

  private startPanelAnimation(): void {
    if (this.animationFrame !== null || !this.panelEl) return;
    const panel = this.panelEl;
    const animate = (): void => {
      if (this.panelEl !== panel || this.disposed) return;
      this.animationFrame = null;
      if (!this.panelEl) return;
      const running = this.session?.status === "running" || this.breakState?.status === "running";
      if (!running) return;
      this.updatePanelProgress();
      this.animationFrame = this.panelEl.ownerDocument.defaultView?.requestAnimationFrame(animate) ?? null;
    };
    this.animationFrame = this.panelEl.ownerDocument.defaultView?.requestAnimationFrame(animate) ?? null;
  }

  private stopPanelAnimation(): void {
    if (this.animationFrame === null) return;
    const panelWindow = this.panelEl?.ownerDocument.defaultView;
    panelWindow?.cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
  }

  private applyTemporaryFocusMode(active: boolean): void {
    const settings = this.settingsManager.getSettings().editorEnhance;
    const shouldEnableTemporarily =
      active &&
      settings.focusClockAutoEnableFocusMode &&
      !settings.focusMode;
    if (shouldEnableTemporarily === this.temporarilyEnabledFocusMode) return;
    this.temporarilyEnabledFocusMode = shouldEnableTemporarily;
    this.events.emit(Events.FOCUS_MODE_TEMPORARY_CHANGED, shouldEnableTemporarily);
  }

  private openEndConfirmation(): void {
    this.showingEndConfirmation = true;
    this.openPanel(true);
  }

  private createStatusIconButton(
    parent: HTMLElement,
    icon: string,
    label: string,
    onClick: () => void,
    cls = "",
  ): HTMLButtonElement {
    const button = parent.createEl("button", {
      cls,
      attr: { type: "button", title: label, "aria-label": label },
    });
    setIcon(button, icon);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (button.isConnected && !this.disposed) onClick();
    });
    return button;
  }

  private flashCompletion(): void {
    if (this.completionFlashTimer !== null) window.clearTimeout(this.completionFlashTimer);
    this.completionFlashTimer = window.setTimeout(() => {
      this.completionFlashTimer = null;
      this.renderStatus();
    }, 3000);
  }

  private playChime(): void {
    if (!this.settingsManager.getSettings().editorEnhance.focusClockSound) return;
    try {
      const context = new AudioContext();
      const timer = window.setTimeout(() => {
        if (this.chimes.delete(timer)) void context.close().catch(() => {});
      }, 1000);
      this.chimes.set(timer, context);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.7);
      gain.connect(context.destination);
      for (const [frequency, delay] of [[660, 0], [880, 0.16]] as const) {
        const oscillator = context.createOscillator();
        oscillator.frequency.value = frequency;
        oscillator.type = "sine";
        oscillator.connect(gain);
        oscillator.start(context.currentTime + delay);
        oscillator.stop(context.currentTime + delay + 0.45);
      }

    } catch {
      // 音频上下文可能被系统策略禁用，Notice 仍会提示完成。
    }
  }

  private formatClock(totalSeconds: number): string {
    const seconds = Math.max(0, Math.ceil(totalSeconds));
    const minutes = Math.floor(seconds / 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  private formatDuration(seconds: number): string {
    const minutes = Math.max(1, Math.round(seconds / 60));
    if (minutes < 60) return `${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  }
}
