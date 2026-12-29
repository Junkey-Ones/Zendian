import type { App, EventRef } from 'obsidian';
import { Notice, TFile } from 'obsidian';

import { formatComposerWikilink } from '@/features/chat/composer/composerWikilinks';

interface FileMenuViewHost {
  appendToActiveInput(text: string): boolean;
}

export interface FileMenuHost {
  readonly app: App;
  activateView(): Promise<void>;
  getView(): FileMenuViewHost | null;
  registerEvent(eventRef: EventRef): void;
}

export async function addFileToClaudian(host: FileMenuHost, file: TFile): Promise<boolean> {
  try {
    await host.activateView();
    const appended = host.getView()?.appendToActiveInput(formatComposerWikilink(file.path)) ?? false;
    if (!appended) {
      new Notice('般若对话尚未就绪。');
    }
    return appended;
  } catch {
    new Notice('无法将文件添加到般若对话。');
    return false;
  }
}

export function registerFileMenu(host: FileMenuHost): void {
  host.registerEvent(
    host.app.workspace.on('file-menu', (menu, file) => {
      if (!(file instanceof TFile)) return;

      menu.addItem((item) => item
        .setTitle('添加到般若对话')
        .setIcon('message-square-plus')
        .onClick(() => addFileToClaudian(host, file)));
    }),
  );
}
