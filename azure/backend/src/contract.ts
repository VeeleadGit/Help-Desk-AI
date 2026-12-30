import type { components } from "./generated/contract";

/** Types of the API contract. The source of truth is design/02-api-contract.yaml; run `npm run generate` after a change. */
type Schemas = components["schemas"];

export type Health = Schemas["Health"];
export type ConnectionTest = Schemas["ConnectionTest"];
export type TestPart = Schemas["TestPart"];
export type TestPartName = TestPart["part"];
export type TestPartCode = TestPart["code"];
export type AskRequest = Schemas["AskRequest"];
export type AskResponse = Schemas["AskResponse"];
export type Source = Schemas["Source"];
export type PrepareResponse = Schemas["PrepareResponse"];
export type ArticleText = Schemas["ArticleText"];
export type Settings = Schemas["Settings"];
export type SettingsUpdate = Schemas["SettingsUpdate"];
export type Problem = Schemas["Problem"];
export type AiState = Settings["state"];
export type Priority = NonNullable<AskResponse["suggested_priority"]>;

export interface CategoryOption {
  name: string;
  subcategories: string[];
}

export interface HistoryTurn {
  question: string;
  answer: string;
}
