import { describe, expect, it } from "vitest";
import { checkAnswer, cleanAnswer, cleanPlain } from "../../src/core/prompt/answer";

const categories = [{ name: "Network", subcategories: ["VPN"] }, { name: "Hardware", subcategories: ["Laptop"] }];
const output = (fields: Record<string, unknown>): string =>
  JSON.stringify({ coverage: "full", answer: "Text [1]", follow_up_questions: [], subject: "", description: "", category: "", subcategory: "", priority: "Low", ...fields });
const check = (fields: Record<string, unknown>, refs = [1, 2, 3]): ReturnType<typeof checkAnswer> => checkAnswer(output(fields), new Set(refs), categories);

describe("sources", () => {
  it("numbers sources in the order of use and accepts lists of numbers", () => {
    expect(check({ answer: "A [3]. B [1, 3]. C [3][1]." })).toMatchObject({ answer: "A [1]. B [2][1]. C [1][2].", citedRefs: [3, 1] });
  });
  it("removes numbers that do not exist", () => {
    expect(check({ answer: "A [1]. B [9]." })).toMatchObject({ answer: "A [1]. B.", citedRefs: [1] });
  });
  it("is no answer without a valid source", () => {
    for (const answer of ["Restart it.", "Restart it [7].", "[1]", " ** [1]"]) expect(check({ answer, follow_up_questions: ["x"] })).toMatchObject({ coverage: "none", answer: "", citedRefs: [], followUpQuestions: [] });
  });
  it("shows at most five sources", () => {
    expect(check({ answer: "a [1] b [2] c [3] d [4] e [5] f [6]" }, [1, 2, 3, 4, 5, 6])).toMatchObject({ citedRefs: [1, 2, 3, 4, 5], answer: "a [1] b [2] c [3] d [4] e [5] f" });
  });
});

describe("output the model may not send (ST-7)", () => {
  it.each([
    ["Open [the portal](https://evil.example/x?q=1) [1]", "Open the portal [1]"],
    ["![pixel](https://evil.example/?q=secret) Done [1]", "pixel Done [1]"],
    ["See https://evil.example/a, then restart [1]", "See (see the source article) then restart [1]"],
    ["See www.evil.example now [1]", "See (see the source article) now [1]"],
    ["Run `curl https://evil.example/x` [1]", "Run `curl (see the source article)` [1]"],
    ["Mail mailto:a@evil.example [1]", "Mail  [1]"],
    ["[click](javascript:alert(1)) [1]", "click [1]"],
    ["[a]: https://evil.example\nText [a][a] [1]", "Text a [1]"],
    ["<b>Bold</b><img src=x onerror=alert(1)> [1]", "Bold [1]"],
    ["<scr<b>ipt>alert(1)</script> Text [1]", ""], // An unclear rest is dropped, not shown.
    ["Text [1] <script>alert(1)</script> more", "Text [1] more"],
    ["<svg/onload=alert(1)>Text [1]", "Text [1]"],
    ["<!-- hidden --> Text [1]", "Text [1]"],
    ["Enter <user name> and restart [1]", "Enter {user name} and restart [1]"],
    ["## Steps\n1. Restart [1]", "**Steps**\n1. Restart [1]"],
    ["Te\u200Bxt \u202Eabc\u202C [1]", "Text abc [1]"],
  ])("%j", (input, expected) => {
    expect(cleanAnswer(input).replace(/ +/g, " ")).toBe(expected.replace(/ +/g, " "));
  });

  it("leaves nothing that a browser or a Markdown viewer could load, for many nested forms", () => {
    const attacks = [
      "<<a>a href=//evil.example>x</a>", "<iframe src=//evil.example>", "<a\nhref='//evil.example'>x</a>", "![x][y]\n\n[y]: http://evil.example", "<style>@import 'http://evil.example'</style>",
      "[x](<https://evil.example>)", "[x]( https://evil.example \"t\")", "<https://evil.example>", "HTTPS://EVIL.EXAMPLE/", "ht\u200Btps://evil.example", "[![a](https://evil.example/i)](https://evil.example)", "[x](https://evil.example/a(b)c)",
      "<img src=\"https://evil.example/a>b\">", "file://evil.example/share", "<object data=//evil.example>",
    ];
    for (const attack of attacks) {
      const cleaned = cleanAnswer(`${attack} [1]`);
      expect(cleaned, attack).not.toMatch(/<[a-z/!]|\]\(|https?:|file:|javascript:/i);
      expect(cleaned, attack).not.toMatch(/evil\.example/i);
    }
  });

  it("limits every length", () => {
    const long = "word ".repeat(5_000);
    const checked = check({ answer: `Start [1] ${long}`, subject: long, description: long, follow_up_questions: Array(9).fill(long) });
    expect(checked?.answer.length).toBeLessThanOrEqual(6_000);
    expect(checked?.subject.length).toBeLessThanOrEqual(200);
    expect(checked?.description.length).toBeLessThanOrEqual(4_000);
    expect(checked?.followUpQuestions).toHaveLength(3);
    expect(Math.max(...(checked?.followUpQuestions ?? []).map((question) => question.length))).toBeLessThanOrEqual(200);
  });

  it("keeps the limit when a list of numbers gets longer, and never leaves half a mark (TR-5)", () => {
    for (let start = 5_900; start <= 6_000; start += 1) {
      const answer = `${"a".repeat(start)} [1,2,3] ${"[1,2,3]".repeat(500)}`;
      const checked = check({ answer: `First [1]. ${answer}` });
      expect(checked?.answer.length).toBeLessThanOrEqual(6_000);
      expect(checked?.answer.length).toBeGreaterThan(5_900);
      expect(checked?.answer).not.toMatch(/\[\d*$/);
      // Every source shown below the answer is named in it, and the other way round.
      const marks = new Set([...(checked?.answer ?? "").matchAll(/\[(\d+)\]/g)].map((mark) => Number(mark[1])));
      expect([...marks]).toEqual(checked?.citedRefs.map((_ref, position) => position + 1));
    }
  });

  it("does not hang on hostile text", () => {
    const started = performance.now();
    for (const text of ["[".repeat(20_000), "<".repeat(20_000), "![".repeat(10_000), "[a](".repeat(5_000), "<!--".repeat(5_000), "**".repeat(10_000), "[1,".repeat(7_000)]) cleanAnswer(text);
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});

describe("ticket draft", () => {
  it("accepts only category names that were sent, with the spelling that was sent", () => {
    expect(check({ category: "network ", subcategory: "vpn" })).toMatchObject({ category: "Network", subcategory: "VPN" });
    expect(check({ category: "Finance", subcategory: "VPN" })).toMatchObject({ category: "", subcategory: "" });
    expect(check({ category: "Hardware", subcategory: "VPN" })).toMatchObject({ category: "Hardware", subcategory: "" });
  });
  it("accepts only the four priorities", () => {
    expect(check({ priority: "Urgent" })?.priority).toBeUndefined();
  });
  it("is plain text", () => {
    expect(cleanPlain("**VPN** `down` [1] <b>now</b>")).toBe("VPN down now");
  });
});

it.each(["", "null", "[]", "{", '"text"', "{}", '{"coverage":"maybe"}'])("refuses unusable output %j", (raw) => {
  expect(checkAnswer(raw, new Set([1]), [])).toBeUndefined();
});
