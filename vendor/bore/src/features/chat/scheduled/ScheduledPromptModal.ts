import { Notice, setIcon } from 'obsidian';

import type { NewSessionRecipient } from '@/core/messaging/MailboxFile';
import type { ChatFeatureHost } from '@/features/chat/ChatFeatureHost';
import { NewSessionPicker } from '@/features/chat/scheduled/NewSessionPicker';
import { ProjectPicker } from '@/features/chat/scheduled/ProjectPicker';
import { atMinutes, formatTimeUntil, localDay } from '@/features/chat/scheduled/scheduleDates';
import type { CreateRecipientPicker, RecipientPicker } from '@/features/chat/scheduled/ScheduledRecipient';
import { SendTimePicker } from '@/features/chat/scheduled/SendTimePicker';
import { ScheduledMessageGoneError } from '@/features/chat/session-messaging/ScheduledMessages';
import type { ListedTask } from '@/features/chat/session-messaging/ScheduledTasks';
import { t } from '@/i18n/i18n';
import { ToolbarMenuGroup } from '@/shared/toolbar/ToolbarMenu';

const DEFAULT_MINUTES = 9 * 60;
/** The toolbar and menu-layer classes give a picker its look and provider colors outside a chat view. */
const PICKER_CLASSES = 'claudian-input-toolbar claudian-inline-menu-layer claudian-letter-picker';

let nextLetterId = 0;

interface Draft {
  title: string;
  text: string;
  at: Date;
  repeat: ListedTask['repeat'];
  recipientId: string | null;
  newSession: NewSessionRecipient;
  revision: string;
}

// Only implicit dismissal keeps a draft, scoped to the host and original task revision.
const drafts = new WeakMap<ChatFeatureHost, Map<string, Draft>>();
const pending = new WeakMap<ChatFeatureHost, Set<string>>();

/** Writes a prompt for later, or changes one, as a letter: who it goes to, when, and what it says. */
export class ScheduledPromptModal {
  private readonly id = `claudian-letter-${nextLetterId++}`;
  private readonly menus = new ToolbarMenuGroup();
  private draft?: Draft;
  private done = false;
  private disposed = false;
  private close!: () => void;
  private readonly key: string;
  private readonly revision: string;
  private headEl!: HTMLElement;
  private titleInput!: HTMLInputElement;
  private recipientPicker!: RecipientPicker;
  /** The rows only a new session needs. */
  private newSessionEl!: HTMLElement;
  private sessionPicker!: NewSessionPicker;
  /** Null when there are no projects to choose from. */
  private projectPicker: ProjectPicker | null = null;
  private timePicker!: SendTimePicker;
  private textArea!: HTMLTextAreaElement;
  private noteEl!: HTMLElement;
  private errorEl!: HTMLElement;
  private cancelButton!: HTMLButtonElement;
  private saveButton!: HTMLButtonElement;
  private saving = false;

  constructor(
    private readonly host: ChatFeatureHost,
    private readonly createRecipientPicker: CreateRecipientPicker,
    private readonly scheduled?: ListedTask,
  ) {
    this.key = scheduled ? 'schedule:edit:' + scheduled.id : 'schedule:new';
    this.revision = JSON.stringify(scheduled ?? null);
  }

  open(trigger: HTMLElement): void {
    if (pending.get(this.host)?.has(this.key)) return;
    if (!this.host.openBorePanel) {
      new Notice(t('chat.scheduled.saveFailed'));
      return;
    }
    void this.host.openBorePanel({
      kind: 'schedule', key: this.key, title: t(this.scheduled ? 'chat.scheduled.prompt' : 'chat.scheduled.add'), trigger,
      mount: (main, actions, close) => this.mount(main, actions, close),
      dispose: () => this.dispose(),
    }).then(() => {
      // Obsidian may reset focus while revealing a new window. Never move it off another control.
      const initial = this.scheduled ? this.textArea : this.titleInput;
      if (!initial || initial.ownerDocument === trigger.ownerDocument) return;
      trigger.ownerDocument.defaultView?.setTimeout(() => {
        const doc = initial.ownerDocument;
        if (!this.disposed && initial.isConnected && doc.activeElement === doc.body) {
          initial.focus({ preventScroll: true });
        }
      }, 250);
    }).catch(() => new Notice(t('chat.scheduled.saveFailed')));
  }

