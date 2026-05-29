import { Spanner } from '@google-cloud/spanner';
import { schema } from './schema.js';

const schemaSpecs = [
  { kind: 'table', name: 'Warehouses', ddl: schema[0] },
  { kind: 'table', name: 'Inventory', ddl: schema[1] },
  { kind: 'table', name: 'Inventory_Ledger', ddl: schema[2] },
  { kind: 'table', name: 'Agent_Tasks', ddl: schema[3] },
  { kind: 'index', name: 'Agent_Tasks_ByStatusRoleUpdatedAt', ddl: schema[4] },
  { kind: 'index', name: 'Inventory_Ledger_ByTask', ddl: schema[5] }
];

async function listExistingResources(database) {
  const [tableRows] = await database.run({
    sql: `
      SELECT TABLE_NAME
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = ''
    `,
    json: true
  });
  const [indexRows] = await database.run({
    sql: `
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.INDEXES
      WHERE TABLE_SCHEMA = ''
    `,
    json: true
  });
  return {
    tables: new Set(tableRows.map(row => row.TABLE_NAME)),
    indexes: new Set(indexRows.map(row => row.INDEX_NAME))
  };
}

export async function ensureDatabaseAndSchema({
  projectId,
  instanceId,
  databaseId
}) {
  if (!instanceId) {
    throw new Error('SPANNER_INSTANCE_ID is required.');
  }
  const spanner = new Spanner({ projectId });
  const instance = spanner.instance(instanceId);
  const database = instance.database(databaseId);
  const [exists] = await database.exists();

  if (!exists) {
    const [, operation] = await instance.createDatabase(databaseId, { schema });
    await operation.promise();
    return {
      projectId,
      instanceId,
      databaseId,
      database: instance.database(databaseId),
      createdDatabase: true,
      updatedSchema: false
    };
  }

  const existing = await listExistingResources(database);
  const missing = schemaSpecs.filter(spec => spec.kind === 'table'
    ? !existing.tables.has(spec.name)
    : !existing.indexes.has(spec.name));

  if (missing.length) {
    const ddl = missing.map(spec => spec.ddl);
    const [, operation] = await database.updateSchema(ddl);
    await operation.promise();
  }

  return {
    projectId,
    instanceId,
    databaseId,
    database,
    createdDatabase: false,
    updatedSchema: missing.length > 0
  };
}
