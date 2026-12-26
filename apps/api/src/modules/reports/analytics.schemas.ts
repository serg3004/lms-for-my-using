import { z } from 'zod';

import { BUILDER_DATASETS, type BuilderDataset } from './report-builder.js';
import { SYSTEM_LANGS } from './report-labels.js';

/** Stage 28.6: the report builder and the dashboards of the analytics page. */

const BUILDER_PERIODS = ['0', '30', '90', '180', '365', 'custom'] as const;
const BUILDER_CHARTS = ['hbar', 'bar', 'line', 'donut', 'table', 'heat'] as const;

export const builderConfigSchema = z.object({
  ds: z.enum(Object.keys(BUILDER_DATASETS) as [BuilderDataset, ...BuilderDataset[]]),
  measure: z.string().max(20),
  dim: z.string().max(20),
  dim2: z.string().max(20).default(''),
  period: z.enum(BUILDER_PERIODS).default('0'),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  filterDim: z.string().max(20).default(''),
  filterValue: z.string().max(200).default(''),
  chart: z.enum(BUILDER_CHARTS).default('hbar'),
  top: z.enum(['5', '10', '20', '0']).default('10'),
  sort: z.enum(['desc', 'asc', 'name']).default('desc'),
}).strict()
  .refine((value) => value.period !== 'custom' || (value.from && value.to && value.from <= value.to), { message: 'A custom period needs from and to, from not after to', path: ['to'] })
  .refine((value) => {
    const set = BUILDER_DATASETS[value.ds];
    const dims: readonly string[] = set.dims;
    return value.measure in set.measures && dims.includes(value.dim) && [value.dim2, value.filterDim].every((dim) => dim === '' || dims.includes(dim));
  }, { message: 'This data has no such measure or grouping', path: ['dim'] });
export type BuilderConfig = z.infer<typeof builderConfigSchema>;

export const builderQuerySchema = z.object({ lang: z.enum(SYSTEM_LANGS).catch('ru') });
export const saveBuilderSchema = z.object({ name: z.string().trim().min(1).max(120), config: builderConfigSchema }).strict();

const panelId = z.string().regex(/^[a-z]{2,12}$/);
const boardSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9-]{1,40}$/),
  /** Empty for the main board: the screen names it in the viewer's language. */
  name: z.string().trim().max(60),
  order: z.array(panelId).max(20),
  sizes: z.record(panelId, z.enum(['s', 'm', 'l'])),
  hidden: z.array(panelId).max(20),
}).strict();

export const dashboardsSchema = z.object({ activeId: z.string().max(40), boards: z.array(boardSchema).max(12) }).strict()
  .refine((value) => new Set(value.boards.map((board) => board.id)).size === value.boards.length, { message: 'Two dashboards with one id', path: ['boards'] })
  .refine((value) => value.boards.every((board) => board.id === 'main' || board.name.length > 0), { message: 'A dashboard needs a name', path: ['boards'] });
export type Dashboards = z.infer<typeof dashboardsSchema>;
