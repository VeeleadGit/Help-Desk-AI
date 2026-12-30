import { describe, expect, it } from "vitest";
import { API_APP, createToken, SPFX, TENANT, unsignedToken } from "../support/tokens";
import { ADMIN, ALICE, OWNER, World, type Operation } from "../support/world";

const OTHER = "77777777-7777-4777-8777-777777777777";
const PROTECTED: Operation[] = ["connection-test", "prepare", "ask", "get-settings", "put-settings"];

describe("token checks in our own code (ST-2)", () => {
  const world = new World();
  const base = { iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: API_APP, tid: TENANT, azp: SPFX, scp: "Helpdesk.Use", oid: ALICE, exp: 4_000_000_000, roles: ["Helpdesk.Admin"] };
  const at = world.now;

  const cases: [string, () => Promise<string | null> | string | null, number, string][] = [
    ["no token", () => null, 401, "token_missing"],
    ["not a token", () => "abc", 401, "token_invalid"],
    ["alg none", () => unsignedToken(base, "none"), 401, "token_invalid"],
    ["alg none with an invented signature", () => unsignedToken(base, "none", "AAAA"), 401, "token_invalid"],
    ["HS256", () => unsignedToken(base, "HS256", "AAAA"), 401, "token_invalid"],
    ["signed by a foreign key", () => createToken(ALICE, { issuedAt: at, foreignKey: true }), 401, "token_invalid"],
    ["expired", () => createToken(ALICE, { issuedAt: new Date(at.getTime() - 7_200_000) }), 401, "token_expired"],
    ["no expiry", () => createToken(ALICE, { issuedAt: at, without: ["exp"] }), 401, "token_invalid"],
    ["not yet valid", () => createToken(ALICE, { issuedAt: at, claims: { nbf: Math.floor(at.getTime() / 1000) + 600 } }), 401, "token_invalid"],
    ["another API", () => createToken(ALICE, { issuedAt: at, claims: { aud: "00000003-0000-0000-c000-000000000000" } }), 401, "token_invalid"],
    ["identifier URI as audience", () => createToken(ALICE, { issuedAt: at, claims: { aud: `api://backend.example/${API_APP}` } }), 401, "token_invalid"],
    ["another tenant", () => createToken(ALICE, { issuedAt: at, claims: { tid: OTHER, iss: `https://login.microsoftonline.com/${OTHER}/v2.0` } }), 403, "wrong_tenant"],
    ["another issuer", () => createToken(ALICE, { issuedAt: at, claims: { iss: "https://login.example/v2.0" } }), 401, "token_invalid"],
    ["version 1 issuer", () => createToken(ALICE, { issuedAt: at, claims: { iss: `https://sts.windows.net/${TENANT}/` } }), 401, "token_invalid"],
    ["client not listed", () => createToken(ALICE, { issuedAt: at, claims: { azp: OTHER } }), 403, "client_not_allowed"],
    ["no client", () => createToken(ALICE, { issuedAt: at, without: ["azp"] }), 403, "client_not_allowed"],
    ["application token without scp", () => createToken(ALICE, { issuedAt: at, without: ["scp"], claims: { roles: ["Helpdesk.Admin"] } }), 403, "scope_missing"],
    ["similar scope", () => createToken(ALICE, { issuedAt: at, claims: { scp: "Helpdesk.UseLess openid" } }), 403, "scope_missing"],
    ["no person", () => createToken(ALICE, { issuedAt: at, without: ["oid"] }), 401, "token_invalid"],
    ["person is not an ID", () => createToken("a' or true", { issuedAt: at }), 401, "token_invalid"],
  ];

  it.each(cases)("refuses: %s", async (_name, token, status, code) => {
    for (const operation of PROTECTED) {
      const answer = await world.call(operation, { token: await token(), body: operation === "ask" || operation === "prepare" ? { question: "vpn broken" } : operation === "put-settings" ? { state: "off" } : undefined });
      expect([operation, answer.status, answer.body.code]).toEqual([operation, status, code]);
    }
    expect(world.model.costlyCalls).toBe(0);
    expect(world.usageTable.rows.size).toBe(0);
  });

  it("accepts a correct token and ignores a user named in the request", async () => {
    const open = await new World({ dailyQuestionsPerUser: 1 }).open();
    const named = { oid: ADMIN, user: ADMIN, user_id: ADMIN };
    expect((await open.ask(ALICE, "Where is the printer?", named)).status).toBe(200);
    expect((await open.ask(ALICE, "Where is the printer?", named)).body.code).toBe("user_daily_limit");
    expect((await open.call("get-settings", { user: ALICE, query: named })).status).toBe(403);
  });

  it("knows the person who installed the backend as an administrator", async () => {
    expect((await world.call("get-settings", { user: OWNER })).status).toBe(200);
    expect((await world.call("connection-test", { user: OWNER })).body.caller_is_admin).toBe(true);
  });

  it("needs an administrator for the settings", async () => {
    for (const operation of ["get-settings", "put-settings"] as const) {
      const answer = await world.call(operation, { user: ALICE, ...(operation === "put-settings" ? { body: { state: "off" } } : {}) });
      expect([answer.status, answer.body.code]).toEqual([403, "role_missing"]);
    }
  });

  it("does not accept a role that only looks like the administrator role", async () => {
    const answer = await world.call("get-settings", { user: ALICE, tokenOptions: { claims: { roles: "Helpdesk.Admin" } } });
    expect(answer.status).toBe(403);
  });
});
