import { describe, expect, it } from 'vitest';
import { buildSchemaFromRows } from './introspect.js';

describe('schema introspection', () => {
  it('assembles tables, columns, primary keys, and RLS flags from catalog rows', () => {
    const result = buildSchemaFromRows(
      [{ table_schema: 'public', table_name: 'projects', rls_enabled: true }],
      [
        {
          table_schema: 'public',
          table_name: 'projects',
          column_name: 'id',
          data_type: 'uuid',
          is_nullable: 'NO',
          column_default: 'uuidv7()',
          is_primary_key: true,
        },
        {
          table_schema: 'public',
          table_name: 'projects',
          column_name: 'name',
          data_type: 'text',
          is_nullable: 'NO',
          column_default: null,
          is_primary_key: false,
        },
      ],
    );

    expect(result.tables).toHaveLength(1);
    expect(result.tables[0]?.rlsEnabled).toBe(true);
    expect(result.tables[0]?.columns).toHaveLength(2);
    expect(result.tables[0]?.columns[0]?.isPrimaryKey).toBe(true);
    expect(result.tables[0]?.columns[1]?.isNullable).toBe(false);
  });
});
