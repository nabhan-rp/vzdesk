import type { DeskDocType } from '../../src/types/desk';

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch?<T = unknown>(statements: D1PreparedStatement[]): Promise<Array<{ success: boolean; results?: T[] }>>;
}

export type ServiceDbKey = 'master' | 'cite' | 'pub' | 'anf' | 'data';

export type AppD1BindingName =
  | 'DB_DOCS'
  | 'DB_SHEETS'
  | 'DB_PRESENTATIONS'
  | 'DB_FORMS'
  | 'DB_DIARY'
  | 'DB_PRESS'
  | 'DB_FLOWCHARTS'
  | 'DB_DRAW'
  | 'DB_CRAFT'
  | 'DB_DESIGN'
  | 'DB_MOTION'
  | 'DB_MATH'
  | 'DB_EKONOMETRICS'
  | 'DB_METRICS'
  | 'DB_CHAT'
  | 'DB_GROUPS'
  | 'DB_CONTACTS';

export type ServiceD1BindingName = 'DESK_DB' | 'DB_CITE' | 'DB_PUB' | 'DB_ANF' | 'DB_DATA';

export type AnyDeskD1BindingName = AppD1BindingName | ServiceD1BindingName;

/**
 * Modular 22-Database D1 Binding Surface for VZ Desk (Cloudflare Workers Paid · 220 GB nominal capacity):
 * - 1 Master DB (`DESK_DB` -> `vz_desk_db`): global config, shard registry, safety/moderation, legacy read-fallback
 * - 17 Per-App Document DBs (`DB_DOCS` .. `DB_CONTACTS` -> `vz_<app>_db`)
 * - 4 Dedicated Service DBs (`DB_CITE`, `DB_PUB`, `DB_ANF`, `DB_DATA`)
 */
export interface DeskMultiD1Bindings {
  // Master DB (preserved intact — never dropped or wiped)
  DESK_DB?: D1Database;

  // 17 Per-App Dedicated D1 Databases
  DB_DOCS?: D1Database;
  DB_SHEETS?: D1Database;
  DB_PRESENTATIONS?: D1Database;
  DB_FORMS?: D1Database;
  DB_DIARY?: D1Database;
  DB_PRESS?: D1Database;
  DB_FLOWCHARTS?: D1Database;
  DB_DRAW?: D1Database;
  DB_CRAFT?: D1Database;
  DB_DESIGN?: D1Database;
  DB_MOTION?: D1Database;
  DB_MATH?: D1Database;
  DB_EKONOMETRICS?: D1Database;
  DB_METRICS?: D1Database;
  DB_CHAT?: D1Database;
  DB_GROUPS?: D1Database;
  DB_CONTACTS?: D1Database;

  // 4 Dedicated Modular Service Databases
  DB_CITE?: D1Database; // cite.vz.gay (References, Mendeley/DOI, Citation Libraries)
  DB_PUB?: D1Database;  // view.vz.gay & pub.vz.gay (UGC Publications Index & Public Comments)
  DB_ANF?: D1Database;  // anf.vz.gay (Internal .anf Cloud Backups + CoW Revision Deltas + Audit Logs)
  DB_DATA?: D1Database; // data.vz.gay (R2 /assets & /fonts metadata + Shared Buckets)
}

export interface D1ShardDescriptor {
  key: DeskDocType | ServiceDbKey;
  bindingName: AnyDeskD1BindingName;
  databaseName: string;
  subdomain: string;
  role: 'master' | 'app' | 'service';
  maxCapacityGb: number;
}

export const APP_D1_BINDING_MAP: Record<DeskDocType, AppD1BindingName> = {
  docs: 'DB_DOCS',
  sheets: 'DB_SHEETS',
  presentations: 'DB_PRESENTATIONS',
  forms: 'DB_FORMS',
  diary: 'DB_DIARY',
  press: 'DB_PRESS',
  flowcharts: 'DB_FLOWCHARTS',
  draw: 'DB_DRAW',
  craft: 'DB_CRAFT',
  design: 'DB_DESIGN',
  motion: 'DB_MOTION',
  math: 'DB_MATH',
  ekonometrics: 'DB_EKONOMETRICS',
  metrics: 'DB_METRICS',
  chat: 'DB_CHAT',
  groups: 'DB_GROUPS',
  contacts: 'DB_CONTACTS',
};

