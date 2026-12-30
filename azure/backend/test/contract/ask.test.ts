import { describe, expect, it } from "vitest";
import { ModelError } from "../../src/core/model/model";
import type { PromptData } from "../support/fakeAzure";
import { ADMIN, ALICE, BOB, EDDA, ORIGIN, OWNER, PRINTER, VPN, World } from "../support/world";

const lastPrompt = (world: World): PromptData => JSON.parse(world.model.prompts.at(-1)?.data ?? "{}") as PromptData;

describe("answers", () => {
  it("answers with the article of the request as the source", async () => {
    const world = await new World().open();
    const answer = await world.ask(ALICE, "VPN down after password change");
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({
      status: "answered",
      outcome: "answered",
      answer: "Do this. [1]",
      sources: [{ ref: 1, title: "Reset the VPN client", url: "https://contoso.sharepoint.com/sites/it/HDKnowledgeDocuments/vpn.html", source_type: "knowledge_base", last_modified: "2026-11-02T09:00:00Z" }],
      category: "Network",
      subcategory: "VPN",
      show_resolution_buttons: true,
      usage: { remaining_today: 29 },
    });
    expect(world.model.prompts).toHaveLength(1);
  });

  it("gives the model the sent text, numbered, and shows only the articles it used", async () => {
    const world = await new World().open();
    world.model.respond = () => ({ coverage: "full", answer: "Room 4711. [2]", follow_up_questions: [], subject: "", description: "", category: "", subcategory: "", priority: "Low" });
    const { body } = await world.ask(BOB, "Where is the payroll printer?", { articles: [VPN, PRINTER] });
    expect(lastPrompt(world).articles.map((article) => [article.number, article.title, article.passages.length])).toEqual([[1, VPN.title, 1], [2, PRINTER.title, 1]]);
    expect(body.sources).toEqual([{ ref: 1, title: PRINTER.title, url: PRINTER.url, source_type: "knowledge_base" }]);
    expect(body.answer).toBe("Room 4711. [1]");
  });

  it("gives the description of the files to the model as data and returns it", async () => {
    const world = await new World().open();
    const { body } = await world.ask(ALICE, "What does this mean?", { attachment_summary: "The VPN client shows error 809." });
    expect(body.attachment_summary).toBe("The VPN client shows error 809.");
    expect(JSON.parse(world.model.prompts[0]?.data ?? "{}")).toMatchObject({ attached_files: "The VPN client shows error 809." });
    expect(world.model.prompts[0]?.instructions).not.toContain("809");
  });

  it("returns a ticket draft, but no answer, when the articles do not cover the question", async () => {
    const world = await new World().open();
    world.model.respond = () => ({ coverage: "none", answer: "Maybe try [1]", follow_up_questions: ["x?"], subject: "VPN", description: "No VPN.", category: "Network", subcategory: "", priority: "High" });
    const { body } = await world.ask(ALICE, "VPN on my fridge");
    expect(body).toMatchObject({ status: "not_found", outcome: "no_match", answer: "", sources: [], follow_up_questions: [], subject: "VPN", suggested_priority: "High", show_resolution_buttons: false });
  });

  it("marks a partial answer", async () => {
    const world = await new World().open();
    world.model.respond = () => ({ coverage: "partial", answer: "Only this part is covered. [1]", follow_up_questions: [], subject: "", description: "", category: "", subcategory: "", priority: "Low" });
    expect((await world.ask(ALICE, "VPN and phone")).body).toMatchObject({ status: "answered", outcome: "partly_covered" });
  });
});

describe("refused before any cost (ST-3)", () => {
  it("off, administrators only, limit", async () => {
    const world = await new World({ dailyQuestionsPerUser: 1 }).open();
    const before = world.model.costlyCalls;
    const code = async (user: string): Promise<string> => (await world.ask(user, "VPN down")).body.code as string;

    await world.setState("off");
    expect(await code(ALICE)).toBe("ai_off");
    expect(await code(ADMIN)).toBe("ai_off");
    await world.setState("admins");
    expect(await code(ALICE)).toBe("ai_admins_only");
    expect((await world.prepare(ALICE, "VPN down")).body.code).toBe("ai_admins_only");
    await world.setState("everyone");
    expect(world.model.costlyCalls).toBe(before);

    expect((await world.ask(ALICE, "VPN down")).status).toBe(200);
    const after = world.model.costlyCalls;
    expect(await code(ALICE)).toBe("user_daily_limit");
    expect(world.model.costlyCalls).toBe(after);
  });

  it("starts switched off", async () => {
    expect((await new World().ask(ALICE, "VPN down")).body.code).toBe("ai_off");
  });

  it("lets the person who installed the backend ask while only administrators may", async () => {
    const world = new World();
    await world.setState("admins");
    expect((await world.ask(OWNER, "VPN down")).status).toBe(200);
  });

  it("refuses when the storage of the limits cannot be read", async () => {
    const world = await new World().open();
    world.usageTable.broken = 500;
    const answer = await world.ask(ALICE, "VPN down");
    expect([answer.status, answer.body.code]).toEqual([503, "storage_unavailable"]);
    expect(world.model.prompts).toHaveLength(0);
  });
});

