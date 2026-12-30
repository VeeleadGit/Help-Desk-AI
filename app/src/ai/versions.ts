import type { Health } from './contract';
import { AiError } from './errors';

export interface ISupportedVersions {
  /** Version of this package. */
  app: string;
  minimumBackend: string;
  /** `major.minor` of the contract the package was built with. */
  contract: string;
}

/** Negative when `a` is older than `b`. Missing parts count as 0: "1.0" equals "1.0.0.0". */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map(text => text.split('.').map(part => parseInt(part, 10) || 0));
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

/** Another major version of the contract is not understood; other minor versions only add fields. */
export function checkBackendVersions(backend: string, contract: string, supported: ISupportedVersions): void {
  if (contract.split('.')[0] !== supported.contract.split('.')[0]) {
    throw new AiError('contract_unsupported');
  }
  if (compareVersions(backend, supported.minimumBackend) < 0) {
    throw new AiError('backend_too_old');
  }
}

export function checkHealth(health: Health, supported: ISupportedVersions): void {
  checkBackendVersions(health.backend_version, health.contract_version, supported);
  if (compareVersions(supported.app, health.min_client_version) < 0) {
    throw new AiError('app_too_old');
  }
  if (health.status !== 'ok') {
    throw new AiError('backend_not_configured');
  }
}
