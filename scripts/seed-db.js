import 'dotenv/config';
import { Spanner } from '@google-cloud/spanner';

const projectId = process.env.GOOGLE_CLOUD_PROJECT || 'daniel-472603';
const instanceId = process.env.SPANNER_INSTANCE_ID;
const databaseId = process.env.SPANNER_DATABASE_ID || 'multiagent';

if (!instanceId) {
  throw new Error('SPANNER_INSTANCE_ID is required. Copy .env.example to .env and set your existing Spanner instance.');
}

const spanner = new Spanner({ projectId });
const database = spanner.instance(instanceId).database(databaseId);

function toJson(value) {
  return JSON.stringify(value);
}

async function main() {
  await database.runTransactionAsync(async tx => {
    tx.upsert('Warehouses', [
      { WarehouseID: 'WH-SHA-01', Region: 'East China - Shanghai DC', MaxCapacity: 500000 },
      { WarehouseID: 'WH-CAN-01', Region: 'South China - Guangzhou Hub', MaxCapacity: 800000 },
      { WarehouseID: 'WH-CTU-01', Region: 'Southwest - Chengdu Transit', MaxCapacity: 300000 }
    ]);

    tx.upsert('Inventory', [
      { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 150, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 12500, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 3000, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-TENT-M2', AvailableQty: 4500, LockedQty: 200, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-TENT-M2', AvailableQty: 800, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-TENT-M2', AvailableQty: 5000, LockedQty: 150, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 600, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 1000, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' },
      { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 4200, LockedQty: 0, LastUpdated: 'spanner.commit_timestamp()' }
    ]);

    tx.upsert('Agent_Tasks', [
      {
        TaskID: 'TASK-DEM-20260527-001',
        ParentTaskID: null,
        AgentRole: 'DEMAND_SENSING',
        Status: 'COMPLETED',
        InputContext: toJson({
          source: 'National Weather API',
          event: 'Shanghai 7-day extreme rain alert',
          affected_sku: 'SKU-DEHUM-X9'
        }),
        ReasoningLog: toJson({
          thought_process: [
            'Ingested weather anomaly alert.',
            'Detected 300% historical conversion lift for dehumidifiers.',
            'Estimated Shanghai stockout in four hours.',
            'Raised critical shortage event.'
          ]
        }),
        ActionPayload: toJson({
          alert_level: 'CRITICAL',
          target_warehouse: 'WH-SHA-01',
          recommended_replenishment: 5000
        }),
        CreatedAt: 'spanner.commit_timestamp()',
        UpdatedAt: 'spanner.commit_timestamp()'
      },
      {
        TaskID: 'TASK-PLN-20260527-002',
        ParentTaskID: 'TASK-DEM-20260527-001',
        AgentRole: 'SUPPLY_PLANNING',
        Status: 'PENDING',
        InputContext: toJson({
          trigger: 'CRITICAL_SHORTAGE_ALERT',
          target_warehouse: 'WH-SHA-01',
          sku: 'SKU-DEHUM-X9',
          deficit: 5000
        }),
        ReasoningLog: null,
        ActionPayload: null,
        CreatedAt: 'spanner.commit_timestamp()',
        UpdatedAt: 'spanner.commit_timestamp()'
      }
    ]);

    await tx.commit();
  });

  console.log('Seed data loaded.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
