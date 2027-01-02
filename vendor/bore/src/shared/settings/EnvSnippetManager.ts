import { Notice, setIcon } from 'obsidian';

import type { SettingsTextEdits } from '@/core/providers/types';
import { SettingsPostCommitError } from '@/core/types/settings';

import {
  getEnvironmentScopeUpdates,
  resolveEnvironmentSnippetScope,
} from '../../core/providers/providerEnvironment';
import type { ProviderHost } from '../../core/providers/ProviderHost';
import type { EnvironmentScope, EnvSnippet } from '../../core/types';
import { t } from '../../i18n/i18n';
import { confirmDelete } from '../modals/ConfirmModal';
import { applyEnvironmentEdits, environmentText } from './environmentEdits';

class StaleSnippet extends Error {}
const drafts = new WeakMap<HTMLElement, { values: EnvSnippet; initial: EnvSnippet }>();
const keys = new WeakMap<HTMLElement, number>();
let sequence = 0;

function current(trigger: HTMLElement): boolean {
  const provider = trigger.closest('.claudian-settings-provider-content');
  const tab = trigger.closest('.claudian-settings-tab-content');
  const details = trigger.closest<HTMLDetailsElement>('details.zd-environment');
  return trigger.isConnected && (!details || details.open)
    && (!tab || tab.classList.contains('claudian-settings-tab-content--active'))
    && (!provider || (provider.classList.contains('claudian-settings-provider-content--active')
      && !provider.classList.contains('claudian-settings-provider-content--disabled')));
}

function checkedIndex(list: EnvSnippet[], original: EnvSnippet): number {
  const index = list.findIndex(item => item.id === original.id);
  if (index < 0 || list.some((item, i) => i !== index && item.id === original.id)
    || list[index].name !== original.name || list[index].description !== original.description
    || list[index].envVars !== original.envVars || list[index].scope !== original.scope
    || JSON.stringify(list[index].modelAliases) !== JSON.stringify(original.modelAliases)) throw new StaleSnippet();
  return index;
}

export class EnvSnippetModal {
  constructor(
    private readonly openPanel: NonNullable<ProviderHost['openBorePanel']>,
    private readonly initial: EnvSnippet,
    private readonly editing: boolean,
    private readonly onSave: (snippet: EnvSnippet) => Promise<void>,
  ) {}

