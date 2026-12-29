import { Menu } from 'obsidian';

import type { ProjectReader } from '@/core/types';
import type { ComposerInfoRow } from '@/features/chat/composer/ComposerInfoRow';
import type { ConversationController } from '@/features/chat/conversation/ConversationController';
import { projectIconId } from '@/features/chat/projects/projectIcon';
import { projectsForPicker } from '@/features/chat/projects/projectOrder';
import { t } from '@/i18n/i18n';

export interface ProjectChipDeps {
  projects: Pick<ProjectReader, 'get' | 'list'>;
  /** The session's conversation or blank draft, which owns what the chip shows and what choosing does. */
  conversation: Pick<ConversationController, 'context' | 'selectProject'>;
}

/**
 * Keep scope visible even when the conversation belongs to the whole vault or its source is missing. A blank draft's chip
 * is a selector between the live projects and No project; a started session's chip is a fixed label. Membership of
 * a started session changes from the session lists.
 */
export class ProjectChip {
  constructor(
    private readonly infoRow: ComposerInfoRow,
    private readonly deps: ProjectChipDeps,
  ) {}

  /** Re-reads membership, the draft seed and its freeze, and the project record; callers refresh after any changes. */
  refresh(): void {
    const { projectId, isDraft, changeable } = this.deps.conversation.context;
    const project = this.deps.projects.get(projectId);
    const missing=!!projectId && !project;
    const label=project?.name ?? (missing?'项目不可用':t('chat.projects.noProject'));
    this.infoRow.setProject({
      label,
      missing,
      icon: project?projectIconId(project):missing?'alert-triangle':'vault',
      ariaLabel: t('chat.projects.chipLabel', { name: label }),
      ...(isDraft ? { hasPopup: 'menu' as const } : {}),
      // A started session's chip is fixed; a draft's is fixed only while its first turn creates the session.
      disabled: !changeable,
      onActivate: anchorEl => this.showMenu(anchorEl, projectId),
    });
  }

  destroy(): void {
    this.infoRow.setProject(null);
  }

  private showMenu(anchorEl: HTMLElement, currentProjectId?: string): void {
    const { conversation } = this.deps;
    const projects = projectsForPicker(this.deps.projects.list());
    const menu = new Menu().setUseNativeMenu(false);
    for (const project of projects) {
      menu.addItem((item) => {
        item.setTitle(project.name);
        if (project.id === currentProjectId) item.setChecked(true);
        item.onClick(() => conversation.selectProject(project.id));
      });
    }
    menu.addSeparator();
    menu.addItem((item) => {
      item.setTitle(t('chat.projects.noProject'));
      if(!currentProjectId) item.setChecked(true);
      item.onClick(() => conversation.selectProject(null));
    });
    const rect = anchorEl.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchorEl.ownerDocument);
  }
}
