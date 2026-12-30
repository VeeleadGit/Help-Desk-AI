import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

export const TENANT = "11111111-1111-4111-8111-111111111111";
export const API_APP = "22222222-2222-4222-8222-222222222222";
export const SPFX = "08e18876-6177-487e-b8b5-cf950c1e598c";

const trusted = await generateKeyPair("RS256");
const foreign = await generateKeyPair("RS256");
export const entraKeys = createLocalJWKSet({ keys: [{ ...(await exportJWK(trusted.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });

export interface TokenOptions {
  claims?: Record<string, unknown>;
  /** Claims to leave out. */
  without?: string[];
  foreignKey?: boolean;
  issuedAt?: Date;
  lifetimeSeconds?: number;
}

/** A token as Entra ID version 2 issues it, signed with a real RSA key. */
export async function createToken(objectId: string, options: TokenOptions = {}): Promise<string> {
  const issued = Math.floor((options.issuedAt ?? new Date()).getTime() / 1000);
  const claims: Record<string, unknown> = {
    iss: `https://login.microsoftonline.com/${TENANT}/v2.0`,
    aud: API_APP,
    tid: TENANT,
    azp: SPFX,
    scp: "Helpdesk.Use",
    oid: objectId,
    iat: issued,
    nbf: issued,
    exp: issued + (options.lifetimeSeconds ?? 3_600),
    ver: "2.0",
    ...options.claims,
  };
  const kept = Object.fromEntries(Object.entries(claims).filter(([name]) => !options.without?.includes(name)));
  return new SignJWT(kept).setProtectedHeader({ alg: "RS256", kid: "k1", typ: "JWT" }).sign((options.foreignKey ? foreign : trusted).privateKey);
}

export function unsignedToken(payload: Record<string, unknown>, alg = "none", signature = ""): string {
  const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg, kid: "k1" })}.${encode(payload)}.${signature}`;
}