  private mount(main: HTMLElement, actions: HTMLElement, close: () => void): () => boolean {
    this.close = close;
    const draft = drafts.get(this.host)?.get(this.key);
    if (draft?.revision === this.revision) this.draft = draft;
    this.headEl = main.createDiv({ cls: 'claudian-letter-head' });
    const fields = this.headEl.createDiv({ cls: 'claudian-letter-fields' });
    this.buildTitle(fields);
    this.buildRecipient(fields);
    const time = this.createRow(fields, 'time', t('chat.scheduled.send'));
    this.timePicker = new SendTimePicker({
      rowEl: time.rowEl,
      labelEl: time.labelEl,
      stampHostEl: this.headEl.createDiv({ cls: 'claudian-letter-stamp-host' }),
      at: this.draft?.at ?? (this.scheduled?.at ? new Date(this.scheduled.at) : atMinutes(localDay(new Date(), 1), DEFAULT_MINUTES)),
      repeat: this.draft ? this.draft.repeat : this.scheduled?.repeat,
      busyDays: this.findBusyDays(),
      onChange: () => this.syncTime(),
    });
    this.textArea = main.createEl('textarea', {
      cls: 'claudian-letter-body',
      attr: { rows: '6', 'aria-label': t('chat.scheduled.prompt'), placeholder: t('chat.scheduled.placeholder') },
    });
    this.textArea.value = this.draft?.text ?? this.scheduled?.message.text ?? '';
    this.textArea.addEventListener('input', () => this.syncTime());
    this.buildFooter(actions);
    this.syncRecipient();
    this.syncTime();
    const initial = this.scheduled ? this.textArea : this.titleInput;
    initial.focus();
    const inputs: HTMLElement[] = [this.textArea, this.titleInput];
    for (const field of inputs) {
      field.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.isComposing || event.repeat || !(event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        void this.save();
      });
    }
    return () => this.saving || this.timePicker.close(true) || this.menus.closeOpenMenu('escape');
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (!this.done && this.textArea && (this.titleInput.value || this.textArea.value)) {
        const cache = drafts.get(this.host) ?? new Map<string, Draft>();
        drafts.set(this.host, cache);
        cache.set(this.key, {
          title: this.titleInput.value, text: this.textArea.value, revision: this.revision,
          at: this.timePicker.at, repeat: this.timePicker.repeat,
          recipientId: this.recipientPicker.value, newSession: this.readNewSession(),
        });
      } else drafts.get(this.host)?.delete(this.key);
    } finally {
      this.timePicker?.close(false);
      this.menus.destroy();
      this.recipientPicker?.dispose();
    }
  }

  private createRow(parent: HTMLElement, name: string, label: string): { rowEl: HTMLElement; labelEl: HTMLElement } {
    const rowEl = parent.createDiv({ cls: 'claudian-letter-row' });
    const labelEl = rowEl.createSpan({ cls: 'claudian-letter-label', text: label, attr: { id: `${this.id}-${name}` } });
    return { rowEl, labelEl };
  }

  private buildTitle(fields: HTMLElement): void {
    const { rowEl, labelEl } = this.createRow(fields, 'title', t('chat.scheduled.taskTitle'));
    this.titleInput = rowEl.createEl('input', {
      cls: 'claudian-letter-field claudian-letter-title',
      attr: { type: 'text', required: 'true', 'aria-labelledby': labelEl.id, placeholder: t('chat.scheduled.taskTitlePlaceholder') },
    });
    this.titleInput.value = this.draft?.title ?? this.scheduled?.title ?? '';
    this.titleInput.addEventListener('input', () => this.syncTime());
  }

  private buildRecipient(fields: HTMLElement): void {
    const { rowEl, labelEl } = this.createRow(fields, 'to', t('chat.scheduled.to'));
    this.recipientPicker = this.createRecipientPicker({
      el: rowEl.createDiv({ cls: PICKER_CLASSES }),
      labelEl,
      menus: this.menus,
      recipientId: this.draft ? this.draft.recipientId : this.scheduled && 'recipientId' in this.scheduled ? this.scheduled.recipientId : null,
      onChange: () => this.syncRecipient(),
    });

    const saved = this.draft ? this.draft.newSession : this.scheduled && 'newSession' in this.scheduled ? this.scheduled.newSession : undefined;
    this.newSessionEl = fields.createDiv();
    const model = this.createRow(this.newSessionEl, 'model', t('chat.modelPicker.model'));
    this.sessionPicker = new NewSessionPicker(model.rowEl.createDiv({ cls: PICKER_CLASSES }), this.host, this.menus, saved);
    const projects = this.host.projects.list().filter(project => !project.isArchived);
    // A saved project that is gone still shows, so the user can take it off.
    if (!projects.length && !saved?.projectId) return;
    const project = this.createRow(this.newSessionEl, 'project', t('chat.scheduled.project'));
    this.projectPicker = new ProjectPicker(project.rowEl.createDiv({ cls: PICKER_CLASSES }), project.labelEl, projects, this.menus, saved?.projectId);
  }

  private buildFooter(footer: HTMLElement): void {
    const status = footer.createDiv({ cls: 'claudian-letter-status' });
    this.noteEl = status.createDiv();
    this.errorEl = status.createDiv({ cls: 'claudian-letter-error', attr: { role: 'alert', id: `${this.id}-error` } });
    this.cancelButton = footer.createEl('button', {
      cls: 'claudian-letter-cancel', text: t('common.cancel'), attr: { type: 'button' },
    });
    this.cancelButton.addEventListener('click', () => { if (!this.saving) { this.done = true; this.close(); } });
    this.saveButton = footer.createEl('button', { cls: 'mod-cta claudian-letter-save', attr: { type: 'button' } });
    setIcon(this.saveButton.createSpan({ attr: { 'aria-hidden': 'true' } }), 'send');
    this.saveButton.createSpan({ text: t(this.scheduled ? 'common.save' : 'chat.scheduled.schedule') });
    this.saveButton.addEventListener('click', () => { void this.save(); });
  }

  private syncRecipient(): void {
    this.newSessionEl.toggleClass('claudian-hidden', this.recipientPicker.value !== null);
  }

  private get hasPassed(): boolean {
    return this.timePicker.at.getTime() <= Date.now();
  }

  /** Runs as the user writes too, since the time can pass meanwhile. */
  private syncTime(): void {
    const { hasPassed } = this;
    const staysPaused = this.scheduled?.at === null && this.timePicker.repeat !== undefined;
    this.noteEl.setText(this.host.scheduledPrompts.isBlocked?.() ? t('chat.scheduled.blocked') : hasPassed ? '' : staysPaused ? t('chat.scheduled.paused')
      : t('chat.scheduled.sendsIn', { when: formatTimeUntil(this.timePicker.at) }));
    const error = hasPassed ? t('chat.scheduled.passed') : '';
    // Set only when it changes, since setting it announces it again.
    if (this.errorEl.textContent !== error) this.errorEl.setText(error);
    this.timePicker.setError(hasPassed ? this.errorEl.id : null);
    this.syncSaveButton();
  }

  private syncSaveButton(): void {
    this.saveButton.disabled = !!this.host.scheduledPrompts.isBlocked?.() || this.saving || this.hasPassed || !this.titleInput.value.trim() || !this.textArea.value.trim();
  }

  private findBusyDays(): ReadonlySet<number> {
    try {
      return new Set(this.host.scheduledPrompts.list().flatMap(({ at }) => (at === null ? [] : [localDay(new Date(at)).getTime()])));
    } catch {
      return new Set();
    }
  }

  private readNewSession(): NewSessionRecipient {
    // Replaces the saved project, which an unchanged setup still carries.
    return { ...this.sessionPicker.value, projectId: this.projectPicker?.value };
  }

  private async save(): Promise<void> {
    if (this.disposed || this.done || this.saving) return;
    this.syncTime();
    if (this.saveButton.disabled) return;
    const commits = pending.get(this.host) ?? new Set<string>();
    if (commits.has(this.key)) return;
    pending.set(this.host, commits);
    commits.add(this.key);
    this.setSaving(true);
    const recipientId = this.recipientPicker.value;
    const { repeat } = this.timePicker;
    try {
      if (this.scheduled && JSON.stringify(this.host.scheduledPrompts.list().find(task => task.id === this.scheduled?.id)) !== this.revision) {
        throw new ScheduledMessageGoneError();
      }
      await this.host.scheduledPrompts.save({
        title: this.titleInput.value.trim(),
        text: this.textArea.value.trim(),
        ...(repeat ? { repeat } : { at: this.timePicker.at.toISOString() }),
        ...(recipientId === null ? { newSession: this.readNewSession() } : { recipientId }),
      }, this.scheduled?.id);
      this.saving = false;
      this.done = true;
      drafts.get(this.host)?.delete(this.key);
      if (!this.disposed) this.close();
    } catch (error) {
      // The letter stays open, so what the user wrote is not lost.
      if (!this.disposed) this.setSaving(false);
      new Notice(t(error instanceof ScheduledMessageGoneError ? 'chat.scheduled.gone' : 'chat.scheduled.saveFailed'));
    } finally {
      commits.delete(this.key);
    }
  }

  private setSaving(saving: boolean): void {
    this.saving = saving;
    if (saving) this.timePicker.close(false);
    this.headEl.toggleAttribute('inert', saving);
    this.textArea.disabled = saving;
    this.cancelButton.disabled = saving;
    this.syncSaveButton();
  }
}
