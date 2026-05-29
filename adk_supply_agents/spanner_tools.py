from __future__ import annotations

import json
import os
import re
import subprocess
import uuid
from datetime import datetime, timezone
from typing import Any

from google.auth.exceptions import DefaultCredentialsError
from google.cloud import spanner
from google.oauth2.credentials import Credentials

from .config import GCLOUD_CMD, PROJECT_ID, SKU_ALIASES, SPANNER_DATABASE_ID, SPANNER_INSTANCE_ID, WAREHOUSE_ALIASES


def _database():
    os.environ.setdefault("SPANNER_DISABLE_BUILTIN_METRICS", "true")
    try:
        client = spanner.Client(project=PROJECT_ID, disable_builtin_metrics=True)
    except DefaultCredentialsError:
        token = subprocess.check_output(
            [GCLOUD_CMD, "auth", "application-default", "print-access-token"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        client = spanner.Client(project=PROJECT_ID, credentials=Credentials(token=token), disable_builtin_metrics=True)
    return client.instance(SPANNER_INSTANCE_ID).database(SPANNER_DATABASE_ID)


def resolve_warehouse(name_or_region: str) -> str:
    """Resolve a warehouse name, city, or region to a warehouse id."""
    text = (name_or_region or "").strip().lower()
    if text in {"wh-sha-01", "wh-can-01", "wh-ctu-01"}:
        return text.upper()
    for alias, warehouse_id in WAREHOUSE_ALIASES.items():
        if alias.lower() in text:
            return warehouse_id
    raise ValueError(f"Unknown warehouse or region: {name_or_region}")


def resolve_sku(product_name: str) -> str:
    """Resolve a product name to a SKU id."""
    text = (product_name or "").strip().lower()
    if text.startswith("sku-"):
        return text.upper()
    for alias, sku in SKU_ALIASES.items():
        if alias.lower() in text:
            return sku
    raise ValueError(f"Unknown product or SKU: {product_name}")


def parse_transfer_request(user_message: str) -> dict[str, Any]:
    """Parse a direct transfer request into source warehouse, target warehouse, SKU, and quantity."""
    text = user_message or ""
    lower = text.lower()
    regions = []
    for alias, warehouse_id in WAREHOUSE_ALIASES.items():
        pos = lower.find(alias.lower())
        if pos >= 0:
            regions.append({"alias": alias, "warehouse_id": warehouse_id, "position": pos})
    regions.sort(key=lambda item: item["position"])

    sku = None
    for alias, sku_id in SKU_ALIASES.items():
        if alias.lower() in lower:
            sku = sku_id
            break

    qty_matches = list(re.finditer(r"(\d{1,9})\s*(?:台|件|个|units?)?", text, flags=re.IGNORECASE))
    transfer_markers = ["调拨", "转运", "移库", "转移", "发往", "运往", "transfer"]
    marker_positions = [lower.find(marker) for marker in transfer_markers if lower.find(marker) >= 0]
    marker_pos = min(marker_positions) if marker_positions else -1
    qty_match = next((match for match in qty_matches if match.start() >= marker_pos), None) if marker_pos >= 0 else None
    if qty_match is None and qty_matches:
        qty_match = qty_matches[-1]
    qty = int(qty_match.group(1)) if qty_match else 200

    if len(regions) < 2 or not sku:
        return {
            "ok": False,
            "error": "Could not parse source warehouse, target warehouse, or SKU from the request.",
        }

    source = regions[0]["warehouse_id"]
    target = regions[1]["warehouse_id"]
    if source == target:
        return {"ok": False, "error": "Source and target warehouses are the same."}

    return {
        "ok": True,
        "source_warehouse": source,
        "target_warehouse": target,
        "sku": sku,
        "qty": qty,
    }


def get_inventory_snapshot(sku: str | None = None) -> dict[str, Any]:
    """Read current inventory from Spanner, optionally filtered by SKU."""
    sql = """
        SELECT WarehouseID, SKUID, AvailableQty, LockedQty, LastUpdated
        FROM Inventory
    """
    params = {}
    param_types = {}
    if sku:
        sql += " WHERE SKUID=@sku"
        params["sku"] = resolve_sku(sku)
        param_types["sku"] = spanner.param_types.STRING
    sql += " ORDER BY WarehouseID, SKUID"
    rows = []
    with _database().snapshot() as snapshot:
        for row in snapshot.execute_sql(sql, params=params, param_types=param_types):
            rows.append(
                {
                    "warehouse_id": row[0],
                    "sku": row[1],
                    "available_qty": row[2],
                    "locked_qty": row[3],
                    "last_updated": row[4].isoformat() if row[4] else None,
                }
            )
    return {"ok": True, "rows": rows}


def execute_inventory_transfer(
    source_warehouse: str,
    target_warehouse: str,
    sku: str,
    qty: int,
    reason: str = "ADK dispatch transfer",
) -> dict[str, Any]:
    """Atomically transfer inventory between Guangzhou, Chengdu, and Shanghai warehouses."""
    source = resolve_warehouse(source_warehouse)
    target = resolve_warehouse(target_warehouse)
    sku_id = resolve_sku(sku)
    if source == target:
        return {"ok": False, "error": "Source and target warehouses are the same."}
    if qty <= 0:
        return {"ok": False, "error": "Quantity must be positive."}

    task_id = f"TASK-ADK-DSP-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{uuid.uuid4().hex[:8]}"
    waybill_id = f"WB-{task_id[-8:].upper()}"
    ledger_out = str(uuid.uuid4())
    ledger_in = str(uuid.uuid4())
    database = _database()

    def txn(transaction):
        source_rows = list(
            transaction.execute_sql(
                """
                SELECT AvailableQty, LockedQty
                FROM Inventory
                WHERE WarehouseID=@warehouse AND SKUID=@sku
                """,
                params={"warehouse": source, "sku": sku_id},
                param_types={
                    "warehouse": spanner.param_types.STRING,
                    "sku": spanner.param_types.STRING,
                },
            )
        )
        target_rows = list(
            transaction.execute_sql(
                """
                SELECT AvailableQty, LockedQty
                FROM Inventory
                WHERE WarehouseID=@warehouse AND SKUID=@sku
                """,
                params={"warehouse": target, "sku": sku_id},
                param_types={
                    "warehouse": spanner.param_types.STRING,
                    "sku": spanner.param_types.STRING,
                },
            )
        )
        if not source_rows or not target_rows:
            raise ValueError(f"Inventory row missing for {sku_id} in {source} or {target}.")

        source_available, source_locked = source_rows[0]
        target_available, target_locked = target_rows[0]
        if source_available < qty:
            raise ValueError(f"Insufficient stock in {source}: available={source_available}, requested={qty}.")

        next_source = source_available - qty
        next_target = target_available + qty
        transaction.update(
            "Inventory",
            columns=("WarehouseID", "SKUID", "AvailableQty", "LockedQty", "LastUpdated"),
            values=[
                (source, sku_id, next_source, source_locked, spanner.COMMIT_TIMESTAMP),
                (target, sku_id, next_target, target_locked, spanner.COMMIT_TIMESTAMP),
            ],
        )
        transaction.insert(
            "Inventory_Ledger",
            columns=("WarehouseID", "SKUID", "LedgerID", "TaskID", "ChangeType", "ChangeQty", "BalanceAfter", "Timestamp"),
            values=[
                (source, sku_id, ledger_out, task_id, "DISPATCH_OUT", -qty, next_source, spanner.COMMIT_TIMESTAMP),
                (target, sku_id, ledger_in, task_id, "DISPATCH_IN", qty, next_target, spanner.COMMIT_TIMESTAMP),
            ],
        )
        transaction.insert(
            "Agent_Tasks",
            columns=(
                "TaskID",
                "ParentTaskID",
                "AgentRole",
                "Status",
                "InputContext",
                "ReasoningLog",
                "ActionPayload",
                "CreatedAt",
                "UpdatedAt",
            ),
            values=[
                (
                    task_id,
                    None,
                    "DISPATCH",
                    "COMPLETED",
                    json.dumps(
                        {
                            "sourceWarehouse": source,
                            "targetWarehouse": target,
                            "sku": sku_id,
                            "qty": qty,
                            "reason": reason,
                            "waybill_id": waybill_id,
                        },
                        ensure_ascii=False,
                    ),
                    json.dumps(
                        {
                            "steps": [
                                "ADK Dispatch Agent validated inventory.",
                                "Spanner transaction committed transfer and ledger entries.",
                            ]
                        },
                        ensure_ascii=False,
                    ),
                    json.dumps(
                        {
                            "mode": "ADK_INTERNAL_TRANSFER",
                            "sourceWarehouse": source,
                            "targetWarehouse": target,
                            "sku": sku_id,
                            "qty": qty,
                            "waybill_id": waybill_id,
                        },
                        ensure_ascii=False,
                    ),
                    spanner.COMMIT_TIMESTAMP,
                    spanner.COMMIT_TIMESTAMP,
                )
            ],
        )
        return {
            "ok": True,
            "task_id": task_id,
            "waybill_id": waybill_id,
            "source_warehouse": source,
            "target_warehouse": target,
            "sku": sku_id,
            "qty": qty,
            "source_balance_after": next_source,
            "target_balance_after": next_target,
        }

    try:
        return database.run_in_transaction(txn)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def create_purchase_request(
    target_warehouse: str,
    sku: str,
    qty: int,
    reason: str = "ADK procurement replenishment",
) -> dict[str, Any]:
    """Create a procurement request task in Spanner for a SKU-specific shortage."""
    target = resolve_warehouse(target_warehouse)
    sku_id = resolve_sku(sku)
    if qty <= 0:
        return {"ok": False, "error": "Quantity must be positive."}

    task_id = f"TASK-ADK-PRC-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{uuid.uuid4().hex[:8]}"
    po_id = f"PO-{task_id[-8:].upper()}"
    database = _database()
    try:
        with database.batch() as batch:
            batch.insert(
                "Agent_Tasks",
                columns=(
                    "TaskID",
                    "ParentTaskID",
                    "AgentRole",
                    "Status",
                    "InputContext",
                    "ReasoningLog",
                    "ActionPayload",
                    "CreatedAt",
                    "UpdatedAt",
                ),
                values=[
                    (
                        task_id,
                        None,
                        "PROCUREMENT",
                        "COMPLETED",
                        json.dumps(
                            {
                                "targetWarehouse": target,
                                "sku": sku_id,
                                "qty": qty,
                                "reason": reason,
                            },
                            ensure_ascii=False,
                        ),
                        json.dumps(
                            {
                                "steps": [
                                    "ADK Procurement Agent received shortage context.",
                                    "Generated supplier purchase request.",
                                ]
                            },
                            ensure_ascii=False,
                        ),
                        json.dumps(
                            {
                                "type": "PURCHASE_ORDER",
                                "po_id": po_id,
                                "supplier": "SIM-SUPPLIER-01",
                                "targetWarehouse": target,
                                "sku": sku_id,
                                "qty": qty,
                            },
                            ensure_ascii=False,
                        ),
                        spanner.COMMIT_TIMESTAMP,
                        spanner.COMMIT_TIMESTAMP,
                    )
                ],
            )
        return {"ok": True, "task_id": task_id, "po_id": po_id, "target_warehouse": target, "sku": sku_id, "qty": qty}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
