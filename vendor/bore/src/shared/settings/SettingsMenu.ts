import { Menu } from 'obsidian';

/** Open in the button's own window, including a detached settings window. */
export function settingsMenu(button: HTMLButtonElement, populate: (menu: Menu) => void): void {
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  const open = () => {
    if (button.disabled || button.getAttribute('aria-expanded') === 'true') return;
    const menu = new Menu();
    populate(menu);
    const rect = button.getBoundingClientRect();
    menu.onHide(() => button.setAttribute('aria-expanded', 'false'));
    button.setAttribute('aria-expanded', 'true');
    menu.showAtPosition({ x: rect.left, y: rect.bottom }, button.ownerDocument);
  };
  button.addEventListener('click', open);
  button.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    open();
  });
}
