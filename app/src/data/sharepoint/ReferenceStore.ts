import {
  AGENT_AVAILABILITIES, AppError, type IAgent, type ICategory, type ICategoryAgent, type IPerson, type ISubCategory
} from '../../domain';
import type { IReferenceStore } from '../contracts';
import { defined, type IUserValue, short, toChoice, toKnownPerson, toPerson, userColumns } from './columns';
import { guard, orUndefined } from './errors';
import { type IRow, ListReader } from './ListReader';
import { LIST, type ListName } from './listNames';
import type { SharePointSite } from './SharePointSite';

interface ICategoryRow extends IRow {
  Title: string | null;
  CategoryName: string | null;
  CategoryDescription: string | null;
  IconName: string | null;
  SortOrder: number | null;
  IsActive: boolean | null;
  DefaultAgent: IUserValue | null;
  Stage: number | null;
  SubCategory: { Id: number }[] | null;
}

interface ISubCategoryRow extends IRow {
  SubCategoryName: string | null;
  ParentCategoryId: number | null;
  IsActive: boolean | null;
}

interface IAgentRow extends IRow {
  Agent: IUserValue | null;
  AvailabilityStatus: string | null;
  Specializations: string | null;
  MaxOpenTickets: number | null;
  IsActive: boolean | null;
}

const DEFAULT_MAX_TICKETS = 15;
/** Behind every stage that somebody entered. */
const LAST_STAGE = 9999;

/** Categories, sub-categories, and agents. */
export class SharePointReferenceStore implements IReferenceStore {
  private readonly _categories: ListReader<ICategoryRow>;
  private readonly _subCategories: ListReader<ISubCategoryRow>;
  private readonly _agents: ListReader<IAgentRow>;

  public constructor(private readonly _site: SharePointSite) {
    this._categories = new ListReader(_site, LIST.categories, [
      'Id', 'Title', 'CategoryName', 'CategoryDescription', 'IconName', 'SortOrder', 'IsActive', 'Stage', 'SubCategory/Id', ...userColumns('DefaultAgent')
    ], ['DefaultAgent', 'SubCategory']);
    this._subCategories = new ListReader(_site, LIST.subCategories, ['Id', 'SubCategoryName', 'ParentCategoryId', 'IsActive']);
    this._agents = new ListReader(_site, LIST.agents, [
      'Id', 'AvailabilityStatus', 'Specializations', 'MaxOpenTickets', 'IsActive', ...userColumns('Agent')
    ], ['Agent']);
  }

  // Categories -------------------------------------------------------------------------------------------------------

