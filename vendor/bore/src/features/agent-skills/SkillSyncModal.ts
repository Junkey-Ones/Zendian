import { Notice } from 'obsidian';

import { commandNameFromPath } from '@/features/agent-skills/ClaudeCommandRepository';
import {
  type ClaudeSkillSync,
  type SkillSyncBlockingReason,
  type SkillSyncItem,
  type SkillSyncPlan,
  type SkillSyncResolution,
  type SkillSyncResult,
} from '@/features/agent-skills/ClaudeSkillSync';
import { t } from '@/i18n/i18n';
import type { FeatureHost } from '@/features/FeatureHost';

type ItemChoice = 'apply' | 'replace' | 'skip';

interface ItemDraft {
  choice: ItemChoice;
  allowLinkChange?: boolean;
  name: string;
  description: string;
}

interface SyncReview {
  phase: 'preview' | 'confirming';
  plan: SkillSyncPlan;
  needs: Map<string, CardNeeds>;
  drafts: Map<string, ItemDraft>;
}

type SyncStep = SyncReview | { phase: 'loading' | 'executing' | 'result' | 'closed' };

function problemText(reason: SkillSyncBlockingReason): string {
  if (reason.code === 'link-change') return t('settings.skills.sync.problems.linkChange', { paths: reason.paths.join(', ') });
  if (reason.code === 'unreadable') return t('settings.skills.sync.problems.unreadable');
  if (reason.code === 'name-conflict') {
    if (reason.with === 'unavailable') return t('settings.skills.sync.problems.sharedUnavailable', { name: reason.name });
    return reason.with === 'shared'
      ? t('settings.skills.sync.problems.sharedConflict', { name: reason.name })
      : t('settings.skills.sync.problems.itemConflict', { name: reason.name });
  }
  return t(`settings.skills.sync.problems.${reason.field}`);
}

/** What a card offers; a card is rebuilt only when this grows. */
interface CardNeeds {
  name: boolean;
  description: boolean;
  replace: boolean;
  /** No fix is possible here (unreadable frontmatter or no instructions); only Keep or Discard. */
  unfixable: boolean;
}

function cardNeeds(reasons: SkillSyncBlockingReason[]): CardNeeds {
  return {
    name: reasons.some(reason => reason.code === 'name-conflict' || (reason.code === 'invalid' && reason.field === 'name')),
    description: reasons.some(reason => reason.code === 'invalid' && reason.field === 'description'),
    replace: reasons.some(reason => reason.code === 'name-conflict' && reason.with === 'shared'),
    unfixable: reasons.some(reason => reason.code === 'unreadable'
      || (reason.code === 'invalid' && reason.field === 'instructions')),
  };
}

function mergeNeeds(left: CardNeeds | undefined, right: CardNeeds): CardNeeds {
  if (!left) return right;
  return {
    name: left.name || right.name,
    description: left.description || right.description,
    replace: left.replace || right.replace,
    unfixable: left.unfixable || right.unfixable,
  };
}

function sameNeeds(left: CardNeeds | undefined, right: CardNeeds): boolean {
  return left !== undefined && left.name === right.name && left.description === right.description
    && left.replace === right.replace && left.unfixable === right.unfixable;
}

function itemLabel(item: SkillSyncItem): string {
  if (item.kind === 'command') {
    return `/${commandNameFromPath(item.id)}`;
  }
  return item.id.slice(item.id.lastIndexOf('/') + 1);
}

/**
 * Preview → final confirmation → result. Nothing on disk changes until the
 * user confirms the link step.
 */
export class SkillSyncModal {
  #step: SyncStep = { phase: 'closed' };
  private contentEl!: HTMLElement;
  private actions!: HTMLElement;
  private close!: () => void;
  private setTitle!: (title: string) => void;

  constructor(
    private readonly openPanel: NonNullable<FeatureHost['openBorePanel']>,
    private readonly sync: ClaudeSkillSync,
    private readonly onFinished: (result: SkillSyncResult | null) => void,
    private readonly commit: (operation: () => Promise<SkillSyncResult>) => Promise<SkillSyncResult>,
  ) {}

