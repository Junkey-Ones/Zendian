import { Notice } from 'obsidian';

/** Shows what is wrong with a field right after it, until the field is edited. */
export class FieldError {
  readonly #el: HTMLElement;

  constructor(private readonly field: HTMLInputElement | HTMLTextAreaElement, parent: HTMLElement) {
    this.#el = parent.createDiv({ cls: 'claudian-editor-error' });
    field.addEventListener('input', () => {
      this.#el.empty();
      this.#el.removeAttribute('role');
      field.removeAttribute('aria-invalid');
    });
  }

  /** Falls back to a notice when the editor was closed before its save failed. */
  show(message: string): void {
    if (!this.field.isConnected) {
      new Notice(message);
      return;
    }
    this.field.setAttribute('aria-invalid', 'true');
    this.#el.setAttribute('role', 'alert');
    this.#el.setText(message);
    this.field.focus();
  }
}
