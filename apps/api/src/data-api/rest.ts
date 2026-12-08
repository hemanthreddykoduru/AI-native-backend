import type { Context } from 'hono';
import { AppError } from '@repo/contracts';

export interface ForeignKey {
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
}

export interface Relations {
  columns: Map<string, Set<string>>;
  foreignKeys: ForeignKey[];
}

export const RESERVED_PARAMS = new Set([
  'select',
  'order',
  'limit',
  'offset',
  'columns',
  'on_conflict',
]);

export function quoteIdent(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

export function assertColumn(name: string, columns: Set<string>): string {
  if (!columns.has(name)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Unknown column "${name}".`,
      'Check the column names for this table.',
    );
  }
  return name;
}

const FILTER_OPERATORS: Record<string, string> = {
  eq: '=',
  neq: '<>',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  like: 'LIKE',
  ilike: 'ILIKE',
  is: 'IS',
};

export interface WhereClause {
  sql: string;
  values: unknown[];
}

export function parseFilters(params: URLSearchParams, columns: Set<string>): WhereClause {
  const clauses: string[] = [];
  const values: unknown[] = [];

  for (const [key, rawValue] of params.entries()) {
    if (RESERVED_PARAMS.has(key)) continue;
    if (key.startsWith('_')) continue;
    const column = assertColumn(key, columns);

    const dot = rawValue.indexOf('.');
    const operation = dot > 0 ? rawValue.slice(0, dot) : 'eq';
    const value = dot > 0 ? rawValue.slice(dot + 1) : rawValue;

    if (!(operation in FILTER_OPERATORS) && operation !== 'in') {
      throw new AppError(
        'VALIDATION_ERROR',
        `Unknown filter operator "${operation}".`,
        'Use eq, neq, gt, gte, lt, lte, like, ilike, is or in.',
      );
    }

    if (operation === 'is') {
      if (value === 'null') {
        clauses.push(`${quoteIdent(column)} IS NULL`);
      } else if (value === 'true' || value === 'false') {
        clauses.push(`${quoteIdent(column)} IS ${value.toUpperCase()}`);
      } else {
        throw new AppError(
          'VALIDATION_ERROR',
          'Invalid is filter.',
          'Use is.null, is.true or is.false.',
        );
      }
      continue;
    }

    if (operation === 'in') {
      if (!value.startsWith('(') || !value.endsWith(')')) {
        throw new AppError('VALIDATION_ERROR', 'Invalid in filter.', 'Use in.(a,b,c).');
      }
      const items = value
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^"|"$/g, ''))
        .filter((item) => item.length > 0);
      if (items.length === 0) {
        throw new AppError('VALIDATION_ERROR', 'Empty in filter.', 'Provide at least one value.');
      }
      const placeholders = items.map((item) => {
        values.push(item);
        return `$${String(values.length)}`;
      });
      clauses.push(`${quoteIdent(column)} IN (${placeholders.join(', ')})`);
      continue;
    }

    const operator = FILTER_OPERATORS[operation];
    if (!operator) {
      throw new AppError('VALIDATION_ERROR', 'Unsupported filter.', 'Use a supported operator.');
    }
    const normalized = operator === 'LIKE' || operator === 'ILIKE' ? value.replace(/\*/g, '%') : value;
    values.push(normalized);
    clauses.push(`${quoteIdent(column)} ${operator} $${String(values.length)}`);
  }

  return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export function parseSelect(raw: string | undefined, columns: Set<string>): string {
  if (!raw || raw.trim() === '' || raw.trim() === '*') return '*';
  const parts = splitTopLevel(raw);
  if (parts.length === 0) return '*';
  return parts
    .filter((part) => part !== '*')
    .map((column) => quoteIdent(assertColumn(parseColumnName(column), columns)))
    .join(', ');
}

function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseColumnName(expression: string): string {
  const head = expression.includes('(')
    ? expression.slice(0, expression.indexOf('('))
    : expression;
  const colon = head.indexOf(':');
  return (colon > 0 ? head.slice(colon + 1) : head).replace(/!.*$/, '').trim();
}

function columnAlias(expression: string): string | null {
  const head = expression.includes('(')
    ? expression.slice(0, expression.indexOf('('))
    : expression;
  const colon = head.indexOf(':');
  return colon > 0 ? head.slice(0, colon).trim() : null;
}

interface EmbedTarget {
  many: boolean;
  childTable: string;
  childColumn: string;
  parentColumn: string;
}

function resolveEmbed(name: string, parentTable: string, relations: Relations): EmbedTarget {
  const candidates = [name, name.replace(/s$/, ''), `${name}s`];
  for (const candidate of candidates) {
    const child = relations.columns.get(candidate);
    if (!child) continue;
    const fromChild = relations.foreignKeys.find(
      (fk) => fk.sourceTable === candidate && fk.targetTable === parentTable,
    );
    if (fromChild) {
      return {
        many: true,
        childTable: candidate,
        childColumn: fromChild.sourceColumn,
        parentColumn: fromChild.targetColumn,
      };
    }
    const fromParent = relations.foreignKeys.find(
      (fk) => fk.sourceTable === parentTable && fk.targetTable === candidate,
    );
    if (fromParent) {
      return {
        many: false,
        childTable: candidate,
        childColumn: fromParent.targetColumn,
        parentColumn: fromParent.sourceColumn,
      };
    }
  }
  throw new AppError(
    'VALIDATION_ERROR',
    `No relationship found for embedded resource "${name}".`,
    'Embed a related table that has a foreign key to this table.',
  );
}

let embedCounter = 0;

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function jsonExpression(
  raw: string,
  table: string,
  alias: string,
  relations: Relations,
  depth: number,
): string {
  const columns = relations.columns.get(table);
  if (!columns) throw new AppError('VALIDATION_ERROR', 'Unknown embedded table.', 'Check the schema.');
  const items = splitTopLevel(raw.trim() === '' || raw.trim() === '*' ? '*' : raw);
  const fields: string[] = [];
  let includeAll = false;

  for (const item of items) {
    if (item === '*') {
      includeAll = true;
      continue;
    }
    const paren = item.indexOf('(');
    if (paren >= 0 && item.endsWith(')')) {
      if (depth >= 3) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Embedded resources are nested too deeply.',
          'Select at most three levels of related tables.',
        );
      }
      const childAlias = `${alias}_${String(embedCounter++)}`;
      const name = parseColumnName(item);
      const key = columnAlias(item) ?? name;
      const target = resolveEmbed(name, table, relations);
      const inner = item.slice(paren + 1, -1);
      const value = jsonExpression(inner, target.childTable, childAlias, relations, depth + 1);
      const source = target.many
        ? `(SELECT COALESCE(json_agg(${value}), '[]'::json) FROM public.${quoteIdent(
            target.childTable,
          )} AS ${quoteIdent(childAlias)} WHERE ${quoteIdent(childAlias)}.${quoteIdent(
            target.childColumn,
          )} = ${quoteIdent(alias)}.${quoteIdent(target.parentColumn)})`
        : `(SELECT ${value} FROM public.${quoteIdent(target.childTable)} AS ${quoteIdent(
            childAlias,
          )} WHERE ${quoteIdent(childAlias)}.${quoteIdent(target.childColumn)} = ${quoteIdent(
            alias,
          )}.${quoteIdent(target.parentColumn)})`;
      fields.push(`${sqlString(key)}, ${source}`);
      continue;
    }
    const name = parseColumnName(item);
    assertColumn(name, columns);
    fields.push(
      `${sqlString(columnAlias(item) ?? name)}, ${quoteIdent(alias)}.${quoteIdent(name)}`,
    );
  }

  if (includeAll && fields.length === 0) return `row_to_json(${quoteIdent(alias)})`;
  if (includeAll) {
    for (const column of columns) {
      if (!fields.some((field) => field.startsWith(sqlString(column)))) {
        fields.push(`${sqlString(column)}, ${quoteIdent(alias)}.${quoteIdent(column)}`);
      }
    }
    return `json_build_object(${fields.join(', ')})`;
  }
  if (fields.length === 0) return `row_to_json(${quoteIdent(alias)})`;
  return `json_build_object(${fields.join(', ')})`;
}

export function buildSelect(
  raw: string | undefined,
  table: string,
  relations: Relations,
): string {
  const columns = relations.columns.get(table);
  if (!columns) {
    throw new AppError('VALIDATION_ERROR', `Unknown table "${table}".`, 'Check the table name.');
  }
  const input = raw && raw.trim() !== '' ? raw : '*';
  const items = splitTopLevel(input);
  const output: string[] = [];
  embedCounter = 0;

  for (const item of items) {
    if (item === '*') {
      output.push('*');
      continue;
    }
    const paren = item.indexOf('(');
    if (paren >= 0 && item.endsWith(')')) {
      const name = parseColumnName(item);
      const key = columnAlias(item) ?? name;
      const target = resolveEmbed(name, table, relations);
      const alias = `embed_${String(embedCounter++)}`;
      const inner = item.slice(paren + 1, -1);
      const value = jsonExpression(inner, target.childTable, alias, relations, 1);
      const parent = quoteIdent(table);
      const source = target.many
        ? `(SELECT COALESCE(json_agg(${value}), '[]'::json) FROM public.${quoteIdent(
            target.childTable,
          )} AS ${quoteIdent(alias)} WHERE ${quoteIdent(alias)}.${quoteIdent(
            target.childColumn,
          )} = ${parent}.${quoteIdent(target.parentColumn)})`
        : `(SELECT ${value} FROM public.${quoteIdent(target.childTable)} AS ${quoteIdent(
            alias,
          )} WHERE ${quoteIdent(alias)}.${quoteIdent(target.childColumn)} = ${parent}.${quoteIdent(
            target.parentColumn,
          )})`;
      output.push(`${source} AS ${quoteIdent(key)}`);
      continue;
    }
    const name = parseColumnName(item);
    assertColumn(name, columns);
    const alias = columnAlias(item);
    output.push(
      alias
        ? `${quoteIdent(name)} AS ${quoteIdent(alias)}`
        : quoteIdent(name),
    );
  }

  return output.length > 0 ? output.join(', ') : '*';
}

export function parseOrder(raw: string | undefined, columns: Set<string>): string {
  if (!raw) return '';
  const parts: string[] = [];
  for (const item of raw.split(',')) {
    const [column, ...modifiers] = item.trim().split('.');
    if (!column) continue;
    assertColumn(column, columns);
    const descending = modifiers.some((modifier) => modifier.toLowerCase() === 'desc');
    parts.push(`${quoteIdent(column)} ${descending ? 'DESC' : 'ASC'}`);
  }
  return parts.length ? `ORDER BY ${parts.join(', ')}` : '';
}

export function parseRange(c: Context): { limit: number; offset: number } {
  const url = new URL(c.req.url);
  let limit = Number(url.searchParams.get('limit') ?? 1000);
  let offset = Number(url.searchParams.get('offset') ?? 0);

  const rangeHeader = c.req.header('range');
  const match = rangeHeader ? /^(\d+)-(\d+)$/.exec(rangeHeader.trim()) : null;
  if (match?.[1] && match[2]) {
    const from = Number(match[1]);
    const to = Number(match[2]);
    if (Number.isFinite(from) && Number.isFinite(to) && to >= from) {
      offset = from;
      limit = to - from + 1;
    }
  }

  if (!Number.isFinite(limit) || limit <= 0) limit = 1000;
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit: Math.min(limit, 1000), offset };
}

export function wantsRepresentation(c: Context): boolean {
  return (c.req.header('prefer') ?? '').includes('return=representation');
}

export function wantsCount(c: Context): boolean {
  return (c.req.header('prefer') ?? '').includes('count=exact');
}

export function contentRange(offset: number, length: number, total: number): string {
  if (total === 0) return '*/0';
  return `${String(offset)}-${String(offset + Math.max(length - 1, 0))}/${String(total)}`;
}
