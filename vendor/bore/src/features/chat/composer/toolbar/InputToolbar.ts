import { ContextUsageMeter } from '@/features/chat/composer/toolbar/ContextUsageMeter';
import { PermissionToggle } from '@/features/chat/composer/toolbar/PermissionToggle';
import type { ToolbarCallbacks } from '@/features/chat/composer/toolbar/types';
import { ModelSelector } from '@/shared/toolbar/ModelSelector';
import { ToolbarMenuGroup, type ToolbarMenus } from '@/shared/toolbar/ToolbarMenu';

export function createInputToolbar(
  parentEl: HTMLElement,
  callbacks: ToolbarCallbacks,
  statusEl:HTMLElement=parentEl,
): {
  modelSelector: ModelSelector;
  contextUsageMeter: ContextUsageMeter;
  menus: ToolbarMenus;
  permissionToggle: PermissionToggle;
} {
  const menuGroup = new ToolbarMenuGroup();
  const modelSelector = new ModelSelector(parentEl, callbacks, menuGroup);
  // The status row shares the composer menu group.
  const contextUsageMeter = new ContextUsageMeter(statusEl);
  // Permission is the last control; CSS pushes it to the toolbar's far end.
  const permissionToggle = new PermissionToggle(statusEl, callbacks, menuGroup);

  return {
    modelSelector,
    contextUsageMeter,
    menus: menuGroup,
    permissionToggle,
  };
}
