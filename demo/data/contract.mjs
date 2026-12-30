/** Checks AI samples against design/02-api-contract.yaml. The contract is read each time, so a change is noticed at once. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { DATA_FOLDER } from './load.mjs';

export const CONTRACT_PATH = join(DATA_FOLDER, '..', '..', 'design', '02-api-contract.yaml');

/** OpenAPI 3.0 to JSON Schema: `nullable`, local references, and no unknown fields, so typing errors are found. */
function toJsonSchema(node) {
  if (Array.isArray(node)) return node.map(toJsonSchema);
  if (!node || typeof node !== 'object') return node;
  const { nullable, example, ...rest } = node;
  const result = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, key === '$ref' ? value.replace('#/components/schemas/', '#/$defs/') : toJsonSchema(value)]));
  if (nullable && result.type) result.type = [result.type, 'null'];
  if (result.type === 'object' && result.properties && result.additionalProperties === undefined) result.additionalProperties = false;
  return result;
}

export function readContract() {
  const contract = parse(readFileSync(CONTRACT_PATH, 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const $defs = Object.fromEntries(Object.entries(contract.components.schemas).map(([name, schema]) => [name, toJsonSchema(schema)]));
  const compile = (schema) => ajv.compile({ ...toJsonSchema(schema), $defs });

  const operation = (fixture) => contract.paths[fixture.path]?.[fixture.method.toLowerCase()];
  const responseOf = (fixture) => {
    const response = operation(fixture)?.responses[String(fixture.response.status)];
    return response?.$ref ? contract.components.responses[response.$ref.split('/').at(-1)] : response;
  };

  /** Problems of one fixture, as text. */
  function check(fixture) {
    const problems = [];
    const validate = (what, schema, value) => {
      const run = compile(schema);
      if (!run(value)) problems.push(...run.errors.map((error) => `${what}${error.instancePath || ''} ${error.message}`));
    };
    if (!operation(fixture)) return [`${fixture.method} ${fixture.path} is not in the contract`];
    const response = responseOf(fixture);
    if (!response) return [`status ${fixture.response.status} is not listed for ${fixture.path}`];

    const body = operation(fixture).requestBody;
    if (body && fixture.request === null) problems.push('request body is missing');
    const rejectsRequest = fixture.response.status === 400;
    if (body && fixture.request && !rejectsRequest) validate('request', body.content['application/json'].schema, fixture.request);

    if (fixture.response.body === null) {
      if (![401, 403].includes(fixture.response.status)) problems.push('only 401 and 403 may have an empty body');
      return problems;
    }
    validate('response', Object.values(response.content)[0].schema, fixture.response.body);
    if (fixture.response.status >= 400) {
      const { code, status } = fixture.response.body;
      if (status !== fixture.response.status) problems.push('status in the body differs from the HTTP status');
      if (!codesIn(response.description).includes(code)) problems.push(`code ${code} is not listed for status ${status}`);
    }
    return problems;
  }

  const codesIn = (description) => description.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
  /** Every error code named in the shared responses. */
  const errorCodes = [...new Set(Object.values(contract.components.responses).flatMap((response) => codesIn(response.description.replace(/retry_after_seconds/g, ''))))];
  return { check, errorCodes, contract };
}
