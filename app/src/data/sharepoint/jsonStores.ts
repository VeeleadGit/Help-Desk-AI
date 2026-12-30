import {
  type AiConnectionKey, APP_SETTING_DESCRIPTIONS, APP_SETTING_KEYS, AppError, type AppSettingValues, type ISettingsMap, type IUserStateMap, type SettingKey, type UserStateKey
} from '../../domain';
import type { IAiConnectionStore, IAiTarget, IAppSettingsStore, ISettingsStore, IUserStateStore } from '../contracts';
import { guard } from './errors';
import { type IRow, ListReader } from './ListReader';
import { LIST, type ListName } from './listNames';
import type { SharePointSite } from './SharePointSite';

type IJsonRow = IRow & { Title: string } & Record<string, unknown>;

/** Lists that hold one JSON text per key. If a key exists twice, the oldest row counts, for everybody. */
class JsonList {
  private readonly _reader: ListReader<IJsonRow>;
  /** Reads that start together, as at the start of the app, share one request. */
  private _running: Promise<IJsonRow[]> | undefined;

  public constructor(private readonly _site: SharePointSite, private readonly _list: ListName, private readonly _column: string) {
    this._reader = new ListReader(_site, _list, ['Id', 'Title', _column]);
  }

  public async read(key: string, filter?: string): Promise<unknown> {
    const json = (await this._find(key, filter))?.[this._column];
    if (typeof json !== 'string' || !json.trim()) {
      return undefined;
    }
    try {
      return JSON.parse(json);
    } catch {
      throw new AppError('validation', `The text of "${key}" is not valid JSON.`);
    }
  }

  /** `extra` is stored when the row is created. */
  public async write(key: string, value: unknown, filter?: string, extra: Record<string, unknown> = {}): Promise<void> {
    const { items } = await this._site.getList(this._list);
    const row = await this._find(key, filter);
    const columns = { Title: key, [this._column]: JSON.stringify(value) };
    await (row ? items.getById(row.Id).update(columns) : items.add({ ...extra, ...columns }));
  }

  public async remove(key: string): Promise<void> {
    const { items } = await this._site.getList(this._list);
    const rows = (await this._load()).filter(row => row.Title === key);
    for (const row of rows) {
      await items.getById(row.Id).delete();
    }
  }

  private async _find(key: string, filter?: string): Promise<IJsonRow | undefined> {
    // Newest first, so the oldest row of a key is the last one.
    return (await this._load(filter)).filter(row => row.Title === key).pop();
  }

  private _load(filter?: string): Promise<IJsonRow[]> {
    if (!this._running) {
      const running = this._reader.all({ filter });
      const done = (): void => { this._running = undefined; };
      this._running = running;
      running.then(done, done);
    }
    return this._running;
  }
}

export class SharePointSettingsStore implements ISettingsStore {
  private readonly _list: JsonList;

  public constructor(site: SharePointSite) {
    this._list = new JsonList(site, LIST.config, 'ConfigValue');
  }

  public read<K extends SettingKey>(key: K): Promise<Partial<ISettingsMap[K]> | undefined> {
    return guard(() => this._list.read(key) as Promise<Partial<ISettingsMap[K]> | undefined>);
  }

  public write<K extends SettingKey>(key: K, value: ISettingsMap[K]): Promise<void> {
    return guard(() => this._list.write(key, value));
  }
}

export class SharePointAiConnectionStore implements IAiConnectionStore {
  private readonly _list: JsonList;

  public constructor(private readonly _site: SharePointSite) {
    this._list = new JsonList(_site, LIST.aiConnection, 'ConfigValue');
  }

  public getTarget(): Promise<IAiTarget> {
    return guard(async () => {
      const [site, web, library] = await Promise.all([
        this._site.sp.site.select('Id')() as unknown as Promise<{ Id: string }>,
        this._site.web.select('Id')() as unknown as Promise<{ Id: string }>,
        this._site.getListInfo(LIST.knowledge)
      ]);
      return {
        siteId: `${new URL(this._site.url).hostname},${toGuid(site.Id)},${toGuid(web.Id)}`.toLowerCase(),
        libraryId: toGuid(library.id)
      };
    });
  }

  public read<T>(key: AiConnectionKey): Promise<T | undefined> {
    return guard(() => this._list.read(key) as Promise<T | undefined>);
  }

  public write<T>(key: AiConnectionKey, value: T): Promise<void> {
    return guard(() => this._list.write(key, value));
  }

  public remove(key: AiConnectionKey): Promise<void> {
    return guard(() => this._list.remove(key));
  }
}

function toGuid(value: string): string {
  return value.replace(/[{}]/g, '').toLowerCase();
}

/** One row per value: Title is the name. The oldest row of a name counts, as in the other settings lists. */
export class SharePointAppSettingsStore implements IAppSettingsStore {
  private readonly _reader: ListReader<IJsonRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._reader = new ListReader(_site, LIST.appSettings, ['Id', 'Title', 'SettingValue']);
  }

  public read(): Promise<AppSettingValues> {
    return guard(async () => {
      if (!(await this._site.getLists())[LIST.appSettings]) {
        return {};
      }
      const values: AppSettingValues = {};
      // Newest first, so the oldest row is written last.
      (await this._reader.all({})).forEach(row => {
        const key = APP_SETTING_KEYS.find(name => name === row.Title);
        const value = row.SettingValue;
        if (key) {
          values[key] = typeof value === 'string' ? value.trim() : '';
        }
      });
      return values;
    });
  }

  public write(values: AppSettingValues): Promise<void> {
    return guard(async () => {
      const { items } = await this._site.getList(LIST.appSettings);
      const rows = await this._reader.all({});
      for (const key of Object.keys(values) as (keyof AppSettingValues)[]) {
        const row = rows.filter(item => item.Title === key).pop();
        const columns = { Title: key, SettingValue: values[key] ?? '' };
        await (row ? items.getById(row.Id).update(columns) : items.add({ ...columns, SettingDescription: APP_SETTING_DESCRIPTIONS[key] }));
      }
    });
  }

  /** Setup: creates the rows that are missing, so that the list shows every name. `known` fills them; existing values stay. */
  public async seed(known: AppSettingValues = {}): Promise<void> {
    const present = new Set((await this._reader.all({})).map(row => row.Title));
    const { items } = await this._site.getList(LIST.appSettings);
    for (const key of APP_SETTING_KEYS.filter(name => !present.has(name))) {
      await items.add({ Title: key, SettingValue: known[key] ?? '', SettingDescription: APP_SETTING_DESCRIPTIONS[key] });
    }
  }
}

/** Site owners can see everybody's rows, so the filter names the person although SharePoint shows others only their own. */
export class SharePointUserStateStore implements IUserStateStore {
  private readonly _list: JsonList;

  public constructor(private readonly _site: SharePointSite) {
    this._list = new JsonList(_site, LIST.userState, 'StateValue');
  }

  public read<K extends UserStateKey>(key: K): Promise<IUserStateMap[K] | undefined> {
    return guard(async () => this._list.read(key, await this._own()) as Promise<IUserStateMap[K] | undefined>);
  }

  public write<K extends UserStateKey>(key: K, value: IUserStateMap[K]): Promise<void> {
    return guard(async () => this._list.write(key, value, await this._own(), { UserRef: await this._site.getCurrentUserId() }));
  }

  /** `UserRef` finds the rows by an index; `AuthorId`, set by SharePoint, makes sure that nobody else wrote them. */
  private async _own(): Promise<string> {
    const me = await this._site.getCurrentUserId();
    return `UserRef eq ${me} and AuthorId eq ${me}`;
  }
}
