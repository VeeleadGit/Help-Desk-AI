import type { IPerson } from './common';

/** One logical category. In the list it can have several rows, one per agent and stage. */
export interface ICategory {
  id: number;
  name: string;
  /** Shown as "keywords". */
  description: string;
  iconName: string;
  sortOrder: number;
  isActive: boolean;
  /** Agents in the order of the rotation. */
  agents: ICategoryAgent[];
}

export interface ICategoryAgent {
  /** ID of the HD_Categories row that holds this agent; 0 for a new one. */
  rowId: number;
  agent: IPerson;
  /** Place in the rotation, from 1. */
  stage: number;
  /** The agent handles only these sub-categories. Empty = the whole category. */
  subCategoryIds: number[];
}

export interface ISubCategory {
  id: number;
  name: string;
  categoryId: number;
  isActive: boolean;
}

export type AgentAvailability = 'Available' | 'Busy' | 'Unavailable';
export const AGENT_AVAILABILITIES: readonly AgentAvailability[] = ['Available', 'Busy', 'Unavailable'];

export interface IAgent {
  id: number;
  person: IPerson;
  availability: AgentAvailability;
  specializations: string[];
  maxOpenTickets: number;
  isActive: boolean;
}