  open(trigger: HTMLElement): void {
    if (!keys.has(trigger)) keys.set(trigger, ++sequence);
    let dispose = () => {};
    void this.openPanel({
      kind: 'environment', key: 'environment:' + keys.get(trigger), trigger,
      title: t(this.editing ? 'settings.envSnippets.modal.titleEdit' : 'settings.envSnippets.modal.titleSave'),
      mount: (page, actions, close) => {
        const draft = drafts.get(trigger)?.values ?? this.initial;
        let saving = false;
        let disposed = false;
        let done = false;
        const field = (key: 'name' | 'description', placeholder: 'namePlaceholder' | 'descPlaceholder') => {
          const label = page.createEl('label', { cls: 'zd-env-field' });
          const title = t(`settings.envSnippets.modal.${key}`);
          label.createSpan({ text: title });
          const input = label.createEl('input', { attr: {
            type: 'text', autocomplete: 'off', 'aria-label': title,
            placeholder: t(`settings.envSnippets.modal.${placeholder}`),
          } });
          input.value = draft[key];
          return input;
        };
        const name = field('name','namePlaceholder');
        const desc = field('description','descPlaceholder');
        const details = page.createEl('details', { cls: 'zd-env-secret' });
        details.createEl('summary', { text: t('settings.envSnippets.modal.warning') });
        const env = details.createEl('textarea', { attr: {
          rows: '6', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off',
          placeholder: t('settings.envSnippets.modal.envVarsPlaceholder'),
          'aria-label': t('settings.envSnippets.modal.envVars'),
        } });
        env.value = draft.envVars;
        const caption = page.createDiv({ cls: 'zd-panel-caption' });
        const scope = () => resolveEnvironmentSnippetScope(env.value, this.initial.scope ?? 'shared');
        const update = () => {
          const target = scope();
          const label = !target || target === 'shared' ? t('settings.envSnippets.modal.shared') : target.slice('provider:'.length);
          caption.setText(t('settings.envSnippets.modal.destination', { scope: label }));
        };
        env.addEventListener('input', update);
        update();
        const cancel = actions.createEl('button', { text: t('common.cancel') });
        const submit = actions.createEl('button', { cls: 'mod-cta',
          text: t(this.editing ? 'settings.envSnippets.modal.update' : 'settings.envSnippets.modal.save') });
        const values = (): EnvSnippet => ({ ...this.initial, name: name.value, description: desc.value, envVars: env.value });
        const finish = () => {
          done = true;
          drafts.delete(trigger);
          if (!disposed) close();
        };
        dispose = () => {
          disposed = true;
          if (!done) drafts.set(trigger, { values: values(), initial: this.initial });
          env.value = '';
        };
        const save = async () => {
          if (saving || disposed || done) return;
          if (!name.value.trim()) {
            new Notice(t('settings.envSnippets.nameRequired'));
            name.focus();
            return;
          }
          const controls = [name, desc, env, cancel, submit];
          saving = true;
          controls.forEach(control => { control.disabled = true; });
          try {
            await this.onSave({ ...values(), name: name.value.trim(), description: desc.value.trim(), scope: scope() });
            finish();
          } catch (error) {
            if (error instanceof SettingsPostCommitError) {
              new Notice(t('settings.envSnippets.refreshFailed'));
              finish();
            } else {
              new Notice(t(error instanceof StaleSnippet ? 'settings.envSnippets.modal.stale'
                : this.editing ? 'settings.envSnippets.updateFailed' : 'settings.envSnippets.saveFailed'));
            }
          } finally {
            saving = false;
            if (!disposed) controls.forEach(control => { control.disabled = false; });
          }
        };
        for (const field of [name,desc]) field.addEventListener('keydown', event => {
          if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void save(); }
        });
        cancel.addEventListener('click', () => { if (!saving && !disposed) finish(); });
        submit.addEventListener('click', () => void save());
        name.focus();
        page.ownerDocument.defaultView?.setTimeout(() => {
          if (!disposed && name.isConnected && page.ownerDocument.activeElement === page.ownerDocument.body) name.focus();
        }, 250);
        return () => saving;
      },
      dispose: () => dispose(),
    }).catch(() => new Notice(t('settings.envSnippets.saveFailed')));
  }
}

export class EnvSnippetManager {
  constructor(
    private readonly containerEl: HTMLElement,
    private readonly plugin: ProviderHost,
    private readonly scope: EnvironmentScope,
    private readonly textEdits: SettingsTextEdits,
    private readonly onEnvironmentApplied?: () => void,
  ) {
    this.render();
  }

