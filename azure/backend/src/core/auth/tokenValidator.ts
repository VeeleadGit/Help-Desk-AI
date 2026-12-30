import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import type { Config } from "../../config";
import { ProblemError } from "../../http/problem";
import { systemClock, type Clock } from "../clock";

export const REQUIRED_SCOPE = "Helpdesk.Use";
export const ADMIN_ROLE = "Helpdesk.Admin";

/** The signed-in person, taken only from the verified token. */
export interface Caller {
  objectId: string;
  tenantId: string;
  isAdmin: boolean;
}

export interface TokenValidator {
  validate(authorizationHeader: string | null): Promise<Caller>;
}

type ValidatorConfig = Pick<Config, "tenantId" | "apiAppId" | "allowedClientIds" | "adminObjectIds">;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOKEN_LENGTH = 16_000;

export function entraKeys(tenantId: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`), {
    timeoutDuration: 5_000,
    cooldownDuration: 30_000,
    cacheMaxAge: 12 * 60 * 60 * 1000,
  });
}

/**
 * Full token check in our own code. The platform sign-in in front of the function app is a second layer, not a replacement:
 * a wrong platform setting must not open the API.
 */
export class EntraTokenValidator implements TokenValidator {
  constructor(
    private readonly config: ValidatorConfig,
    private readonly keys: JWTVerifyGetKey = entraKeys(config.tenantId),
    private readonly clock: Clock = systemClock,
  ) {}

  async validate(authorizationHeader: string | null): Promise<Caller> {
    const token = readBearer(authorizationHeader);
    const payload = await this.verify(token);

    // The signature and audience are proven here. The tenant is checked separately so that the app can name the exact fault.
    if (typeof payload["tid"] !== "string" || payload["tid"].toLowerCase() !== this.config.tenantId) throw new ProblemError("wrong_tenant");
    if (payload.iss !== `https://login.microsoftonline.com/${this.config.tenantId}/v2.0`) throw new ProblemError("token_invalid");

    const client = payload["azp"];
    if (typeof client !== "string" || !this.config.allowedClientIds.has(client.toLowerCase())) throw new ProblemError("client_not_allowed");

    // Tokens without scp belong to an application, not to a person.
    const scopes = typeof payload["scp"] === "string" ? payload["scp"].split(" ") : [];
    if (!scopes.includes(REQUIRED_SCOPE)) throw new ProblemError("scope_missing");

    const objectId = payload["oid"];
    if (typeof objectId !== "string" || !GUID.test(objectId)) throw new ProblemError("token_invalid");

    const roles = Array.isArray(payload["roles"]) ? payload["roles"] : [];
    return {
      objectId: objectId.toLowerCase(),
      tenantId: this.config.tenantId,
      isAdmin: roles.includes(ADMIN_ROLE) || this.config.adminObjectIds.has(objectId.toLowerCase()),
    };
  }

  private async verify(token: string): Promise<JWTPayload> {
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        algorithms: ["RS256"],
        audience: this.config.apiAppId,
        clockTolerance: 60,
        requiredClaims: ["exp", "iss", "aud"],
        currentDate: this.clock(),
      });
      return payload;
    } catch (error) {
      if (error instanceof errors.JWTExpired) throw new ProblemError("token_expired");
      if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
        // Entra ID's keys could not be read. This is our fault, not the caller's, and the caller is refused.
        throw new ProblemError("unexpected_error", { cause: error, retryAfterSeconds: 10 });
      }
      throw new ProblemError("token_invalid", { cause: error });
    }
  }
}

function readBearer(header: string | null): string {
  if (header === null || header.trim() === "") throw new ProblemError("token_missing");
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header.trim());
  if (match?.[1] === undefined || match[1].length > MAX_TOKEN_LENGTH) throw new ProblemError("token_invalid");
  return match[1];
}
