/** Frame each existing heading and its following siblings without rebuilding controls. */
export function frameSettingsGroups(container: HTMLElement): void {
  const native = !!container.closest('.zd-bore-native');
  let body: HTMLElement | null = null;
  for (const child of Array.from(container.children)) {
    if (child.classList.contains('setting-item-heading')) {
      const group = container.createDiv({ cls: native ? 'claudian-settings-group zendian-section-card zd-settings-card' : 'claudian-settings-group' });
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', child.textContent?.trim() ?? '');
      container.insertBefore(group, child);
      if (native && container.classList.contains('claudian-settings-provider-content')
        && child.classList.contains('zd-collapsible')) {
        const details = group.createEl('details');
        details.createEl('summary', { text: child.textContent ?? '' });
        child.remove();
        body = details.createDiv({ cls: 'zendian-section-content zd-settings-card-body' });
        continue;
      }
      group.appendChild(child);
      body = group.createDiv({ cls: native ? 'zendian-section-content zd-settings-card-body' : 'claudian-settings-group-body' });
    } else if (body) {
      body.appendChild(child);
    }
  }
}
