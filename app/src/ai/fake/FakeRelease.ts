import type { IHostContext, IHostResponse } from '../../shell/hostContext';
import type { IReleaseList, IReleaseSource } from '../admin/release';

const BASE = 'https://releases.example.com/helpdesk';

/** A signed release in memory, with a throw-away key. For tests and the demo only. */
export class FakeRelease {
  public readonly source: IReleaseSource;
  public readonly requests: string[] = [];
  private readonly _files: Record<string, Uint8Array> = {};

  private constructor(private readonly _key: CryptoKeyPair, publicKey: JsonWebKey) {
    this.source = { baseUrl: BASE, publicKey };
  }

  public static async create(change: (list: IReleaseList) => void = () => undefined): Promise<FakeRelease> {
    const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const release = new FakeRelease(key, await crypto.subtle.exportKey('jwk', key.publicKey));
    await release.publish(change);
    return release;
  }

  public async publish(change: (list: IReleaseList) => void = () => undefined): Promise<void> {
    const list: IReleaseList = {
      formatVersion: 1, sequence: 1, issuedAt: '2026-12-01T09:00:00Z', previous: null, advisories: [],
      current: { backendVersion: '2.0.0', contractVersion: '2.0', baseUrl: `${BASE}/files/2.0.0/`, files: {} }
    };
    for (const name of ['azuredeploy.json', 'azuredeploy.update.json', 'released-package.zip']) {
      const content = new TextEncoder().encode(JSON.stringify({ contentVersion: '1.0.0.0', metadata: { sample: name }, resources: [] }));
      this.setFile(`files/2.0.0/${name}`, content);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
      list.current.files[name] = { sha256: Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join(''), size: content.length };
    }
    change(list);
    const text = new TextEncoder().encode(JSON.stringify(list));
    const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this._key.privateKey, text));
    this.setFile('release.json', text);
    this.setFile('release.json.sig', new TextEncoder().encode(`${btoa(String.fromCharCode(...Array.from(signature)))}\n`));
  }

  public setFile(path: string, content: Uint8Array | string): void {
    this._files[`${BASE}/${path}`] = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  }

  public readonly fetch: IHostContext['fetch'] = (url): Promise<IHostResponse> => {
    this.requests.push(url);
    const content = this._files[url];
    return Promise.resolve({
      ok: !!content, status: content ? 200 : 404,
      text: () => Promise.resolve(content ? new TextDecoder().decode(content) : ''),
      arrayBuffer: () => Promise.resolve((content ?? new Uint8Array()).slice().buffer as ArrayBuffer)
    });
  };
}
