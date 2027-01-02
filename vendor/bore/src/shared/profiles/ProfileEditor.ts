import { Notice, setIcon } from 'obsidian';

import type { ClaudianSettings } from '@/core/types';
import { type Profile, ProfileChangedError, type ProfileInput, ProfileNameError, type Profiles, type ProfileSetup } from '@/core/types/Profile';
import { t } from '@/i18n/i18n';
import { createProviderIconSvg } from '@/shared/icons';
import type { FeatureHost } from '@/features/FeatureHost';
import { FieldError } from '@/shared/modals/EditorModal';
import { describeProfile, profileChoices, profileModelLabel, profileModels } from '@/shared/profiles/profileOptions';

interface ProfileEditorHost {
  openBorePanel?: FeatureHost['openBorePanel'];
  settings: Readonly<ClaudianSettings>;
  profiles: Profiles;
}

const recordOf = (initial?: ProfileInput | ProfileSetup) => initial && 'name' in initial ? initial : undefined;

const drafts = new WeakMap<HTMLElement, { source: string; input: ProfileInput }>();
const triggers = new WeakMap<HTMLElement, number>();
const pending = new WeakSet<HTMLElement>();
let nextId = 0;

export class ProfileEditor {
  private saving = false;
  private finished = false;
  private disposed = false;
  private keepDraft?: () => void;

  constructor(
    private readonly host: ProfileEditorHost,
    private readonly initial?: ProfileInput | ProfileSetup,
    private readonly onSaved?: (saved: Profile) => void,
    private readonly source?: Profile,
  ) {}

  open(trigger: HTMLElement): void {
    if (!this.host.openBorePanel || !trigger.isConnected || pending.has(trigger)) return;
    const original = recordOf(this.initial);
    if (!triggers.has(trigger)) triggers.set(trigger, ++nextId);
    const key = original?.id ? 'profile:edit:' + original.id : 'profile:create:' + triggers.get(trigger);
    const title = t(original?.id ? 'settings.profiles.title' : 'settings.profiles.add');
    let first: HTMLInputElement | undefined;
    void this.host.openBorePanel({
      kind: 'profile', key, title, trigger,
      mount: (main, actions, close) => {
        first = this.mount(trigger, main, actions, close);
        first.focus();
        return () => this.saving;
      },
      dispose: () => {
        this.disposed = true;
        if (!this.finished) this.keepDraft?.();
      },
    }).then(() => {
      if (!first || first.ownerDocument === trigger.ownerDocument) return;
      trigger.ownerDocument.defaultView?.setTimeout(() => {
        if (first?.isConnected && first.ownerDocument.activeElement === first.ownerDocument.body) first.focus();
      }, 250);
    }).catch(() => new Notice(t('settings.profiles.failure')));
  }

