import { toProviderRuntimeModelId } from '@/core/providers/modelSelection';
import { ProviderRegistry } from '@/core/providers/ProviderRegistry';
import type { ProviderId, ProviderUIOption } from '@/core/providers/types';

/**
 * Every enabled provider's model options, tagged with their provider for a model picker that can
 * switch providers. The picker lists providers in the settings tab's order; default-model fallback
 * keeps its own priority.
 */
export function getProviderPickerModelOptions(
  getSettings: (providerId: ProviderId) => Record<string, unknown>,
  showUnavailable = false,
): (ProviderUIOption & { providerId: ProviderId; isAvailable?: boolean })[] {
  return ProviderRegistry.getRegisteredProviderIds()
    .flatMap((providerId) => {
      const settings = getSettings(providerId);
      if (!ProviderRegistry.isEnabled(providerId, settings)) return [];
      const uiConfig = ProviderRegistry.getChatUIConfig(providerId);
      const providerIcon = uiConfig.getProviderIcon?.() ?? undefined;
      const providerLabel = ProviderRegistry.getProviderDisplayName(providerId);
      const options = uiConfig.getModelOptions(settings);
      if (showUnavailable && !options.length) return [{
        providerId, providerIcon, providerLabel, value: '', label: '没有可用模型', isAvailable: false,
        description: '请检查 CLI 是否已安装、是否已登录或配置 API，然后在提供商设置刷新模型目录。',
      }];
      return options.map(model => {
        const id = toProviderRuntimeModelId(providerId, model.value);
        const actual = (model as { resolvedModel?: string }).resolvedModel;
        const reason = model.isAvailable === false ? '当前连接不支持此模型' : '';
        const description = [...new Set([reason, id, actual, model.description]
          .filter(value => value && value !== model.label))].join(' · ');
        return { ...model, description, providerIcon, providerId, providerLabel };
      });
    });
}
