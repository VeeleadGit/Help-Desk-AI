import { AppError, type ErrorCode } from '../domain';

/**
 * Everything that can go wrong with the AI connection, as one stable name each. Texts: `problemText` in `texts.ts`.
 * Names that start with `code_` belong to the result of the template and the stored connection, `token_` to sign-in, `release_` to the release files.
 */
export type AiProblem =
  // Result of the template and stored connection
  | 'code_empty' | 'code_too_long' | 'code_wrong_kind' | 'code_incomplete' | 'code_unreadable' | 'code_version' | 'code_fields'
  | 'code_tenant' | 'code_site' | 'code_library' | 'code_origin' | 'code_app' | 'code_address'
  // Address and versions
  | 'unreachable' | 'not_our_backend' | 'backend_not_configured' | 'backend_too_old' | 'app_too_old' | 'contract_unsupported'
  // Token
  | 'token_api_not_found' | 'token_not_approved' | 'token_user_not_allowed' | 'token_sign_in' | 'token_failed'
  // Answers of the backend
  | 'sign_in' | 'access_refused' | 'articles_unavailable' | 'admin_role_missing' | 'ai_off' | 'user_limit' | 'monthly_limit' | 'busy'
  | 'invalid_request' | 'limit_above_ceiling' | 'unavailable' | 'time_out' | 'offline' | 'cancelled'
  // Administration
  | 'not_connected' | 'test_missing' | 'test_failed' | 'site_owner_only' | 'notice_missing' | 'settings_not_saved'
  // Installation in Azure
  | 'app_id_missing' | 'install_choice' | 'azure_not_approved' | 'azure_no_access' | 'azure_no_role' | 'azure_unavailable' | 'azure_provider' | 'azure_group_used'
  | 'azure_refused' | 'azure_result' | 'azure_failed'
  // Release files
  | 'release_no_key' | 'release_unreachable' | 'release_signature' | 'release_format' | 'release_older' | 'release_hash' | 'release_unsupported';

export interface IAiErrorOptions {
  /** `code` of the problem body, for support. */
  backendCode?: string;
  status?: number;
  /** Request ID of the backend. */
  reference?: string;
  retryAfterSeconds?: number;
  /** Conditional Access challenge. Passed to `getAccessToken` unchanged, after the user clicked. */
  claims?: string;
  /** Message of Azure about a failed installation. Shown as plain text, never written to a log or a list. */
  detail?: string;
}

/** The one error type of the AI area. It is an `AppError`, so shared parts can show it; `rule` is the name of the problem. */
export class AiError extends AppError {
  public readonly problem: AiProblem;
  public readonly backendCode?: string;
  public readonly status?: number;
  public readonly claims?: string;
  public readonly detail?: string;

  public constructor(problem: AiProblem, options: IAiErrorOptions = {}) {
    super(errorCodeOf(problem), `AI: ${problem}${options.backendCode ? ` (${options.backendCode})` : ''}`, {
      rule: problem, reference: options.reference, retryAfterSeconds: options.retryAfterSeconds
    });
    this.name = 'AiError';
    this.problem = problem;
    this.backendCode = options.backendCode;
    this.status = options.status;
    this.claims = options.claims;
    this.detail = options.detail;
    Object.setPrototypeOf(this, AiError.prototype);
  }
}

function errorCodeOf(problem: AiProblem): ErrorCode {
  switch (problem) {
    case 'offline': return 'offline';
    case 'busy':
    case 'user_limit':
    case 'monthly_limit': return 'throttled';
    case 'site_owner_only':
    case 'access_refused':
    case 'admin_role_missing': return 'access_denied';
    case 'not_connected': return 'not_configured';
    default: return /^(code_|limit_|invalid_|install_)/.test(problem) ? 'validation' : 'unexpected';
  }
}

/**
 * Turns what SharePoint reports about a refused token into one of four situations with different people who can help.
 * The numbers are from learn.microsoft.com/entra/identity-platform/reference-error-codes, read on 26 December 2026.
 * How SPFx words the errors of a real tenant is lab test L2; an unknown text gives `token_failed`.
 */
export function tokenError(caught: unknown): AiError {
  if (caught instanceof AiError) {
    return caught;
  }
  const text = describe(caught);
  const number = /AADSTS(\d{5,7})/.exec(text)?.[1] ?? '';
  const backendCode = number ? `AADSTS${number}` : undefined;
  if (API_NOT_FOUND.indexOf(number) >= 0) {
    return new AiError('token_api_not_found', { backendCode });
  }
  if (NOT_APPROVED.indexOf(number) >= 0 || (!number && /consent_required/i.test(text))) {
    return new AiError('token_not_approved', { backendCode });
  }
  if (NOT_ALLOWED.indexOf(number) >= 0) {
    return new AiError('token_user_not_allowed', { backendCode });
  }
  if (SIGN_IN.indexOf(number) >= 0 || (!number && /interaction_required|login_required|popup|user_cancel|monitor_window_timeout/i.test(text))) {
    return new AiError('token_sign_in', { backendCode });
  }
  return new AiError('token_failed', { backendCode });
}

/** The API name does not exist in this tenant, or the enterprise application is missing. */
const API_NOT_FOUND = ['500011', '650052'];
/** Nobody approved the request in the SharePoint admin center. */
const NOT_APPROVED = ['65001', '650057', '65004'];
/** "Assignment required", blocked by Conditional Access, device not compliant, account of another organisation. */
const NOT_ALLOWED = ['50105', '53003', '53000', '53001', '50020', '16000'];
/** Another sign-in step solves it. */
const SIGN_IN = ['50076', '50079', '50058', '50173', '700082', '70043', '50078', '50074', '70044', '50133'];

function describe(caught: unknown): string {
  if (caught instanceof Error) {
    const { errorCode, errorMessage } = caught as Error & { errorCode?: unknown; errorMessage?: unknown };
    return `${String(errorCode ?? '')} ${String(errorMessage ?? '')} ${caught.message}`;
  }
  return typeof caught === 'string' ? caught : '';
}
