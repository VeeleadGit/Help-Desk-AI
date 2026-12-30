import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ajv, type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const file = fileURLToPath(new URL("../../../../design/02-api-contract.yaml", import.meta.url));

interface Document {
  paths: Record<string, Record<string, { responses: Record<string, ResponseObject>; requestBody?: { content: Record<string, MediaType> } }>>;
  components: { schemas: Record<string, unknown>; responses: Record<string, ResponseObject> };
}
interface MediaType {
  schema: unknown;
  example?: unknown;
  examples?: Record<string, { value: unknown }>;
}
interface ResponseObject {
  $ref?: string;
  description?: string;
  content?: Record<string, MediaType>;
}

export const contract = parse(readFileSync(file, "utf8")) as Document;

export function namesCode(response: ResponseObject, code: string): boolean {
  return new RegExp(`\\b${code}\\b`).test(response.description ?? "");
}

const ajv = new Ajv({ strict: false, allErrors: true });
(addFormats as unknown as (target: Ajv) => void)(ajv);
ajv.addSchema({ $id: "contract", components: toJsonSchema(contract.components) as object });
const compiled = new Map<string, ValidateFunction>();

/** OpenAPI 3.0 writes "nullable: true"; JSON Schema writes a list of types. */
function toJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toJsonSchema);
  if (typeof value !== "object" || value === null) return value;
  const copy: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) copy[key] = key === "$ref" ? `contract${String(entry)}` : toJsonSchema(entry);
  if (copy["nullable"] === true && typeof copy["type"] === "string") copy["type"] = [copy["type"], "null"];
  return copy;
}

export function responseOf(route: string, method: string, status: number): ResponseObject {
  const response = contract.paths[route]?.[method.toLowerCase()]?.responses[String(status)];
  if (response === undefined) throw new Error(`The contract has no answer ${status} for ${method} ${route}.`);
  return response.$ref === undefined ? response : (contract.components.responses[response.$ref.split("/").at(-1) as string] as ResponseObject);
}

export function checkSchema(name: string, schema: unknown, body: unknown): void {
  let validate = compiled.get(name);
  if (validate === undefined) {
    validate = ajv.compile(toJsonSchema(schema) as object);
    compiled.set(name, validate);
  }
  if (!validate(body)) throw new Error(`${name} does not match the contract: ${ajv.errorsText(validate.errors)}`);
}

/** Checks one real answer of a handler: known status, right content type, schema, and a documented error code. */
export function checkAnswer(route: string, method: string, status: number, contentType: string, body: unknown): void {
  const response = responseOf(route, method, status);
  const type = contentType.split(";")[0] as string;
  const media = response.content?.[type];
  if (media === undefined) throw new Error(`The contract has no ${type} for ${method} ${route} ${status}.`);
  checkSchema(`${method} ${route} ${status}`, media.schema, body);
  if (status >= 400) {
    const { code } = body as { code: string };
    if (!namesCode(response, code)) throw new Error(`Error code ${code} is not in the contract for ${status}.`);
  }
}
