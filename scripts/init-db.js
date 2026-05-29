import 'dotenv/config';
import { ensureDatabaseAndSchema } from './spanner-init.js';

const projectId = process.env.GOOGLE_CLOUD_PROJECT || 'daniel-472603';
const instanceId = process.env.SPANNER_INSTANCE_ID;
const databaseId = process.env.SPANNER_DATABASE_ID || 'multiagent';

if (!instanceId) {
  throw new Error('SPANNER_INSTANCE_ID is required. Copy .env.example to .env and set your existing Spanner instance.');
}

async function main() {
  const result = await ensureDatabaseAndSchema({ projectId, instanceId, databaseId });
  if (result.createdDatabase) {
    console.log(`Creating Spanner database ${databaseId} on instance ${instanceId}...`);
    console.log('Database created.');
    return;
  }
  if (result.updatedSchema) {
    console.log(`Database ${databaseId} already existed. Missing tables or indexes were created.`);
    return;
  }
  console.log(`Database ${databaseId} already exists. No schema changes were applied.`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
