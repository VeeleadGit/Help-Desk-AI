/**
 * The only way this backend writes to the log.
 *
 * Every field is named here, and all values are numbers, booleans or codes from our own code. There is no field for a question,
 * answer, title, address, token or person, so none can be logged by mistake. The host sends each line to Application Insights in
 * the customer's subscription; nothing is sent to the publisher.
 */
export interface TelemetryEvent {
  event: "request" | "settings_changed" | "usage_purged" | "configuration";
  operation?: string;
  request_id?: string;
  status?: number;
  code?: string;
  outcome?: string;
  duration_ms?: number;
  admin?: boolean;
  replay?: boolean;
  passages_found?: number;
  articles_found?: number;
  search_words?: number;
  sources_shown?: number;
  suspicious_passages?: number;
  history_turns?: number;
  /** Files of the question: how many. Never their names. */
  attachments?: number;
  input_tokens?: number;
  output_tokens?: number;
  model_ms?: number;
  rows_deleted?: number;
  old_state?: string;
  new_state?: string;
  old_monthly_limit?: number;
  new_monthly_limit?: number;
  old_daily_limit?: number;
  new_daily_limit?: number;
  invalid_settings?: string;
  /** Class name and numeric code of an internal error. Never its message: messages can contain addresses and titles. */
  error_class?: string;
  error_code?: string;
}

export interface Telemetry {
  write(event: TelemetryEvent): void;
}

export class LogTelemetry implements Telemetry {
  constructor(private readonly sink: (line: string) => void) {}

  write(event: TelemetryEvent): void {
    this.sink(JSON.stringify(event));
  }
}

/** Describes an error without its message. */
export function describeError(error: unknown): Pick<TelemetryEvent, "error_class" | "error_code"> {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current instanceof Error && current.cause instanceof Error; depth += 1) {
    current = current.cause;
  }
  if (!(current instanceof Error)) return { error_class: typeof current };
  const details = current as { code?: unknown; status?: unknown; statusCode?: unknown; errorNo?: unknown };
  const code = [details.errorNo, details.statusCode, details.status, details.code].find(
    (value): value is string | number => typeof value === "number" || (typeof value === "string" && /^[A-Za-z0-9_.-]{1,60}$/.test(value)),
  );
  return {
    error_class: /^[A-Za-z0-9_$]{1,60}$/.test(current.name) ? current.name : "Error",
    ...(code === undefined ? {} : { error_code: String(code) }),
  };
}
