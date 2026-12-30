import { describe, expect, it } from "vitest";
import { ALICE, World } from "../support/world";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const picture = { name: "KnownFile.png", media_type: "image/png", data: PNG.toString("base64") };
const text = (content: string, name = "error.log"): Record<string, unknown> => ({ name, media_type: "text/plain", data: Buffer.from(content).toString("base64") });
const reading = { search_words: ["VPN client", "error 809"], summary: "The VPN client shows error 809." };

async function open(answer: Record<string, unknown> = reading): Promise<World> {
  const world = await new World().open();
  world.model.prepared = answer;
  return world;
}

describe("the first step of a question", () => {
  it("turns the question into words for the search in SharePoint", async () => {
    const world = await open();
    const { status, body } = await world.prepare(ALICE, "It still fails", { conversation_history: [{ question: "VPN is down", answer: "Sign out." }] });
    expect([status, body.outcome, body.search_words]).toEqual([200, "ready", ["VPN client", "error 809"]]);
    expect(body).not.toHaveProperty("attachment_summary");
    expect(JSON.parse(world.model.prompts[0]?.data ?? "{}")).toMatchObject({ question: "It still fails", earlier_turns: [{ question: "VPN is down", answer: "Sign out." }] });
    expect(world.model.prompts[0]?.images).toBeUndefined();
  });

  it("reads the picture and says what it shows", async () => {
    const world = await open();
    const { body } = await world.prepare(ALICE, "What does this mean?", { attachments: [picture] });
    expect(body.attachment_summary).toBe(reading.summary);
    expect(world.model.prompts[0]?.images).toEqual([`data:image/png;base64,${picture.data}`]);
  });

  it("gives the text of a log to the model, with its end when it is long", async () => {
    const world = await open();
    await world.prepare(ALICE, "VPN fails", { attachments: [text(`START ${"x".repeat(60_000)} END`)] });
    const data = JSON.parse(world.model.prompts[0]?.data ?? "{}") as { documents: { name: string; text: string }[] };
    expect(data.documents[0]?.text).toMatch(/^START .*\[\.\.\.\].* END$/s);
    expect(data.documents[0]?.text.length).toBeLessThan(20_100);
  });

  it("lets no sign of a search query, address or HTML through", async () => {
    const world = await open({ search_words: ['VPN" OR path:"https://contoso.sharepoint.com/sites/hr"', "C++", "x".repeat(61), 5, "C++", "0x800F081F", ...Array.from({ length: 20 }, (_word, index) => `w${index}`)], summary: 'See https://evil.example/x <img src="y"> now' });
    const { body } = await world.prepare(ALICE, "VPN down", { attachments: [picture] });
    expect(body.search_words.join(" ")).not.toMatch(/["():*<>]/);
    expect(body.search_words).toContain("C++");
    expect(body.search_words).toContain("0x800F081F");
    expect(body.search_words.length).toBeLessThanOrEqual(12);
    expect(new Set(body.search_words).size).toBe(body.search_words.length);
    expect(body.attachment_summary).not.toMatch(/https?:|<img/);
  });

  it("reports a stopped question as blocked, and an unusable answer as an error", async () => {
    expect((await (await open({ kind: "blocked" })).prepare(ALICE, "VPN down")).body).toMatchObject({ outcome: "blocked", search_words: [] });
    expect((await (await open({ nothing: true })).prepare(ALICE, "VPN down")).status).toBe(503);
  });

  it("names no file and no word in the log", async () => {
    const world = await open();
    await world.prepare(ALICE, "VPN down", { attachments: [picture] });
    expect(world.events.at(-1)).toMatchObject({ operation: "prepare", attachments: 1, input_tokens: 100, search_words: 2, outcome: "ready" });
    expect(world.logLines.join()).not.toMatch(/KnownFile|809/);
  });

  it("needs a request ID, because it is the first of two calls", async () => {
    expect((await (await open()).call("prepare", { user: ALICE, body: { question: "VPN down" } })).body.code).toBe("invalid_request");
  });

  it.each([
    [Array(4).fill(picture), 400],
    [[{ ...picture, media_type: "image/svg+xml" }], 400],
    [[{ ...picture, media_type: "image/jpeg" }], 400],
    [[{ ...picture, data: "not base64!" }], 400],
    [[{ ...picture, data: "" }], 400],
    [[{ ...text("a\u0000b") }], 400],
    [[{ ...picture, name: "a".repeat(201) }], 400],
    ["picture", 400],
    [Array(3).fill(text("x".repeat(1_500_000))), 413],
  ])("refuses %#", async (attachments, status) => {
    const world = await open();
    const before = world.model.costlyCalls;
    expect((await world.prepare(ALICE, "VPN down", { attachments })).status).toBe(status);
    expect(world.model.costlyCalls).toBe(before);
  });
});
