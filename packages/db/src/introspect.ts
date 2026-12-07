export interface ColumnInfo {
  name: string;
  dataType: string;
  isNullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
}

export interface TableInfo {
  schema: string;
  name: string;
  rlsEnabled: boolean;
  columns: ColumnInfo[];
}

export interface SchemaInspectionResult {
  tables: TableInfo[];
  inspectedAt: string;
}

export interface RawTableRow {
  table_schema: string;
  table_name: string;
  rls_enabled: boolean;
}

export interface RawColumnRow {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
  is_primary_key: boolean;
}

export function buildSchemaFromRows(
  tableRows: RawTableRow[],
  columnRows: RawColumnRow[],
): SchemaInspectionResult {
  const tableMap = new Map<string, TableInfo>();

  for (const row of tableRows) {
    const key = `${row.table_schema}.${row.table_name}`;
    tableMap.set(key, {
      schema: row.table_schema,
      name: row.table_name,
      rlsEnabled: row.rls_enabled,
      columns: [],
    });
  }

  for (const col of columnRows) {
    const key = `${col.table_schema}.${col.table_name}`;
    const table = tableMap.get(key);
    if (!table) continue;
    table.columns.push({
      name: col.column_name,
      dataType: col.data_type,
      isNullable: col.is_nullable === 'YES',
      defaultValue: col.column_default,
      isPrimaryKey: col.is_primary_key,
    });
  }

  return {
    tables: [...tableMap.values()],
    inspectedAt: new Date().toISOString(),
  };
}