  public listCategories(): Promise<ICategory[]> {
    return guard(async () => groupCategoryRows(await this._categories.all())
      .map(toCategory)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)));
  }

  /**
   * One category is several rows: the main row, to which tickets point, and one more row for each further agent.
   * The main row is written last, so an interrupted save never leaves a category without its other agents by surprise.
   */
  public saveCategory(category: ICategory): Promise<ICategory> {
    return guard(async () => {
      const list = await this._site.getList(LIST.categories);
      const common = {
        Title: short(category.name), CategoryName: short(category.name), CategoryDescription: category.description,
        IconName: short(category.iconName), IsActive: category.isActive
      };
      const agentIds = await Promise.all(category.agents.map(entry => this._site.users.idOf(entry.agent)));
      let mainId = category.id;
      let existing: ICategoryRow[] = [];
      if (mainId === 0) {
        mainId = (await list.items.add({ ...common, SortOrder: category.sortOrder }) as IRow).Id;
      } else {
        const group = groupCategoryRows(await this._categories.all()).find(rows => rows[0].Id === mainId);
        if (!group) {
          throw new AppError('not_found', 'The category was not found.');
        }
        existing = group;
      }
      const further = existing.slice(1).map(row => row.Id);
      // The main row keeps its own agent; without one it takes the first agent that has no row yet.
      let onMain = category.agents.findIndex(entry => entry.rowId === mainId);
      if (onMain < 0) {
        onMain = category.agents.findIndex(entry => further.indexOf(entry.rowId) < 0);
      }
      const agentColumns = (index: number): Record<string, unknown> => (index < 0
        ? { DefaultAgentId: null, Stage: null, SubCategoryId: [] }
        : { DefaultAgentId: agentIds[index], Stage: category.agents[index].stage, SubCategoryId: category.agents[index].subCategoryIds });
      const used: number[] = [];
      for (let index = 0; index < category.agents.length; index++) {
        if (index === onMain) {
          continue;
        }
        const { rowId } = category.agents[index];
        // Behind the main row, which must stay the first one.
        const columns = { ...common, ...agentColumns(index), SortOrder: category.sortOrder + 0.5 };
        if (further.indexOf(rowId) >= 0) {
          used.push(rowId);
          await list.items.getById(rowId).update(columns);
        } else {
          await list.items.add(columns);
        }
      }
      await list.items.getById(mainId).update({ ...common, ...agentColumns(onMain), SortOrder: category.sortOrder });
      for (const rowId of further.filter(id => used.indexOf(id) < 0)) {
        await list.items.getById(rowId).recycle();
      }
      const saved = groupCategoryRows(await this._categories.all()).find(rows => rows[0].Id === mainId);
      if (!saved) {
        throw new AppError('unexpected', 'The category could not be read after saving.');
      }
      return toCategory(saved);
    });
  }

  public deleteCategory(id: number): Promise<void> {
    return guard(async () => {
      const list = await this._site.getList(LIST.categories);
      const group = groupCategoryRows(await this._categories.all()).find(rows => rows[0].Id === id);
      if (!group) {
        throw new AppError('not_found', 'The category was not found.');
      }
      // Backwards: the main row is the last to go.
      for (const row of [...group].reverse()) {
        await list.items.getById(row.Id).recycle();
      }
    });
  }

  // Sub-categories ---------------------------------------------------------------------------------------------------

  public listSubCategories(): Promise<ISubCategory[]> {
    return guard(async () => {
      const [rows, groups] = await Promise.all([this._subCategories.all(), this._categories.all().then(groupCategoryRows)]);
      return rows
        .map((row): ISubCategory => ({
          id: row.Id,
          name: row.SubCategoryName ?? '',
          // The column may name any row of the category.
          categoryId: groups.find(group => group.some(item => item.Id === row.ParentCategoryId))?.[0].Id ?? row.ParentCategoryId ?? 0,
          isActive: row.IsActive !== false
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  public saveSubCategory(item: ISubCategory): Promise<ISubCategory> {
    return guard(async () => ({
      ...item,
      id: await this._save(LIST.subCategories, item.id, {
        Title: short(item.name), SubCategoryName: short(item.name), ParentCategoryId: item.categoryId, IsActive: item.isActive
      })
    }));
  }

  public deleteSubCategory(id: number): Promise<void> {
    return guard(() => this._recycle(LIST.subCategories, id));
  }

  // Agents -----------------------------------------------------------------------------------------------------------

  public listAgents(): Promise<IAgent[]> {
    return guard(async () => (await this._agents.all())
      .filter(row => !!toPerson(row.Agent))
      .map((row): IAgent => ({
        id: row.Id,
        person: toKnownPerson(row.Agent),
        // Empty counts as available, as in the sample.
        availability: toChoice(row.AvailabilityStatus, AGENT_AVAILABILITIES, 'Available'),
        specializations: (row.Specializations ?? '').split(',').map(item => item.trim()).filter(Boolean),
        maxOpenTickets: row.MaxOpenTickets ?? DEFAULT_MAX_TICKETS,
        isActive: row.IsActive !== false
      }))
      .sort((a, b) => a.person.name.localeCompare(b.person.name)));
  }

  public saveAgent(agent: IAgent): Promise<IAgent> {
    return guard(async () => {
      const person: IPerson = { ...agent.person, id: await this._site.users.idOf(agent.person) };
      const id = await this._save(LIST.agents, agent.id, {
        Title: short(person.name), AgentId: person.id, AvailabilityStatus: agent.availability,
        // A comma separates the entries.
        Specializations: short(agent.specializations.map(item => item.replace(/,/g, ' ').trim()).filter(Boolean).join(', ')),
        MaxOpenTickets: agent.maxOpenTickets, IsActive: agent.isActive
      });
      return { ...agent, id, person };
    });
  }

  public deleteAgent(id: number): Promise<void> {
    return guard(() => this._recycle(LIST.agents, id));
  }

  private async _save(name: ListName, id: number, columns: Record<string, unknown>): Promise<number> {
    const { items } = await this._site.getList(name);
    if (id === 0) {
      return (await items.add(defined(columns)) as IRow).Id;
    }
    await items.getById(id).update(defined(columns));
    return id;
  }

  private async _recycle(name: ListName, id: number): Promise<void> {
    const { items } = await this._site.getList(name);
    if (!(await orUndefined(items.getById(id).select('Id')()))) {
      throw new AppError('not_found', 'The entry was not found.');
    }
    await items.getById(id).recycle();
  }
}

/** Rows with the same name are one category. The first row of each group is the main row. */
function groupCategoryRows(rows: ICategoryRow[]): ICategoryRow[][] {
  const groups = new Map<string, ICategoryRow[]>();
  [...rows]
    .sort((a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0) || a.Id - b.Id)
    .forEach(row => {
      const key = nameOf(row).toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
  return Array.from(groups.values());
}

function nameOf(row: ICategoryRow): string {
  return (row.CategoryName ?? row.Title ?? '').trim();
}

function toCategory(rows: ICategoryRow[]): ICategory {
  const [main] = rows;
  const agents = rows
    .filter(row => !!toPerson(row.DefaultAgent))
    .map((row): ICategoryAgent => ({
      rowId: row.Id, agent: toKnownPerson(row.DefaultAgent), stage: row.Stage ?? LAST_STAGE, subCategoryIds: (row.SubCategory ?? []).map(item => item.Id)
    }))
    .sort((a, b) => a.stage - b.stage || a.rowId - b.rowId)
    .map((entry, index) => (entry.stage === LAST_STAGE ? { ...entry, stage: index + 1 } : entry));
  return {
    id: main.Id, name: nameOf(main), description: main.CategoryDescription ?? '', iconName: main.IconName ?? '',
    sortOrder: main.SortOrder ?? 0, isActive: main.IsActive !== false, agents
  };
}
