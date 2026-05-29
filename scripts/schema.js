export const schema = [
  `CREATE TABLE Warehouses (
    WarehouseID STRING(36) NOT NULL,
    Region STRING(50) NOT NULL,
    MaxCapacity INT64 NOT NULL
  ) PRIMARY KEY (WarehouseID)`,
  `CREATE TABLE Inventory (
    WarehouseID STRING(36) NOT NULL,
    SKUID STRING(36) NOT NULL,
    AvailableQty INT64 NOT NULL,
    LockedQty INT64 NOT NULL,
    LastUpdated TIMESTAMP NOT NULL OPTIONS (allow_commit_timestamp=true)
  ) PRIMARY KEY (WarehouseID, SKUID),
    INTERLEAVE IN PARENT Warehouses ON DELETE CASCADE`,
  `CREATE TABLE Inventory_Ledger (
    WarehouseID STRING(36) NOT NULL,
    SKUID STRING(36) NOT NULL,
    LedgerID STRING(36) NOT NULL,
    TaskID STRING(64) NOT NULL,
    ChangeType STRING(32) NOT NULL,
    ChangeQty INT64 NOT NULL,
    BalanceAfter INT64 NOT NULL,
    Timestamp TIMESTAMP NOT NULL OPTIONS (allow_commit_timestamp=true)
  ) PRIMARY KEY (WarehouseID, SKUID, LedgerID),
    INTERLEAVE IN PARENT Inventory ON DELETE CASCADE`,
  `CREATE TABLE Agent_Tasks (
    TaskID STRING(64) NOT NULL,
    ParentTaskID STRING(64),
    AgentRole STRING(32) NOT NULL,
    Status STRING(32) NOT NULL,
    InputContext JSON,
    ReasoningLog JSON,
    ActionPayload JSON,
    CreatedAt TIMESTAMP NOT NULL OPTIONS (allow_commit_timestamp=true),
    UpdatedAt TIMESTAMP NOT NULL OPTIONS (allow_commit_timestamp=true)
  ) PRIMARY KEY (TaskID)`,
  `CREATE INDEX Agent_Tasks_ByStatusRoleUpdatedAt
    ON Agent_Tasks (Status, AgentRole, UpdatedAt DESC)`,
  `CREATE INDEX Inventory_Ledger_ByTask
    ON Inventory_Ledger (TaskID, Timestamp DESC)`
];