  private render() {
    this.containerEl.empty();

    const headerEl = this.containerEl.createDiv({ cls: 'claudian-snippet-header' });
    headerEl.createSpan({ text: t('settings.envSnippets.name'), cls: 'claudian-snippet-label' });

    const snippets = this.plugin.settings.envSnippets.filter((snippet) => this.#shouldDisplaySnippet(snippet));

    // With nothing to list, the button spells out what it saves.
    if (snippets.length === 0) {
      const emptyBtn = headerEl.createEl('button', {
        cls: 'mod-quiet',
        attr: { type: 'button' },
      });
      setIcon(emptyBtn.createSpan(), 'plus');
      emptyBtn.createSpan({ text: t('settings.envSnippets.saveCurrent') });
      emptyBtn.addEventListener('click', () => {
        this.#open(emptyBtn);
      });
      return;
    }

    const saveBtn = headerEl.createEl('button', {
      cls: 'clickable-icon',
      attr: { type: 'button', 'aria-label': t('settings.envSnippets.addBtn') },
    });
    setIcon(saveBtn, 'plus');
    saveBtn.addEventListener('click', () => {
      this.#open(saveBtn);
    });

    const listEl = this.containerEl.createDiv({ cls: 'claudian-snippet-list' });

    for (const source of snippets) {
      const snippet = structuredClone(source);
      const itemEl = listEl.createDiv({ cls: 'setting-item' });

      const infoEl = itemEl.createDiv({ cls: 'setting-item-info' });

      const nameEl = infoEl.createDiv({ cls: 'setting-item-name' });
      nameEl.setText(snippet.name);

      if (snippet.description) {
        const descEl = infoEl.createDiv({ cls: 'setting-item-description' });
        descEl.setText(snippet.description);
      }

      const actionsEl = itemEl.createDiv({ cls: 'setting-item-control' });

      const restoreBtn = actionsEl.createEl('button', {
        cls: 'clickable-icon',
        attr: { type: 'button', 'aria-label': t('settings.envSnippets.insert') },
      });
      setIcon(restoreBtn, 'clipboard-paste');
      restoreBtn.addEventListener('click', () => {
        void this.#insertSnippet(snippet);
      });

      const editBtn = actionsEl.createEl('button', {
        cls: 'clickable-icon',
        attr: { type: 'button', 'aria-label': t('common.edit') },
      });
      setIcon(editBtn, 'pencil');
      editBtn.addEventListener('click', () => {
        this.#open(editBtn, snippet);
      });

      const deleteBtn = actionsEl.createEl('button', {
        cls: 'clickable-icon claudian-settings-delete-btn',
        attr: { type: 'button', 'aria-label': t('common.delete') },
      });
      setIcon(deleteBtn, 'trash-2');
      deleteBtn.addEventListener('click', () => {
        void (async (): Promise<void> => {
        try {
          if (await confirmDelete(this.plugin.app, t('settings.envSnippets.deleteConfirm', { name: snippet.name }))) {
            await this.#deleteSnippet(snippet);
          }
        } catch {
          new Notice(t('settings.envSnippets.deleteFailed'));
        }
        })();
      });
    }
  }

  #open(trigger: HTMLElement, original?: EnvSnippet) {
    if (!current(trigger) || !this.plugin.openBorePanel) return;
    const initial = drafts.get(trigger)?.initial ?? original ?? {
      id: 'snippet-' + Date.now() + '-' + (++sequence), name: '', description: '',
      envVars: environmentText(this.plugin, this.textEdits, this.scope), scope: this.scope,
    };
    new EnvSnippetModal(this.plugin.openBorePanel, initial, !!original, async snippet => {
      if (!current(trigger)) throw new StaleSnippet();
      try {
        await this.plugin.mutateSettings(settings => {
          if (!current(trigger)) throw new StaleSnippet();
          const list = settings.envSnippets;
          if (original) {
            const index = checkedIndex(list, original);
            list[index] = snippet;
          } else {
            if (list.some(item => item.id === snippet.id)
              || environmentText(this.plugin, this.textEdits, this.scope) !== initial.envVars) throw new StaleSnippet();
            list.push(snippet);
          }
        });
      } catch (error) {
        if (error instanceof SettingsPostCommitError) this.#refreshAfterSave();
        throw error;
      }
      this.#refreshAfterSave();
      new Notice(t(original ? 'settings.envSnippets.updated' : 'settings.envSnippets.saved', { name: snippet.name }));
    }).open(trigger);
  }

  #refreshAfterSave() {
    this.render();
    const doc = this.containerEl.ownerDocument;
    doc.defaultView?.setTimeout(() => {
      if (doc.activeElement === doc.body && this.containerEl.isConnected) {
        this.containerEl.querySelector<HTMLButtonElement>('.claudian-snippet-header button')?.focus({ preventScroll: true });
      }
    }, 150);
  }

  async #insertSnippet(snippet: EnvSnippet) {
    try {
      checkedIndex(this.plugin.settings.envSnippets, snippet);
    } catch {
      new Notice(t('settings.envSnippets.modal.stale'));
      return;
    }
    const snippetContent = snippet.envVars.trim();
    const updates = getEnvironmentScopeUpdates(
      snippetContent,
      snippet.scope ?? this.scope,
    );

    if (await applyEnvironmentEdits(this.plugin, this.textEdits, updates, 'settings.envSnippets.insertFailed')) {
      this.onEnvironmentApplied?.();
    }
  }

  async #deleteSnippet(snippet: EnvSnippet) {
    await this.plugin.mutateSettings((settings) => {
      settings.envSnippets.splice(checkedIndex(settings.envSnippets, snippet), 1);
    });
    this.render();
    new Notice(t('settings.envSnippets.deleted', { name: snippet.name }));
  }

  #shouldDisplaySnippet(snippet: EnvSnippet): boolean {
    if (this.scope === 'shared') {
      return !snippet.scope || snippet.scope === 'shared';
    }

    return snippet.scope === this.scope;
  }
}
