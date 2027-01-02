import { Notice } from 'obsidian';

import { ManagedResourcePathError } from '@/core/storage/VaultFileAdapter';
import type { AgentSkillInput } from '@/features/agent-skills/AgentSkill';
import type { AgentSkillMutationResult } from '@/features/agent-skills/AgentSkillManagementCoordinator';
import {
  AgentSkillCollisionError,
  AgentSkillRepositoryError,
  AgentSkillRevisionConflictError,
} from '@/features/agent-skills/AgentSkillRepository';
import {
  ClaudeCommandCollisionError,
  ClaudeCommandRevisionConflictError,
} from '@/features/agent-skills/ClaudeCommandRepository';
import { AgentSkillValidationError,type AgentSkillValidationField } from '@/features/agent-skills/validateAgentSkill';
import { t } from '@/i18n/i18n';
import type { FeatureHost } from '@/features/FeatureHost';
import { SkillSyncStaleError } from '@/features/agent-skills/ClaudeSkillSync';
import { FieldError } from '@/shared/modals/EditorModal';

export function storageErrorMessage(error: unknown): string {
  if (
    error instanceof AgentSkillRepositoryError
    || error instanceof ManagedResourcePathError
  ) {
    return error.message;
  }
  return 'Unexpected storage error';
}

/** The field a failed save is about, or null when no edit here can fix it. */
function fieldProblem(error: unknown, name: string): { field: AgentSkillValidationField; message: string } | null {
  if (error instanceof AgentSkillValidationError) return { field: error.field, message: error.message };
  if (error instanceof AgentSkillCollisionError) {
    return { field: 'name', message: t('settings.agentSkills.collisionFailed', { name }) };
  }
  if (error instanceof ClaudeCommandCollisionError) {
    return { field: 'name', message: t('settings.skills.commands.collisionFailed', { name }) };
  }
  return null;
}

export interface AgentSkillEditorOptions {
  title: string;
  initial: AgentSkillInput | null;
  /** The file being edited, around the name in its path. */
  file: { before: string; after: string };
  /** The file a conversion replaces. */
  replaces?: string;
  nameDesc?: string;
  descriptionDesc?: string;
  instructionsDesc?: string;
  /** Frontmatter keys the save will remove; shown as a warning before saving. */
  droppedKeys?: readonly string[];
  save(input: AgentSkillInput): Promise<AgentSkillMutationResult<{ name: string }>>;
  successMessage(name: string): string;
}

const drafts = new WeakMap<HTMLElement, AgentSkillInput>();
const triggers = new WeakMap<HTMLElement, number>();
let nextId = 0;

export class AgentSkillEditor {
  constructor(private readonly openPanel: NonNullable<FeatureHost['openBorePanel']>, private readonly options: AgentSkillEditorOptions) {}

  open(trigger: HTMLElement): void {
    if (!triggers.has(trigger)) triggers.set(trigger, ++nextId);
    let dispose = () => {};
    let first: HTMLInputElement | undefined;
    void this.openPanel({
      kind: 'skill', key: 'skill:' + triggers.get(trigger), title: this.options.title, trigger,
      mount: (main, actions, close) => {
        const form = this.form(trigger, main, actions, close);
        dispose = form.dispose;
        first = form.name;
        first.focus();
        return form.busy;
      },
      dispose: () => dispose(),
    }).then(() => {
      if (!first || first.ownerDocument === trigger.ownerDocument) return;
      trigger.ownerDocument.defaultView?.setTimeout(() => {
        if (first?.isConnected && first.ownerDocument.activeElement === first.ownerDocument.body) first.focus();
      }, 250);
    }).catch(() => new Notice(t('settings.agentSkills.saveFailed', { message: this.options.title })));
  }

