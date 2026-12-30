import type { TableClient } from "@azure/data-tables";

/** In-memory table with the behaviour the stores rely on: ETags, 404, 409, 412 and key-range queries. */
export class FakeTable {
  readonly rows = new Map<string, { entity: Record<string, unknown>; etag: string }>();
  broken: number | undefined;
  private version = 0;

  asClient(): TableClient {
    return this as unknown as TableClient;
  }

  async getEntity(partitionKey: string, rowKey: string): Promise<Record<string, unknown>> {
    await this.pause();
    const row = this.rows.get(`${partitionKey}|${rowKey}`);
    if (row === undefined) throw status(404);
    return { ...row.entity, etag: row.etag, timestamp: "2026-12-25T00:00:00Z" };
  }

  async createEntity(entity: Record<string, unknown>): Promise<void> {
    await this.pause();
    if (this.rows.has(keyOf(entity))) throw status(409);
    this.write(entity);
  }

  async updateEntity(entity: Record<string, unknown>, _mode: string, options: { etag: string }): Promise<void> {
    await this.pause();
    const row = this.rows.get(keyOf(entity));
    if (row === undefined) throw status(404);
    if (row.etag !== options.etag) throw status(412);
    this.write(entity);
  }

  async upsertEntity(entity: Record<string, unknown>): Promise<void> {
    await this.pause();
    this.write(entity);
  }

  async deleteEntity(partitionKey: string, rowKey: string): Promise<void> {
    await this.pause();
    if (!this.rows.delete(`${partitionKey}|${rowKey}`)) throw status(404);
  }

  async *listEntities(options: { queryOptions: { filter: string } }): AsyncGenerator<Record<string, unknown>> {
    await this.pause();
    const match = /^PartitionKey ge '(.*)' and PartitionKey lt '(.*)'$/.exec(options.queryOptions.filter);
    if (!match) throw new Error(`Unexpected filter ${options.queryOptions.filter}`);
    const [, from = "", to = ""] = match;
    for (const { entity } of [...this.rows.values()]) {
      const key = String(entity["partitionKey"]);
      if (key >= from && key < to) yield { ...entity };
    }
  }

  private write(entity: Record<string, unknown>): void {
    this.version += 1;
    this.rows.set(keyOf(entity), { entity: { ...entity }, etag: `W/"${this.version}"` });
  }

  private async pause(): Promise<void> {
    // Lets concurrent calls interleave, as they do against a real service.
    await new Promise((resolve) => setImmediate(resolve));
    if (this.broken !== undefined) throw status(this.broken);
  }
}

function keyOf(entity: Record<string, unknown>): string {
  return `${String(entity["partitionKey"])}|${String(entity["rowKey"])}`;
}

function status(statusCode: number): Error {
  return Object.assign(new Error(`table ${statusCode}`), { statusCode });
}
