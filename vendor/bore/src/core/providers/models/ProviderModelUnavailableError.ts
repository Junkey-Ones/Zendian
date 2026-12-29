export class ProviderModelUnavailableError extends Error {
  constructor(providerName: string) {
    super(`所选 ${providerName} 模型不可用，请在般若提供商设置中检查 CLI 和登录状态，刷新目录后选择已启用的模型。`);
    this.name = 'ProviderModelUnavailableError';
  }
}