  private form(trigger: HTMLElement, page: HTMLElement, actions: HTMLElement, close: () => void) {
    const { file, replaces, droppedKeys } = this.options;
    const initial = drafts.get(trigger) ?? this.options.initial;
    let saving = false;
    let disposed = false;
    let done = false;
    const path = page.createDiv({ cls: 'zd-skill-path' });
    if (droppedKeys?.length) page.createDiv({ cls: 'claudian-agent-skill-warning',
      text: t('settings.skills.droppedFrontmatterWarning', { keys: droppedKeys.join(', ') }) });
    const field = (key: 'name' | 'description' | 'instructions') => {
      const el = page.createEl('label', { cls: 'zd-skill-field' });
      el.createSpan({ text: t(`settings.agentSkills.modal.${key}`) });
      return el;
    };
    const nameValue = field('name');
    const name = nameValue.createEl('input', { attr: { type: 'text' } });
    const descriptionValue = field('description');
    const description = descriptionValue.createEl('textarea', { attr: { rows: '2' } });
    description.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
    });
    const instructions = field('instructions').createEl('textarea', { attr: { rows: '8' } });
    const cancel = actions.createEl('button', { text: t('common.cancel'), attr: { type: 'button' } });
    const saveButton = actions.createEl('button', { cls: 'mod-cta', text: t('common.save'), attr: { type: 'button' } });
    const note = page.createDiv({ cls: 'zd-panel-caption' });
    const finish = () => {
      done = true;
      drafts.delete(trigger);
      if (!disposed) close();
    };
    cancel.addEventListener('click', () => { if (!saving && !disposed) finish(); });

    const fields = { name, description, instructions };
    const errors = {
      name: new FieldError(name, nameValue),
      description: new FieldError(description, descriptionValue),
      instructions: new FieldError(instructions, page),
    };
    saveButton.addEventListener('click', () => { void save(); });
    const hints = {
      name: this.options.nameDesc ?? t('settings.agentSkills.modal.nameDesc'),
      description: this.options.descriptionDesc ?? t('settings.agentSkills.modal.descriptionDesc'),
      instructions: this.options.instructionsDesc ?? t('settings.agentSkills.modal.instructionsDesc'),
    };
    for (const key of ['name', 'description', 'instructions'] as const) {
      const field = fields[key];
      field.value = initial?.[key] ?? '';
      field.placeholder = t(`settings.agentSkills.modal.${key}Placeholder`);
      field.setAttribute('aria-label', t(`settings.agentSkills.modal.${key}`));
      field.setAttribute('aria-description', hints[key]);
      field.addEventListener('focus', () => { note.setText(hints[key]); });
    }
    note.setText(hints.name);
    const showFile = (): void => {
      const target = `${file.before}${name.value.trim() || '…'}${file.after}`;
      path.setText(replaces ? replaces + ' → ' + target : target);
    };
    name.addEventListener('input', showFile);
    showFile();

    const setSaving = (value: boolean): void => {
      saving = cancel.disabled = value;
      for (const field of Object.values(fields)) field.disabled = saving;
      saveButton.disabled = saving;
    };
    const save = async (): Promise<void> => {
      if (saving || disposed || done) return;
      setSaving(true);
      const input: AgentSkillInput = {
        name: name.value.trim(),
        description: description.value.trim().replace(/\s*\n\s*/g, ' '),
        instructions: instructions.value,
      };
      try {
        const result = await this.options.save(input);
        new Notice(result.refreshFailed
          ? t('settings.agentSkills.savedRefreshFailed')
          : this.options.successMessage(result.value.name));
        finish();
      } catch (error) {
        // A disabled field cannot take the focus.
        setSaving(false);
        const problem = fieldProblem(error, input.name);
        if (problem) {
          errors[problem.field].show(problem.message);
        } else {
          new Notice(error instanceof SkillSyncStaleError || error instanceof AgentSkillRevisionConflictError || error instanceof ClaudeCommandRevisionConflictError
            ? t('settings.agentSkills.staleConflict')
            : t('settings.agentSkills.saveFailed', { message: storageErrorMessage(error) }));
        }
      }
    };
    return {
      name, busy: () => saving,
      dispose: () => {
        disposed = true;
        if (!done) drafts.set(trigger, { name: name.value, description: description.value, instructions: instructions.value });
      },
    };
  }
}
