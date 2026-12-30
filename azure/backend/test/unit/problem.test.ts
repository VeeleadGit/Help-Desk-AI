import { expect, it } from "vitest";
import { PROBLEM_CODES, ProblemError } from "../../src/http/problem";
import { contract, namesCode } from "../support/contract";

const RESPONSES: Record<number, string> = { 400: "BadRequest", 401: "Unauthorized", 403: "Forbidden", 413: "TooLarge", 429: "TooManyRequests", 503: "Unavailable", 504: "Timeout" };

it("sends only error codes that the contract names (TR-8)", () => {
  const missing = PROBLEM_CODES.filter((code) => {
    const response = contract.components.responses[RESPONSES[new ProblemError(code).status] ?? ""];
    return response === undefined || !namesCode(response, code);
  });
  expect(missing).toEqual([]);
});