describe("question limits", () => {
  it("allows exactly the daily number, and starts again at 00:00 UTC", async () => {
    const world = await new World({ dailyQuestionsPerUser: 3 }).open();
    world.now = new Date("2026-12-25T23:58:20Z");
    for (const left of [2, 1, 0]) expect((await world.ask(ALICE, "VPN down")).body.usage.remaining_today).toBe(left);
    const refused = await world.ask(ALICE, "VPN down");
    expect([refused.status, refused.body.code, refused.body.retry_after_seconds, refused.headers["Retry-After"]]).toEqual([429, "user_daily_limit", 100, "100"]);
    expect((await world.ask(BOB, "VPN down")).status).toBe(200);
    world.now = new Date("2026-12-26T00:00:00Z");
    expect((await world.ask(ALICE, "VPN down")).status).toBe(200);
  });

  it("stops everybody at the monthly number until the next month", async () => {
    const world = await new World({ monthlyQuestionCeiling: 2 }).open();
    await world.ask(ALICE, "VPN down");
    await world.ask(BOB, "VPN down");
    const refused = await world.ask(EDDA, "VPN down");
    expect([refused.body.code, refused.body.retry_after_seconds]).toEqual(["monthly_limit", 6 * 86_400 + 14 * 3_600]);
    world.now = new Date("2027-01-01T00:00:00Z");
    expect((await world.ask(EDDA, "VPN down")).status).toBe(200);
  });

  it("never exceeds the limit when questions arrive at the same moment", async () => {
    const world = await new World({ dailyQuestionsPerUser: 2 }).open();
    const answers = await Promise.all(Array.from({ length: 6 }, () => world.ask(ALICE, "VPN down")));
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(2);
    expect(world.model.prompts).toHaveLength(2);
  });

  it("does not count a repeated request twice, but does not let one ID open endless questions", async () => {
    const world = await new World({ dailyQuestionsPerUser: 2 }).open();
    const client_request_id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    const left = async (user = ALICE): Promise<number | undefined> => (await world.ask(user, "VPN down", { client_request_id })).body.usage?.remaining_today;
    expect([await left(), await left(), await left()]).toEqual([1, 1, 1]);
    expect(await left()).toBe(0);
    expect(await left(BOB)).toBe(1);
  });

  it("counts the same ID again after ten minutes", async () => {
    const world = await new World().open();
    const extra = { client_request_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" };
    await world.ask(ALICE, "VPN down", extra);
    world.now = new Date(world.now.getTime() + 601_000);
    expect((await world.ask(ALICE, "VPN down", extra)).body.usage.remaining_today).toBe(28);
  });

  it("counts both steps of a question once", async () => {
    const world = await new World({ dailyQuestionsPerUser: 1 }).open();
    const client_request_id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect((await world.prepare(ALICE, "VPN down")).body.usage.remaining_today).toBe(0);
    expect((await world.ask(ALICE, "VPN down", { client_request_id })).status).toBe(200);
    expect((await world.prepare(ALICE, "Printer", { client_request_id: "8c9e6679-7425-40de-944b-e07fc1f90ae7" })).body.code).toBe("user_daily_limit");
  });

  it("gives the question back when the second step finds the model busy", async () => {
    const world = await new World().open();
    await world.prepare(ALICE, "VPN down");
    world.model.chatError = new ModelError("busy");
    await world.ask(ALICE, "VPN down", { client_request_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" });
    world.model.chatError = undefined;
    expect((await world.ask(ALICE, "VPN down")).body.usage.remaining_today).toBe(29);
  });

  it("stops a person who calls the model without end", async () => {
    const world = await new World({ dailyQuestionsPerUser: 200 }).open();
    let last = await world.ask(ALICE, "VPN down");
    for (let count = 0; count < 40; count += 1) last = await world.ask(ALICE, "VPN down");
    expect([last.status, last.body.code]).toEqual([429, "rate_limited"]);
    expect(world.model.prompts).toHaveLength(40);
  });

  it("gives the question back when the model is busy, but not without end", async () => {
    const world = await new World().open();
    world.model.chatError = new ModelError("busy", 12);
    const busy = await world.ask(ALICE, "VPN down");
    expect([busy.status, busy.body.code, busy.body.retry_after_seconds]).toEqual([429, "model_busy", 12]);
    for (let count = 0; count < 12; count += 1) await world.ask(ALICE, "VPN down");
    world.model.chatError = undefined;
    expect((await world.ask(ALICE, "VPN down")).body.usage.remaining_today).toBe(26);
  });
});

describe("faults", () => {
  const faults: [string, (world: World) => void, number, string][] = [
    ["model retired", (world) => void (world.model.chatError = new ModelError("retired")), 503, "model_retired"],
    ["model missing", (world) => void (world.model.chatError = new ModelError("deployment_not_found")), 503, "model_unavailable"],
    ["output is not JSON", (world) => void (world.model.respond = () => ({ kind: "text", text: "Sure! [1]", inputTokens: 1, outputTokens: 1 })), 503, "model_unavailable"],
  ];
  it.each(faults)("%s", async (_name, breakIt, status, code) => {
    const world = await new World().open();
    breakIt(world);
    const answer = await world.ask(ALICE, "VPN down");
    expect([answer.status, answer.body.code]).toEqual([status, code]);
  });

  it("reports a question that the safety filter stopped as blocked", async () => {
    const world = await new World().open();
    world.model.respond = () => ({ kind: "blocked" });
    expect((await world.ask(ALICE, "VPN down")).body).toMatchObject({ status: "not_found", outcome: "blocked", answer: "", show_resolution_buttons: false });
  });
});

const only = (change: Record<string, unknown>): Record<string, unknown> => ({ question: "vpn", articles: [{ ...VPN, ...change }] });

describe("request limits", () => {
  it.each([
    [{ question: "ab" }, "question_too_short"],
    [{ question: "   a   " }, "question_too_short"],
    [{ question: "x".repeat(2_001) }, "question_too_long"],
    [{}, "invalid_request"],
    [{ question: 5 }, "invalid_request"],
    [[], "invalid_request"],
    [{ question: "vpn", conversation_history: Array(6).fill({ question: "a", answer: "b" }) }, "invalid_request"],
    [{ question: "vpn", conversation_history: [{ question: "a", answer: "b".repeat(1_501) }] }, "invalid_request"],
    [{ question: "vpn", conversation_history: [{ question: "a" }] }, "invalid_request"],
    [{ question: "vpn", categories: Array(51).fill({ name: "a" }) }, "invalid_request"],
    [{ question: "vpn", categories: [{ name: "a".repeat(101) }] }, "invalid_request"],
    [{ question: "vpn", client_request_id: "../../m202612" }, "invalid_request"],
    [{ question: "vpn" }, "invalid_request"],
    [{ question: "vpn", articles: [] }, "invalid_request"],
    [{ question: "vpn", articles: Array(9).fill(VPN) }, "invalid_request"],
    [only({ title: " " }), "invalid_request"],
    [only({ passages: [] }), "invalid_request"],
    [only({ passages: Array(21).fill({ text: "a" }) }), "invalid_request"],
    [only({ passages: [{ text: "a".repeat(4_001) }] }), "invalid_request"],
    [only({ passages: [{ text: "" }] }), "invalid_request"],
    [only({ last_modified: "yesterday" }), "invalid_request"],
    [only({ url: "https://evil.example/a.html" }), "invalid_request"],
    [only({ url: `${ORIGIN}.evil.example/a.html` }), "invalid_request"],
    [only({ url: "https://user@contoso.sharepoint.com/a.html" }), "invalid_request"],
    [only({ url: "javascript:alert(1)" }), "invalid_request"],
    [{ question: "vpn", articles: [VPN], attachment_summary: "a".repeat(1_501) }, "invalid_request"],
  ])("refuses %#", async (body, code) => {
    const world = await new World().open();
    const before = world.model.costlyCalls;
    const answer = await world.call("ask", { user: ALICE, body });
    expect([answer.status, answer.body.code]).toEqual([400, code]);
    expect(world.model.costlyCalls).toBe(before);
  });

  it("refuses a body above 256 KB and accepts the largest valid request in accented text", async () => {
    const world = await new World().open();
    const tooLarge = await world.call("ask", { user: ALICE, rawBody: JSON.stringify({ question: "vpn", padding: "x".repeat(256 * 1024) }) });
    expect([tooLarge.status, tooLarge.body.code]).toEqual([413, "request_too_large"]);

    const tooMuchText = await world.ask(ALICE, "vpn", { articles: Array(3).fill({ ...VPN, passages: Array(4).fill({ text: "a".repeat(4_000) }) }) });
    expect([tooMuchText.status, tooMuchText.body.code]).toEqual([413, "request_too_large"]);

    const letter = "\u0915"; // three bytes in UTF-8
    const largest = await world.ask(ALICE, letter.repeat(2_000), {
      conversation_history: Array(5).fill({ question: letter.repeat(2_000), answer: letter.repeat(1_500) }),
      categories: Array.from({ length: 50 }, () => ({ name: letter.repeat(100), subcategories: Array(3).fill(letter.repeat(100)) })),
      articles: Array(2).fill({ ...VPN, passages: Array(5).fill({ text: letter.repeat(4_000) }) }),
    });
    expect(largest.status).toBe(200);
  });

  it("refuses broken JSON without repeating it", async () => {
    const answer = await (await new World().open()).call("ask", { user: ALICE, rawBody: '{"question":"my password is hunter2' });
    expect(answer.body.code).toBe("invalid_request");
    expect(answer.raw).not.toContain("hunter2");
  });
});