export const SERVICE_D1_BINDING_MAP: Record<ServiceDbKey, ServiceD1BindingName> = {
  master: 'DESK_DB',
  cite: 'DB_CITE',
  pub: 'DB_PUB',
  anf: 'DB_ANF',
  data: 'DB_DATA',
};

export const ALL_22_D1_SHARDS: D1ShardDescriptor[] = [
  {
    key: 'master',
    bindingName: 'DESK_DB',
    databaseName: 'vz_desk_db',
    subdomain: 'desk.vz.gay',
    role: 'master',
    maxCapacityGb: 10,
  },
  {
    key: 'docs',
    bindingName: 'DB_DOCS',
    databaseName: 'vz_docs_db',
    subdomain: 'docs.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'sheets',
    bindingName: 'DB_SHEETS',
    databaseName: 'vz_sheets_db',
    subdomain: 'sheets.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'presentations',
    bindingName: 'DB_PRESENTATIONS',
    databaseName: 'vz_presentations_db',
    subdomain: 'presentations.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'forms',
    bindingName: 'DB_FORMS',
    databaseName: 'vz_forms_db',
    subdomain: 'forms.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'diary',
    bindingName: 'DB_DIARY',
    databaseName: 'vz_diary_db',
    subdomain: 'diary.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'press',
    bindingName: 'DB_PRESS',
    databaseName: 'vz_press_db',
    subdomain: 'press.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'flowcharts',
    bindingName: 'DB_FLOWCHARTS',
    databaseName: 'vz_flowcharts_db',
    subdomain: 'flowcharts.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'draw',
    bindingName: 'DB_DRAW',
    databaseName: 'vz_draw_db',
    subdomain: 'draw.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'craft',
    bindingName: 'DB_CRAFT',
    databaseName: 'vz_craft_db',
    subdomain: 'craft.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'design',
    bindingName: 'DB_DESIGN',
    databaseName: 'vz_design_db',
    subdomain: 'design.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'motion',
    bindingName: 'DB_MOTION',
    databaseName: 'vz_motion_db',
    subdomain: 'motion.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'math',
    bindingName: 'DB_MATH',
    databaseName: 'vz_math_db',
    subdomain: 'math.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'ekonometrics',
    bindingName: 'DB_EKONOMETRICS',
    databaseName: 'vz_ekonometrics_db',
    subdomain: 'ekonometrics.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'metrics',
    bindingName: 'DB_METRICS',
    databaseName: 'vz_metrics_db',
    subdomain: 'metrics.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'chat',
    bindingName: 'DB_CHAT',
    databaseName: 'vz_chat_db',
    subdomain: 'chat.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'groups',
    bindingName: 'DB_GROUPS',
    databaseName: 'vz_groups_db',
    subdomain: 'groups.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'contacts',
    bindingName: 'DB_CONTACTS',
    databaseName: 'vz_contacts_db',
    subdomain: 'contacts.vz.gay',
    role: 'app',
    maxCapacityGb: 10,
  },
  {
    key: 'cite',
    bindingName: 'DB_CITE',
    databaseName: 'vz_cite_db',
    subdomain: 'cite.vz.gay',
    role: 'service',
    maxCapacityGb: 10,
  },
  {
    key: 'pub',
    bindingName: 'DB_PUB',
    databaseName: 'vz_pub_db',
    subdomain: 'view.vz.gay',
    role: 'service',
    maxCapacityGb: 10,
  },
  {
    key: 'anf',
    bindingName: 'DB_ANF',
    databaseName: 'vz_anf_db',
    subdomain: 'anf.vz.gay',
    role: 'service',
    maxCapacityGb: 10,
  },
  {
    key: 'data',
    bindingName: 'DB_DATA',
    databaseName: 'vz_data_db',
    subdomain: 'data.vz.gay',
    role: 'service',
    maxCapacityGb: 10,
  },
];
