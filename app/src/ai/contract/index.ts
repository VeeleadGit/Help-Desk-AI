import type { components } from './api';

/** Names for the types that are generated from design/02-api-contract.yaml with `npm run generate:api`. */
type Schemas = components['schemas'];

export type Health = Schemas['Health'];
export type ConnectionTest = Schemas['ConnectionTest'];
export type TestPart = Schemas['TestPart'];
export type TestPartName = TestPart['part'];
export type AskRequest = Schemas['AskRequest'];
export type AskResponse = Schemas['AskResponse'];
export type PrepareRequest = Schemas['PrepareRequest'];
export type PrepareResponse = Schemas['PrepareResponse'];
export type ArticleText = Schemas['ArticleText'];
export type BackendSettings = Schemas['Settings'];
export type BackendSettingsUpdate = Schemas['SettingsUpdate'];
export type BackendState = BackendSettings['state'];
export type Problem = Schemas['Problem'];