  async open(trigger: HTMLButtonElement): Promise<void> {
    if (trigger.disabled || this.#step.phase !== 'closed') return;
    trigger.disabled = true;
    this.#step = { phase: 'loading' };
    try {
      const plan = await this.sync.plan();
      if (!trigger.isConnected || plan.state === 'linked') return;
      trigger.disabled = false;
      await this.openPanel({
        kind: 'sync', key: 'skill-sync', title: t('settings.skills.sync.title'),
        compact: !plan.items.length, trigger,
        mount: (main, actions, close, setTitle) => {
          this.contentEl = main;
          this.actions = actions;
          this.close = close;
          this.setTitle = setTitle ?? (() => undefined);
          this.#review(plan);
          return () => this.#back();
        },
        dispose: () => { this.#step = { phase: 'closed' }; },
      });
    } catch (error) {
      new Notice(t('settings.skills.sync.failed', { message: String(error) }));
    } finally {
      trigger.disabled = false;
    }
  }

  #back(): boolean {
    const review = this.#step;
    if (review.phase === 'executing') return true;
    if (review.phase !== 'confirming' || !review.plan.items.length) return false;
    review.phase = 'preview';
    this.#renderPreview(review);
    return true;
  }

  #focusCancel(cancel: HTMLButtonElement): void {
    cancel.focus();
    const doc = cancel.ownerDocument;
    doc.defaultView?.setTimeout(() => {
      if (cancel.isConnected && !cancel.disabled && doc.activeElement === doc.body) cancel.focus();
    }, 250);
  }

  #reset(): void {
    this.contentEl.empty();
    this.actions.empty();
    const scroll = this.contentEl.closest('.zd-panel-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  #review(plan: SkillSyncPlan): void {
    const drafts = new Map<string, ItemDraft>();
    for (const item of plan.items) {
      drafts.set(item.id, { choice: 'apply', name: item.proposedName, description: item.description });
    }
    if (plan.state === 'foreign-link' || plan.state === 'broken-link') {
      this.setTitle(t('settings.skills.sync.repairTitle'));
    }
    const review: SyncReview = { phase: 'preview', plan, drafts, needs: new Map() };
    this.#step = review;
    if (plan.items.length > 0) this.#renderPreview(review);
    else this.#renderConfirm(review);
  }