  private mount(trigger: HTMLElement, main: HTMLElement, actions: HTMLElement, close: () => void) {
    const source = JSON.stringify(this.initial ?? null);
    const draft = drafts.get(trigger);
    const initial = draft?.source === source ? draft.input : this.initial;
    const record = recordOf(initial);
    const nameLabel = t('settings.profiles.name');
    const about = main.createEl('label', { cls: 'zd-profile-field' });
    about.createSpan({text: nameLabel});
    const input = about.createEl('input', {
      cls: 'zd-profile-name', attr: { type: 'text', 'aria-label': nameLabel, required: 'true' },
    });
    input.value = record?.name ?? '';
    const nameError = new FieldError(input, about);
    const description = this.#text(main, t('settings.profiles.description'), record?.description, 2);
    const bar = main.createDiv({ cls: 'zd-profile-options' });
    const prompt = this.#text(main, t('settings.profiles.prompt'), record?.prompt, 5);
    prompt.setAttribute('aria-description', t('settings.profiles.hint'));
    main.createDiv({ cls: 'zd-panel-caption', text: t('settings.profiles.hint') });

    const { settings } = this.host;
    const models = profileModels(settings);
    const current = initial && describeProfile(settings, initial, models);
    const { select: model, icon: modelIcon } = this.#picker(bar, t('chat.modelPicker.model'));
    if (current && !current.setup) model.createEl('option', { text: current.detail, value: '' });
    const groups = new Map<string, HTMLOptGroupElement>();
    for (const [index, option] of models.entries()) {
      let group = groups.get(option.providerId);
      if (!group) {
        group = model.createEl('optgroup', { attr: { label: option.providerLabel ?? '' } });
        groups.set(option.providerId, group);
      }
      const item = group.createEl('option', { text: profileModelLabel(option, option.providerLabel), value: String(index) });
      item.selected = option.providerId === current?.setup?.providerId && option.value === current?.setup?.model;
    }
    if (!model.options.length) {
      model.createEl('option', { text: t('chat.modelPicker.empty'), value: '' });
      model.disabled = true;
    }

    const effort = this.#choice(bar, t('settings.profiles.effort'));
    const permission = this.#choice(bar, t('chat.permissionMode.label'));
    setIcon(permission.icon, 'shield-check');
    const drawEffort = () => drawLevel(effort.icon, effort.select.selectedIndex, effort.select.options.length);
    effort.select.addEventListener('change', drawEffort);
    const selectedModel = () => model.value ? models[Number(model.value)] : undefined;
    const signature = (options: ReturnType<typeof profileChoices>) =>
      JSON.stringify([options.efforts.map(o => o.value), options.modes.map(o => o.value)]);
    let shownChoices: string | undefined;
    let previousProvider: string | undefined;
    const updateChoices = (initialSetup?: ReturnType<typeof profileChoices> | null) => {
      const selected = selectedModel();
      const setup = initialSetup ?? (selected && profileChoices(settings, selected.providerId, selected.value));
      // An unavailable profile has no setup to show, but a replacement model must still keep its choices.
      shownChoices = setup && signature(setup);
      const next = setup ?? initial;
      const keeps = (options: readonly { value: string }[] | undefined, value: string) =>
        next?.providerId === previousProvider && !!options?.some(option => option.value === value);
      effort.update(setup?.efforts ?? [], keeps(setup?.efforts, effort.value()) ? effort.value() : next?.reasoning);
      permission.update(setup?.modes ?? [], keeps(setup?.modes, permission.value()) ? permission.value() : next?.permissionMode);
      previousProvider = next?.providerId;
      drawEffort();
      // A closed menu reads out only the option, not the group that names its provider.
      model.setAttribute('aria-description', selected?.providerLabel ?? '');
      const logo = selected ? selected.providerIcon : current?.icon;
      modelIcon.empty();
      if (logo) {
        createProviderIconSvg(logo, {
            width: 16, height: 16, parent: modelIcon, className: 'claudian-profile-icon', dataProvider: selected?.providerId ?? initial?.providerId,
        });
      }
    };
    updateChoices(current?.setup);
    model.addEventListener('change', () => updateChoices());
    const cancel = actions.createEl('button', { text: t('common.cancel'), attr: { type: 'button' } });
    const save = actions.createEl('button', { cls: 'mod-cta', text: t('common.save'), attr: { type: 'button' } });
    save.disabled = model.disabled;
    const finish = () => {
      this.finished = true;
      drafts.delete(trigger);
      if (!this.disposed) close();
    };
    cancel.addEventListener('click', () => { if (!this.saving) finish(); });

    const initialValues = [model.value, effort.value(), permission.value()];
    const read = (): ProfileInput | undefined => {
      const selected = selectedModel();
      const unchanged = model.value === initialValues[0] && effort.value() === initialValues[1] && permission.value() === initialValues[2];
      const selection = initial && unchanged ? initial : selected && {
        providerId: selected.providerId, model: selected.value,
        reasoning: effort.value() || null, permissionMode: permission.value() || null,
      };
      if (!selection) return;
      return { ...selection, id: record?.id, name: input.value, description: description.value, prompt: prompt.value };
    };
    this.keepDraft = () => {
      const value = read();
      if (value) drafts.set(trigger, { source, input: value });
    };

    const choices = (state: Readonly<ClaudianSettings>, providerId: string, value: string) => {
      if (!profileModels(state).some(m => m.providerId === providerId && m.value === value)) return null;
      const options = profileChoices(state, providerId, value);
      return signature(options);
    };
    const submit = async () => {
      if (this.saving || this.finished || this.disposed || save.disabled) return;
      const value = read();
      if (!value) return;
      pending.add(trigger);
      this.saving = save.disabled = cancel.disabled = main.inert = true;
      let saved: Profile;
      try {
        const selected = selectedModel();
        if (selected && shownChoices !==
          choices(this.host.settings, selected.providerId, selected.value)) throw new ProfileChangedError();
        saved = await this.host.profiles.save(value, this.source);
      } catch (cause) {
        this.saving = save.disabled = cancel.disabled = main.inert = false;
        if (cause instanceof ProfileNameError) {
          nameError.show(t(cause.reason === 'duplicate' ? 'settings.profiles.duplicateName' : 'settings.profiles.required'));
        } else {
          new Notice(t(cause instanceof ProfileChangedError ? 'settings.profiles.changed' : 'settings.profiles.failure'));
        }
        return;
      } finally {
        pending.delete(trigger);
      }
      finish();
      if (trigger.isConnected) this.onSaved?.(saved);
    };
    save.addEventListener('click', () => { void submit(); });
    return input;
  }

  #text(parent: HTMLElement, label: string, value: string | undefined, rows: number): HTMLTextAreaElement {
    const group = parent.createEl('label', { cls: 'zd-profile-field' });
    group.createSpan({ text: label });
    const field = group.createEl('textarea', { attr: { rows: String(rows), 'aria-label': label } });
    field.value = value ?? '';
    return field;
  }

  #picker(parent: HTMLElement, label: string) {
    const el = parent.createEl('label', { cls: 'zd-profile-field' });
    const caption = el.createSpan();
    const icon = caption.createSpan({ cls: 'claudian-profile-picker-icon', attr: { 'aria-hidden': 'true' } });
    caption.createSpan({ text: label });
    return { el, icon, select: el.createEl('select', { cls: 'dropdown', attr: { 'aria-label': label } }) };
  }

  #choice(parent: HTMLElement, label: string) {
    const picker = this.#picker(parent, label);
    const { el, select } = picker;
    return {
      ...picker,
      update(options: readonly { value: string; label: string; ariaLabel?: string }[], value?: string | null) {
        select.empty();
        for (const option of options) {
          select.createEl('option', { value: option.value, text: option.ariaLabel ?? option.label });
        }
        // Preserve a fixed provider value even when there is no control to show.
        if (!options.length && value) select.createEl('option', { value, text: value });
        select.value = value ?? '';
        el.toggleClass('claudian-hidden', !options.length);
      },
      value: () => select.value,
    };
  }
}

/** Rising bars, filled up to the chosen level. */
function drawLevel(parent: HTMLElement, level: number, count: number): void {
  parent.empty();
  const svg = parent.createSvg('svg', { attr: { viewBox: '0 0 24 24', fill: 'currentColor' } });
  const step = 20 / count;
  for (let index = 0; index < count; index++) {
    const height = 5 + 13 * (index + 1) / count;
    svg.createSvg('rect', { attr: {
      x: 2 + index * step, y: 20 - height, width: step * 0.7, height, rx: 1, opacity: index <= level ? 1 : 0.25,
    } });
  }
}