  #resolutions(drafts: Map<string, ItemDraft>): Map<string, SkillSyncResolution> {
    const resolutions = new Map<string, SkillSyncResolution>();
    for (const [id, draft] of drafts) {
      resolutions.set(id, draft.choice === 'skip'
        ? { action: 'skip' }
        : {
          action: 'apply',
          name: draft.name,
          description: draft.description,
          replaceExisting: draft.choice === 'replace',
          allowLinkChange: draft.allowLinkChange,
        });
    }
    return resolutions;
  }

  #renderPreview(review: SyncReview): void {
    this.setTitle(t('settings.skills.sync.title'));
    const { plan, drafts, needs } = review;
    this.#reset();

    this.contentEl.createEl('p', { text: t('settings.skills.sync.intro') });
    const points = this.contentEl.createEl('ul', { cls: 'claudian-skill-sync-points' });
    points.createEl('li', { cls: 'claudian-skill-sync-pro', text: t('settings.skills.sync.pros.oneList') });
    points.createEl('li', { cls: 'claudian-skill-sync-pro', text: t('settings.skills.sync.pros.newSkills') });
    points.createEl('li', { cls: 'claudian-skill-sync-con', text: t('settings.skills.sync.cons.dropped') });
    const syntaxNames = plan.items
      .filter(item => item.issues.some(issue => issue.code === 'claude-syntax'))
      .map(item => item.proposedName);
    if (syntaxNames.length > 0) {
      points.createEl('li', {
        cls: 'claudian-skill-sync-con',
        text: t('settings.skills.sync.cons.claudeSyntax', { names: syntaxNames.join(', ') }),
      });
    }

    this.contentEl.createEl('h3', { text: t('settings.skills.sync.attentionTitle') });
    const attentionEl = this.contentEl.createDiv({ cls: 'claudian-skill-sync-cards' });

    const actions = this.actions;
    const cancel = actions.createEl('button', {
      attr: { type: 'button' },
      text: t('common.cancel'),
      cls: 'claudian-cancel-btn',
    });
    this.#focusCancel(cancel);
    cancel.addEventListener('click', () => { if (cancel.isConnected && this.#step.phase !== 'executing') this.close(); });
    const next = actions.createEl('button', {
      attr: { type: 'button' },
      text: t('settings.skills.sync.continue'),
      cls: 'mod-cta',
    });
    next.addEventListener('click', () => {
      if (next.isConnected && !next.disabled && review.phase === 'preview') this.#renderConfirm(review);
    });

    // Only items that need a decision get a card. An item joins once it blocks
    // (for example after another item is renamed onto its name) and then stays;
    // a card gains fields when a new problem needs them.
    const cards = new Map<string, (reasons: SkillSyncBlockingReason[]) => void>();
    const update = (): void => {
      const blocking = this.sync.getBlockingReasons(plan, this.#resolutions(drafts));
      let grown = cards.size === 0;
      for (const [id, reasons] of blocking) {
        for (const reason of reasons) {
          if (reason.code === 'name-conflict' && reason.with === 'shared') {
            void this.sync.reviewTarget(plan, reason.name)?.then(() => {
              if (this.#step === review && review.phase === 'preview' && attentionEl.isConnected) update();
            });
          }
        }
        const merged = mergeNeeds(needs.get(id), cardNeeds(reasons));
        if (!sameNeeds(needs.get(id), merged)) grown = true;
        needs.set(id, merged);
      }
      if (grown) {
        const focus = this.#captureFocus();
        attentionEl.empty();
        cards.clear();
        const listed = plan.items.filter(item => needs.has(item.id));
        if (listed.length === 0) {
          attentionEl.createEl('p', { text: t('settings.skills.sync.nothingNeedsAttention') });
        }
        listed.forEach((item, index) => {
          cards.set(item.id, this.#renderCard(attentionEl, item, drafts.get(item.id)!, index, needs.get(item.id)!, update));
        });
        focus();
      }
      for (const [id, refresh] of cards) refresh(blocking.get(id) ?? []);
      next.disabled = blocking.size > 0;
    };
    update();
  }

  /** Returns a callback that moves focus back to the same field after the cards are rebuilt. */
  #captureFocus(): () => void {
    const active = this.contentEl.ownerDocument.activeElement as HTMLInputElement | null;
    if (active?.tagName !== 'INPUT' || !active.dataset.field || !this.contentEl.contains(active)) {
      return () => undefined;
    }
    const { item, field } = active.dataset;
    const start = active.selectionStart;
    const end = active.selectionEnd;
    return () => {
      const input = [...this.contentEl.querySelectorAll<HTMLInputElement>('input[data-field]')]
        .find(candidate => candidate.dataset.item === item && candidate.dataset.field === field);
      input?.focus();
      if (input && start !== null && end !== null) input.setSelectionRange(start, end);
    };
  }

  /**
   * One card per item needing a decision: its problem, only the fields that
   * problem needs, and Fix / Replace / Skip choices. Returns a refresh callback.
   */
  #renderCard(
    container: HTMLElement,
    item: SkillSyncItem,
    draft: ItemDraft,
    index: number,
    needs: CardNeeds,
    onChange: () => void,
  ): (reasons: SkillSyncBlockingReason[]) => void {
    const card = container.createEl('fieldset', { cls: 'claudian-skill-sync-card' });
    card.createEl('legend', { text: itemLabel(item) });
    const status = card.createEl('p', { cls: 'claudian-skill-sync-status' });

    const fieldInputs: HTMLInputElement[] = [];
    const addField = (labelKey: 'nameField' | 'descriptionField', value: string, apply: (next: string) => void): void => {
      const label = card.createEl('label', { cls: 'claudian-skill-sync-field' });
      label.createSpan({ text: t(`settings.skills.sync.${labelKey}`) });
      const input = label.createEl('input', {
        attr: { type: 'text', 'data-item': item.id, 'data-field': labelKey },
      });
      input.value = value;
      input.addEventListener('input', () => {
        apply(input.value);
        onChange();
      });
      fieldInputs.push(input);
    };
    if (!needs.unfixable) {
      if (needs.name) addField('nameField', draft.name, value => {
        draft.name = value;
        if (draft.choice === 'replace') {
          draft.choice = 'apply';
          const apply = choices.querySelector<HTMLInputElement>('input[value="apply"]');
          if (apply) apply.checked = true;
        }
      });
      if (needs.description) addField('descriptionField', draft.description, value => { draft.description = value; });
    }

    const choices = card.createDiv({ cls: 'claudian-skill-sync-choices' });
    if (!needs.unfixable && item.issues.some(issue => issue.code === 'link-change')) {
      const label = choices.createEl('label');
      const checkbox = label.createEl('input', { attr: { type: 'checkbox' } });
      checkbox.checked = !!draft.allowLinkChange;
      checkbox.addEventListener('change', () => {
        draft.allowLinkChange = checkbox.checked;
        onChange();
      });
      label.appendText(` ${t('settings.skills.sync.options.allowLinkChange')}`);
    }
    const options: Array<[ItemChoice, Parameters<typeof t>[0]]> = [];
    if (!needs.unfixable) options.push(['apply', 'settings.skills.sync.options.fix']);
    if (needs.replace && !needs.unfixable) options.push(['replace', 'settings.skills.sync.options.replace']);
    options.push(['skip', item.kind === 'command' ? 'settings.skills.sync.options.keep' : 'settings.skills.sync.options.discard']);
    for (const [value, labelKey] of options) {
      const label = choices.createEl('label');
      const radio = label.createEl('input', { attr: { type: 'radio', name: `claudian-skill-sync-${index}` } });
      radio.value = value;
      radio.checked = draft.choice === value;
      radio.addEventListener('change', () => {
        draft.choice = value;
        for (const input of fieldInputs) input.disabled = value === 'skip';
        onChange();
      });
      label.appendText(` ${t(labelKey)}`);
    }
    for (const input of fieldInputs) input.disabled = draft.choice === 'skip';

    return current => {
      const ready = current.length === 0;
      status.setText(ready ? t('settings.skills.sync.ready') : current.map(problemText).join(' '));
      status.toggleClass('claudian-skill-sync-status--ready', ready);
    };
  }

  #renderConfirm(review: SyncReview): void {
    if (this.#step !== review) return;
    review.phase = 'confirming';
    const { plan } = review;
    this.#reset();
    this.setTitle(t(plan.state === 'foreign-link' || plan.state === 'broken-link'
      ? 'settings.skills.sync.repairTitle' : 'settings.skills.sync.confirmTitle'));
    if (plan.state === 'foreign-link' || plan.state === 'broken-link') {
      this.contentEl.createEl('p', { text: t('settings.skills.sync.repairBody') });
    } else if (plan.state === 'missing' && plan.items.length === 0) {
      this.contentEl.createEl('p', { text: t('settings.skills.sync.linkBody') });
    } else if (plan.state === 'missing') {
      this.contentEl.createEl('p', { text: t('settings.skills.sync.linkWithItemsBody') });
    } else {
      this.contentEl.createEl('p', { text: t('settings.skills.sync.confirmBody') });
    }
    for (const item of plan.items) {
      const draft = review.drafts.get(item.id)!;
      const discard = draft.choice === 'skip' || item.kind === 'leftover'
        || item.issues.some(issue => issue.code === 'already-shared');
      const name = draft.name.trim();
      const matches = plan.shared.filter(entry => entry.path.split('/').pop()?.toLowerCase() === name.toLowerCase());
      const action = item.kind === 'link' ? 'unlink'
        : discard ? (item.kind === 'command' ? 'keepSource' : 'trashSource')
        : matches.length ? 'overwrite' : item.kind === 'command' ? 'convert' : 'move';
      const row = this.contentEl.createDiv({ cls: 'zd-skill-path' });
      const label = t(`settings.skills.sync.${action}`);
      row.createEl('strong', { text: action === 'overwrite' && item.kind === 'command'
        ? label + ' · ' + t('settings.skills.sync.convert') : label });
      row.createDiv({ text: item.id });
      if (!discard && item.kind !== 'link') {
        for (const match of matches) row.createDiv({ text: '− ' + match.path });
        row.createDiv({ text: '→ .agents/skills/' + name + '/SKILL.md' });
        for (const issue of item.issues) {
          if (issue.code === 'dropped-frontmatter') row.createDiv({ text: t('settings.skills.sync.drop') + issue.keys.join(', ') });
        }
      }
    }
    this.contentEl.createEl('p', {
      cls: 'claudian-agent-skill-warning',
      text: t('settings.skills.sync.devicesWarning'),
    });

    const actions = this.actions;
    const cancel = actions.createEl('button', {
      attr: { type: 'button' },
      text: t('common.cancel'),
      cls: 'claudian-cancel-btn',
    });
    this.#focusCancel(cancel);
    cancel.addEventListener('click', () => { if (cancel.isConnected && this.#step.phase !== 'executing') this.close(); });
    if (plan.items.length) {
      const back = actions.createEl('button', { text: t('settings.skills.sync.back') });
      back.addEventListener('click', () => this.#back());
    }
    const confirm = actions.createEl('button', {
      attr: { type: 'button' },
      text: t('settings.skills.sync.confirm'),
      cls: 'mod-warning',
    });
    confirm.addEventListener('click', () => {
      if (!confirm.isConnected || this.#step !== review || review.phase !== 'confirming') return;
      actions.querySelectorAll('button').forEach(button => { button.disabled = true; });
      void this.#execute(review);
    });
  }

  async #execute(review: SyncReview): Promise<void> {
    const executing: SyncStep = { phase: 'executing' };
    this.#step = executing;
    let result: SkillSyncResult;
    try {
      const decisions = this.#resolutions(review.drafts);
      result = await this.commit(() => this.sync.execute(review.plan, decisions));
    } catch (error) {
      if (this.#step === executing) this.#renderFailure(error);
      this.onFinished(null);
      return;
    }
    // A confirmed sync still publishes its result if the dialog was closed meanwhile.
    this.onFinished(result);
    if (this.#step !== executing) return;
    this.#step = { phase: 'result' };
    // Success needs no report: the Skills tab shows the synced indicator.
    if (result.linked && result.failed.length === 0) {
      this.close();
      return;
    }
    this.#reset();
    this.setTitle(t('settings.skills.sync.title'));
    this.contentEl.createEl('p', { text: t('settings.skills.sync.partial') });
    this.contentEl.createEl('p', {
      text: t('settings.skills.sync.summary', {
        moved: result.moved.length,
        converted: result.converted.length,
        trashed: result.trashed.length,
        unlinked: result.unlinked.length,
      }),
    });
    if (result.failed.length > 0) {
      const list = this.contentEl.createEl('ul', { cls: 'claudian-skill-sync-failures' });
      for (const failure of result.failed) {
        const item = list.createEl('li');
        item.createEl('code', { text: failure.id });
        item.appendText(` ${failure.message}`);
      }
    }
    this.#renderCloseButton();
  }

  #renderFailure(error: unknown): void {
    this.#step = { phase: 'result' };
    this.#reset();
    this.contentEl.createEl('p', {
      text: t('settings.skills.sync.failed', {
        message: error instanceof Error ? error.message : String(error),
      }),
    });
    this.#renderCloseButton();
  }

  #renderCloseButton(): void {
    const actions = this.actions;
    const close = actions.createEl('button', {
      attr: { type: 'button' },
      text: t('common.confirm'),
      cls: 'mod-cta',
    });
    close.addEventListener('click', () => this.close());
  }
}
