import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { Spanner } from '@google-cloud/spanner';
import { GoogleGenAI } from '@google/genai';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { access, readFile } from 'node:fs/promises';
import { ensureDatabaseAndSchema } from './scripts/spanner-init.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const projectId = process.env.GOOGLE_CLOUD_PROJECT || 'daniel-472603';
const instanceId = process.env.SPANNER_INSTANCE_ID;
const databaseId = process.env.SPANNER_DATABASE_ID || 'multiagent';
const location = process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';
const port = Number(process.env.PORT || 8080);

const spanner = new Spanner({ projectId });
const database = instanceId ? spanner.instance(instanceId).database(databaseId) : null;
let genai = null;

const AGENTS = {
  DEMAND_SENSING: 'Root Agent',
  SUPPLY_PLANNING: 'Supply Planning Agent',
  DISPATCH: 'Dispatch & Routing Agent',
  PROCUREMENT: 'Procurement Agent'
};

const agentRuntime = {
  DEMAND_SENSING: 'RUNNING',
  SUPPLY_PLANNING: 'STOPPED',
  DISPATCH: 'STOPPED',
  PROCUREMENT: 'STOPPED'
};

const seedWarehouses = [
  { WarehouseID: 'WH-SHA-01', Region: 'East China - Shanghai DC', MaxCapacity: 500000 },
  { WarehouseID: 'WH-CAN-01', Region: 'South China - Guangzhou Hub', MaxCapacity: 800000 },
  { WarehouseID: 'WH-CTU-01', Region: 'Southwest - Chengdu Transit', MaxCapacity: 300000 }
];

const seedInventory = [
  { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 150, LockedQty: 0 },
  { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 12500, LockedQty: 0 },
  { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-DEHUM-X9', AvailableQty: 3000, LockedQty: 0 },
  { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-TENT-M2', AvailableQty: 4500, LockedQty: 200 },
  { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-TENT-M2', AvailableQty: 800, LockedQty: 0 },
  { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-TENT-M2', AvailableQty: 5000, LockedQty: 150 },
  { WarehouseID: 'WH-SHA-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 600, LockedQty: 0 },
  { WarehouseID: 'WH-CAN-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 1000, LockedQty: 0 },
  { WarehouseID: 'WH-CTU-01', SKUID: 'SKU-HUMID-H1', AvailableQty: 4200, LockedQty: 0 }
];

function assertDb() {
  if (!database) {
    throw new Error('SPANNER_INSTANCE_ID is not configured.');
  }
}

function resetAgentRuntime() {
  agentRuntime.DEMAND_SENSING = 'RUNNING';
  agentRuntime.SUPPLY_PLANNING = 'STOPPED';
  agentRuntime.DISPATCH = 'STOPPED';
  agentRuntime.PROCUREMENT = 'STOPPED';
}

function setAgentRuntime(role, state) {
  if (!AGENTS[role]) throw new Error(`Unknown agent role: ${role}`);
  if (!['RUNNING', 'STOPPED'].includes(state)) throw new Error(`Invalid runtime state: ${state}`);
  agentRuntime[role] = state;
}

function jsonValue(value) {
  return value == null ? null : JSON.stringify(value);
}

function parseJsonish(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function extractJsonObject(raw) {
  if (!raw) return '';
  const text = String(raw).trim();
  const start = text.indexOf('{');
  if (start < 0) return text;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return text.slice(start);
}

function geminiCredentialCandidates() {
  const candidates = [];
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    candidates.push(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    candidates.push(path.join(appData, 'gcloud', 'application_default_credentials.json'));
  } else {
    candidates.push(path.join(os.homedir(), '.config', 'gcloud', 'application_default_credentials.json'));
  }
  candidates.push(path.join(process.cwd(), 'adc-copy.json'));
  return candidates;
}

async function resolveGeminiCredentialPath() {
  for (const candidate of geminiCredentialCandidates()) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // keep scanning
    }
  }
  return null;
}

async function canUseGemini() {
  return Boolean(await resolveGeminiCredentialPath());
}

async function getGeminiClient() {
  if (genai !== null) return genai || null;
  if (!(await canUseGemini())) {
    genai = false;
    return null;
  }
  genai = new GoogleGenAI({ vertexai: true, project: projectId, location });
  return genai;
}

async function requireGemini() {
  const client = await getGeminiClient();
  if (!client) {
    throw new Error('Gemini is not available. Check Google ADC credentials and Vertex AI access.');
  }
  return client;
}

async function runSql(sql, params = {}) {
  assertDb();
  const [rows] = await database.run({ sql, params, json: true });
  return rows;
}

function insertTask(tx, task) {
  tx.insert('Agent_Tasks', {
    TaskID: task.TaskID,
    ParentTaskID: task.ParentTaskID || null,
    AgentRole: task.AgentRole,
    Status: task.Status,
    InputContext: jsonValue(task.InputContext),
    ReasoningLog: jsonValue(task.ReasoningLog),
    ActionPayload: jsonValue(task.ActionPayload),
    CreatedAt: 'spanner.commit_timestamp()',
    UpdatedAt: 'spanner.commit_timestamp()'
  });
}

function agentStatusFromTasks(tasks) {
  const activeStatuses = new Set(['RUNNING', 'ANALYZING', 'WAITING_APPROVAL', 'PENDING_APPROVAL']);
  return Object.keys(AGENTS).map(role => {
    const latest = tasks.find(task => task.AgentRole === role);
    const runtime = latest && activeStatuses.has(String(latest.Status || '').toUpperCase())
      ? 'RUNNING'
      : agentRuntime[role];
    return {
      role,
      name: AGENTS[role],
      runtime,
      status: latest?.Status || 'IDLE',
      taskId: latest?.TaskID || null,
      updatedAt: latest?.UpdatedAt || null,
      summary: latest ? parseJsonish(latest.ReasoningLog) : null
    };
  });
}

function tasksForRun(tasks, runId) {
  const roleOrder = { DEMAND_SENSING: 1, SUPPLY_PLANNING: 2, DISPATCH: 3, PROCUREMENT: 4 };
  return tasks
    .filter(task => parseJsonish(task.InputContext).run_id === runId)
    .sort((a, b) => {
      const roleDiff = (roleOrder[a.AgentRole] || 99) - (roleOrder[b.AgentRole] || 99);
      if (roleDiff) return roleDiff;
      const aInput = parseJsonish(a.InputContext);
      const bInput = parseJsonish(b.InputContext);
      return Number(aInput.replica_index || 0) - Number(bInput.replica_index || 0);
    })
    .map((task, index) => ({ ...task, Order: index + 1, RunID: runId }));
}

function recentRunsFromTasks(tasks) {
  const runs = new Map();
  tasks.forEach(task => {
    const input = parseJsonish(task.InputContext);
    const runId = input.run_id;
    if (!runId) return;
    const updatedAt = new Date(task.UpdatedAt || task.CreatedAt || 0).getTime();
    const current = runs.get(runId) || {
      runId,
      updatedAt: 0,
      updatedAtText: task.UpdatedAt || task.CreatedAt,
      title: runId,
      userMessage: ''
    };
    if (input.user_message) {
      current.userMessage = current.userMessage || input.user_message;
    }
    if (updatedAt > current.updatedAt) {
      current.updatedAt = updatedAt;
      current.updatedAtText = task.UpdatedAt || task.CreatedAt;
    }
    runs.set(runId, current);
  });
  return Array.from(runs.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5)
    .map(run => ({
      ...run,
      title: run.userMessage || run.title || run.runId,
      tasks: tasksForRun(tasks, run.runId)
    }));
}

function procurementHistoryFromTasks(tasks) {
  return tasks
    .filter(task => task.AgentRole === 'PROCUREMENT' && task.Status !== 'SKIPPED')
    .map(task => {
      const input = parseJsonish(task.InputContext);
      const payload = parseJsonish(task.ActionPayload);
      return {
        taskId: task.TaskID,
        runId: input.run_id,
        status: task.Status,
        supplier: payload.supplier || null,
        sku: payload.sku || input.sku || null,
        qty: payload.qty || input.qty || null,
        targetWarehouse: payload.targetWarehouse || input.targetWarehouse || null,
        reason: input.reason || payload.reason || null,
        createdAt: task.CreatedAt,
        action: payload.type || 'PURCHASE_REQUEST'
      };
    })
    .slice(0, 10);
}

async function initializeDemoData(config = {}) {
  const handle = await ensureDatabaseAndSchema(config);
  await handle.database.runTransactionAsync(async tx => {
    await tx.runUpdate({ sql: 'DELETE FROM Inventory_Ledger WHERE TRUE' });
    await tx.runUpdate({ sql: 'DELETE FROM Agent_Tasks WHERE TRUE' });
    await tx.runUpdate({ sql: 'DELETE FROM Inventory WHERE TRUE' });
    await tx.runUpdate({ sql: 'DELETE FROM Warehouses WHERE TRUE' });
    tx.insert('Warehouses', seedWarehouses);
    tx.insert('Inventory', seedInventory.map(row => ({ ...row, LastUpdated: new Date() })));
    await tx.commit();
  });
  resetAgentRuntime();
  return handle;
}

async function judgeDemandWithGemini(message, locale) {
  const client = await requireGemini();
  const prompt = `
You are a supply-chain demand sensing root agent.
Return JSON only.
Detect whether the input should trigger weather-driven supply planning for dehumidifiers.

Fields:
{
  "is_demand_surge": boolean,
  "confidence": number,
  "affected_sku": "SKU-DEHUM-X9",
  "affected_region": "WH-SHA-01" | "WH-CAN-01" | "WH-CTU-01",
  "recommended_replenishment": number,
  "rationale": "short ${locale === 'en' ? 'English' : 'Chinese'} explanation",
  "signals": ["signals"]
}

Warehouse mapping:
Shanghai/East China/North China -> WH-SHA-01.
Guangzhou/South China -> WH-CAN-01.
Chengdu/Central China/Northwest/Southwest -> WH-CTU-01.

Trigger examples: heavy rain, rain for more than 5 days, persistent humidity, storm, flood.
User input: ${message}
`;
  const response = await client.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt });
  const raw = response.text || '';
  const parsed = JSON.parse(extractJsonObject(raw));
  return { ...parsed, model: 'gemini-2.5-flash' };
}

async function parseTransferWithGemini(message) {
  const client = await requireGemini();
  const prompt = `
You are a strict inventory transfer parser for a supply-chain multi-agent demo.
Return JSON only.

Schema:
{
  "is_transfer": boolean,
  "sourceWarehouse": "WH-SHA-01" | "WH-CAN-01" | "WH-CTU-01" | null,
  "targetWarehouse": "WH-SHA-01" | "WH-CAN-01" | "WH-CTU-01" | null,
  "sku": "SKU-HUMID-H1" | "SKU-DEHUM-X9" | "SKU-TENT-M2" | null,
  "qty": number | null,
  "is_concurrent": boolean,
  "replica_count": number,
  "qty_per_request": number
}

Warehouse mapping:
Shanghai, East China, North China -> WH-SHA-01
Guangzhou, South China -> WH-CAN-01
Chengdu, Central China, Northwest, Southwest -> WH-CTU-01

SKU mapping:
humidifier, humidifiers, 加湿机, 加湿器 -> SKU-HUMID-H1
dehumidifier, dehumidifiers, 除湿机 -> SKU-DEHUM-X9
tent, tents, 帐篷, 露营帐篷 -> SKU-TENT-M2

Rules:
If the command says "transfer dehumidifiers from ...", choose SKU-DEHUM-X9 even if a later clause says humidifiers.
For "8 concurrent requests, each has 50 units", set replica_count=8 and qty_per_request=50.
If the sentence contains an explicit transfer intent with source and target warehouses, set is_transfer=true even when the message is phrased as a logistics request rather than a weather request.
The quantity can come from either a total quantity or from qty_per_request in concurrent mode.
Only set is_transfer=false when you truly cannot infer source, target, or SKU.

User input: ${message}
`;
  const response = await client.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt });
  const raw = response.text || '';
  const parsed = JSON.parse(extractJsonObject(raw));
  if (!parsed.is_transfer) return null;
  if (!parsed.sourceWarehouse || !parsed.targetWarehouse || !parsed.sku || !Number(parsed.qty || parsed.qty_per_request)) {
    return null;
  }
  if (parsed.sourceWarehouse === parsed.targetWarehouse) return null;
  return {
    sourceWarehouse: parsed.sourceWarehouse,
    targetWarehouse: parsed.targetWarehouse,
    sku: parsed.sku,
    qty: Number(parsed.qty_per_request || parsed.qty),
    qtyPerRequest: Number(parsed.qty_per_request || parsed.qty),
    replicaCount: Math.max(1, Math.min(10, Number(parsed.replica_count || 1))),
    isConcurrent: !!parsed.is_concurrent
  };
}

async function synthesizeRootReplyWithGemini({ locale, message, judgement, action, outcome, timeline }) {
  const client = await requireGemini();
  const prompt = locale === 'en'
    ? `
You are the public-facing Supply Chain Agent summarizer. Reply in English, one or two concise sentences.
Summarize which agents were invoked, what each did, and the final outcome.
If Action is DIRECT_REPLY, do not narrate the workflow. Answer the user's question directly as the Supply Chain Agent and explain your capabilities.
Return JSON only: { "root_reply": "..." }
User message: ${message}
Judgement: ${JSON.stringify(judgement)}
Action: ${action}
Outcome: ${JSON.stringify(outcome)}
Timeline: ${JSON.stringify(timeline)}
`
    : `
你是对外展示的智能供应链智能体总结器。
请用中文输出一到两句简洁回复，说明调用了哪些 agent、各自做了什么、最终效果是什么。
如果动作是 DIRECT_REPLY，不要描述链路过程，直接以智能供应链智能体身份回答用户问题，并说明你能做什么。
只返回 JSON：{ "root_reply": "..." }
用户输入：${message}
判断：${JSON.stringify(judgement)}
动作：${action}
结果：${JSON.stringify(outcome)}
链路：${JSON.stringify(timeline)}
`;
  const response = await client.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt });
  const raw = response.text || '';
  const parsed = JSON.parse(extractJsonObject(raw));
  if (!parsed.root_reply) throw new Error('Gemini did not return root_reply.');
  return String(parsed.root_reply).trim();
}

function recommendedQty(judgement) {
  const qty = Number(judgement?.recommended_replenishment || 0);
  return Math.max(100, Math.min(5000, Number.isFinite(qty) && qty > 0 ? qty : 200));
}

function detectMultiRegion(message, judgement) {
  const text = `${message} ${JSON.stringify(judgement || {})}`.toLowerCase();
  const hits = [
    /shanghai|east china|north china|上海|华东|华北/.test(text),
    /guangzhou|south china|广州|华南/.test(text),
    /chengdu|central china|northwest|southwest|成都|华中|西北|西南/.test(text)
  ].filter(Boolean).length;
  return hits > 1 || /multi[- ]region|multiple regions|多地|多个地区|全国/.test(text);
}

async function selectBestSourceWarehouse(targetWarehouse, sku) {
  const rows = await runSql(
    `SELECT WarehouseID, AvailableQty
     FROM Inventory
     WHERE SKUID=@sku AND WarehouseID != @targetWarehouse
     ORDER BY AvailableQty DESC
     LIMIT 1`,
    { sku, targetWarehouse }
  );
  return {
    sourceWarehouse: rows[0]?.WarehouseID || null,
    sourceAvailable: Number(rows[0]?.AvailableQty || 0)
  };
}

async function transferInventory({ parentTaskId, runId, sourceWarehouse, targetWarehouse, sku, qty, reason, replicaIndex = null, replicaTotal = null, taskId = null }) {
  const dispatchTaskId = taskId || `TASK-DSP-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const waybillId = `WB-${dispatchTaskId.slice(-8).toUpperCase()}`;
  let result;
  await database.runTransactionAsync(async tx => {
    const [sourceRows] = await tx.run({
      sql: 'SELECT AvailableQty FROM Inventory WHERE WarehouseID=@sourceWarehouse AND SKUID=@sku',
      params: { sourceWarehouse, sku },
      json: true
    });
    const [targetRows] = await tx.run({
      sql: 'SELECT AvailableQty FROM Inventory WHERE WarehouseID=@targetWarehouse AND SKUID=@sku',
      params: { targetWarehouse, sku },
      json: true
    });
    if (!sourceRows.length || !targetRows.length) throw new Error('Inventory row missing for transfer.');
    const sourceAvailable = Number(sourceRows[0].AvailableQty);
    const targetAvailable = Number(targetRows[0].AvailableQty);
    if (sourceAvailable < qty) {
      throw new Error(`Insufficient stock in ${sourceWarehouse}: available=${sourceAvailable}, requested=${qty}`);
    }
    const nextSource = sourceAvailable - qty;
    const nextTarget = targetAvailable + qty;
    await tx.runUpdate({
      sql: 'UPDATE Inventory SET AvailableQty=@qty, LastUpdated=PENDING_COMMIT_TIMESTAMP() WHERE WarehouseID=@warehouse AND SKUID=@sku',
      params: { qty: nextSource, warehouse: sourceWarehouse, sku }
    });
    await tx.runUpdate({
      sql: 'UPDATE Inventory SET AvailableQty=@qty, LastUpdated=PENDING_COMMIT_TIMESTAMP() WHERE WarehouseID=@warehouse AND SKUID=@sku',
      params: { qty: nextTarget, warehouse: targetWarehouse, sku }
    });
    insertTask(tx, {
      TaskID: dispatchTaskId,
      ParentTaskID: parentTaskId,
      AgentRole: 'DISPATCH',
      Status: 'COMPLETED',
      InputContext: { run_id: runId, sourceWarehouse, targetWarehouse, sku, qty, reason, replica_index: replicaIndex, replica_total: replicaTotal },
      ReasoningLog: { steps: ['Validated inventory in Spanner.', 'Committed source decrement and target increment atomically.', `Generated waybill ${waybillId}.`] },
      ActionPayload: { type: 'TRANSFER', waybill_id: waybillId, sourceWarehouse, targetWarehouse, sku, qty, sourceBalanceAfter: nextSource, targetBalanceAfter: nextTarget, replica_index: replicaIndex, replica_total: replicaTotal }
    });
    tx.insert('Inventory_Ledger', [
      {
        WarehouseID: sourceWarehouse,
        SKUID: sku,
        LedgerID: randomUUID(),
        TaskID: dispatchTaskId,
        ChangeType: 'DISPATCH_OUT',
        ChangeQty: -qty,
        BalanceAfter: nextSource,
        Timestamp: 'spanner.commit_timestamp()'
      },
      {
        WarehouseID: targetWarehouse,
        SKUID: sku,
        LedgerID: randomUUID(),
        TaskID: dispatchTaskId,
        ChangeType: 'DISPATCH_IN',
        ChangeQty: qty,
        BalanceAfter: nextTarget,
        Timestamp: 'spanner.commit_timestamp()'
      }
    ]);
    await tx.commit();
    result = { taskId: dispatchTaskId, waybillId, sourceWarehouse, targetWarehouse, sku, qty, sourceBalanceAfter: nextSource, targetBalanceAfter: nextTarget };
  });
  return result;
}

async function recordDispatchFailure({ parentTaskId, runId, sourceWarehouse, targetWarehouse, sku, qty, error, replicaIndex = null, replicaTotal = null, taskId = null }) {
  const dispatchTaskId = taskId || `TASK-DSP-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const message = error?.message || String(error || 'Dispatch failed.');
  await database.runTransactionAsync(async tx => {
    insertTask(tx, {
      TaskID: dispatchTaskId,
      ParentTaskID: parentTaskId,
      AgentRole: 'DISPATCH',
      Status: 'FAILED',
      InputContext: { run_id: runId, sourceWarehouse, targetWarehouse, sku, qty, replica_index: replicaIndex, replica_total: replicaTotal },
      ReasoningLog: { steps: ['Dispatch tried to validate source inventory.', message] },
      ActionPayload: { type: 'TRANSFER_FAILED', sourceWarehouse, targetWarehouse, sku, qty, error: message, replica_index: replicaIndex, replica_total: replicaTotal }
    });
    await tx.commit();
  });
  return { taskId: dispatchTaskId, sourceWarehouse, targetWarehouse, sku, qty, error: message };
}

async function createProcurementRequest({ parentTaskId, supplyTaskId, runId, targetWarehouse, sourceWarehouse, sku, qty, reason }) {
  const taskId = `TASK-PRC-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const requestId = `PO-${taskId.slice(-8).toUpperCase()}`;
  await database.runTransactionAsync(async tx => {
    insertTask(tx, {
      TaskID: taskId,
      ParentTaskID: parentTaskId,
      AgentRole: 'PROCUREMENT',
      Status: 'PENDING_APPROVAL',
      InputContext: { run_id: runId, targetWarehouse, sourceWarehouse, sku, qty, reason, approval_required: true, supplyTaskId },
      ReasoningLog: { steps: ['Supply Planning escalated to Procurement.', `Created purchase request ${requestId}.`, 'Waiting for manual approval.'] },
      ActionPayload: { type: 'PURCHASE_REQUEST', request_id: requestId, supplier: 'SIM-SUPPLIER-01', targetWarehouse, sourceWarehouse, sku, qty, decision: 'PENDING' }
    });
    await tx.commit();
  });
  return { taskId, requestId, targetWarehouse, sourceWarehouse, sku, qty };
}

async function readStateTables() {
  const [warehouses, inventory, tasks, ledger] = await Promise.all([
    runSql('SELECT WarehouseID, Region, MaxCapacity FROM Warehouses ORDER BY WarehouseID'),
    runSql('SELECT WarehouseID, SKUID, AvailableQty, LockedQty, LastUpdated FROM Inventory ORDER BY WarehouseID, SKUID'),
    runSql('SELECT TaskID, ParentTaskID, AgentRole, Status, InputContext, ReasoningLog, ActionPayload, CreatedAt, UpdatedAt FROM Agent_Tasks ORDER BY UpdatedAt DESC LIMIT 80'),
    runSql('SELECT WarehouseID, SKUID, LedgerID, TaskID, ChangeType, ChangeQty, BalanceAfter, Timestamp FROM Inventory_Ledger ORDER BY Timestamp DESC LIMIT 80')
  ]);
  const recentRuns = recentRunsFromTasks(tasks);
  return {
    warehouses,
    inventory,
    tasks,
    ledger,
    agents: AGENTS,
    agentStatus: agentStatusFromTasks(tasks),
    recentRun: recentRuns[0]?.tasks || [],
    recentRuns,
    procurementHistory: procurementHistoryFromTasks(tasks)
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, projectId, instanceId, databaseId });
});

app.get('/api/state', async (_req, res) => {
  try {
    res.json(await readStateTables());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/admin/auth-check', async (_req, res) => {
  try {
    await runSql('SELECT 1 AS ok');
    const credentialPath = await resolveGeminiCredentialPath();
    res.json({ ok: true, credentialPath });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/admin/initialize', async (_req, res) => {
  try {
    const { projectId: initProjectId, instanceId: initInstanceId, databaseId: initDatabaseId } = _req.body || {};
    const handle = await initializeDemoData({ projectId: initProjectId, instanceId: initInstanceId, databaseId: initDatabaseId });
    res.json({
      ok: true,
      message: 'Database initialized.',
      projectId: handle.projectId,
      instanceId: handle.instanceId,
      databaseId: handle.databaseId
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/admin/clear-history', async (_req, res) => {
  try {
    assertDb();
    await database.runTransactionAsync(async tx => {
      await tx.runUpdate({ sql: 'DELETE FROM Inventory_Ledger WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM Agent_Tasks WHERE TRUE' });
      await tx.commit();
    });
    resetAgentRuntime();
    res.json({ ok: true, message: 'History cleared.' });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/agent-runtime', (req, res) => {
  try {
    const role = String(req.body?.role || '');
    const state = String(req.body?.state || '');
    if (!AGENTS[role]) throw new Error(`Unknown agent role: ${role}`);
    if (!['RUNNING', 'STOPPED'].includes(state)) throw new Error(`Invalid runtime state: ${state}`);
    agentRuntime[role] = state;
    res.json({ ok: true, role, state });
  } catch (error) {
    res.status(400).json({ ok: false, error: error.message });
  }
});

let adkAgentSourceCache = null;

async function loadAdkAgentSource() {
  if (adkAgentSourceCache !== null) return adkAgentSourceCache;
  const sourcePath = path.join(process.cwd(), 'adk_supply_agents', 'agent.py');
  adkAgentSourceCache = await readFile(sourcePath, 'utf8');
  return adkAgentSourceCache;
}

function extractAgentSection(source, role) {
  const markers = [
    ['PROCUREMENT', 'procurement_agent = Agent('],
    ['DISPATCH', 'dispatch_routing_agent = Agent('],
    ['SUPPLY_PLANNING', 'supply_planning_agent = Agent('],
    ['DEMAND_SENSING', 'root_agent = Agent(']
  ];
  const ordered = markers
    .map(([agentRole, marker]) => ({ agentRole, marker, index: source.indexOf(marker) }))
    .filter(item => item.index >= 0)
    .sort((a, b) => a.index - b.index);
  const current = ordered.find(item => item.agentRole === role);
  if (!current) return source;
  const next = ordered.find(item => item.index > current.index);
  return source.slice(current.index, next ? next.index : source.length).trimEnd();
}

app.get('/api/agent-code/:role', (req, res) => {
  const role = String(req.params.role || '').toUpperCase();
  if (!AGENTS[role]) return res.status(404).json({ ok: false, error: 'Unknown role.' });
  loadAdkAgentSource()
    .then(source => res.json({
      ok: true,
      role,
      name: AGENTS[role],
      file: 'adk_supply_agents/agent.py',
      code: extractAgentSection(source, role)
    }))
    .catch(error => res.status(500).json({ ok: false, error: error.message }));
});

app.get('/api/tools-code', async (_req, res) => {
  try {
    const file = 'adk_supply_agents/spanner_tools.py';
    const code = await readFile(path.join(process.cwd(), 'adk_supply_agents', 'spanner_tools.py'), 'utf8');
    res.json({ ok: true, role: 'TOOLS', name: 'Tools', file, code });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/procurement/:taskId/decision', async (req, res) => {
  try {
    assertDb();
    const taskId = String(req.params.taskId || '');
    const decision = String(req.body?.decision || '').toLowerCase();
    if (!['approve', 'reject'].includes(decision)) throw new Error('decision must be approve or reject.');
    const status = decision === 'approve' ? 'APPROVED' : 'REJECTED';
    const rows = await runSql(
      'SELECT InputContext, ActionPayload FROM Agent_Tasks WHERE TaskID=@taskId',
      { taskId }
    );
    if (!rows.length) throw new Error('Procurement task not found.');
    const input = parseJsonish(rows[0].InputContext);
    const payload = parseJsonish(rows[0].ActionPayload);
    await database.runTransactionAsync(async tx => {
      tx.update('Agent_Tasks', [{
        TaskID: taskId,
        Status: status,
        ReasoningLog: {
          steps: decision === 'approve'
            ? ['Purchase request approved by the operator.', 'Supply Planning is now waiting for inbound replenishment.']
            : ['Purchase request rejected by the operator.', 'Supply Planning stopped at the approval gate.']
        },
        ActionPayload: { ...payload, decision: status, decided_at: new Date().toISOString() },
        UpdatedAt: Spanner.COMMIT_TIMESTAMP
      }]);
      if (input.supplyTaskId) {
        tx.update('Agent_Tasks', [{
          TaskID: input.supplyTaskId,
          Status: decision === 'approve' ? 'WAITING_INBOUND' : 'REJECTED',
          UpdatedAt: Spanner.COMMIT_TIMESTAMP
        }]);
      }
      await tx.commit();
    });
    res.json({ ok: true, taskId, status });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/agent-chat', async (req, res) => {
  try {
    assertDb();
    if (agentRuntime.DEMAND_SENSING !== 'RUNNING') throw new Error('Root Agent is not running.');
    const message = String(req.body?.message || '').trim();
    const locale = String(req.body?.locale || 'zh').toLowerCase() === 'en' ? 'en' : 'zh';
    if (!message) return res.status(400).json({ error: 'message is required' });

    const runId = `RUN-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const demandTask = `TASK-DEM-${Date.now()}`;
    const planTask = `TASK-PLN-${Date.now()}`;
    const dispatchSkipTask = `TASK-DSP-${Date.now()}-SKIP`;

    const directTransfer = await parseTransferWithGemini(message);
    if (directTransfer) {
      await database.runTransactionAsync(async tx => {
        insertTask(tx, {
          TaskID: demandTask,
          AgentRole: 'DEMAND_SENSING',
          Status: 'COMPLETED',
          InputContext: { run_id: runId, user_message: message },
          ReasoningLog: { steps: ['Gemini parsed a direct inventory transfer request.'] },
          ActionPayload: { type: directTransfer.isConcurrent ? 'CONCURRENT_TRANSFER' : 'DIRECT_TRANSFER', ...directTransfer }
        });
        insertTask(tx, {
          TaskID: planTask,
          ParentTaskID: demandTask,
          AgentRole: 'SUPPLY_PLANNING',
          Status: 'COMPLETED',
          InputContext: { run_id: runId, user_message: message, ...directTransfer },
          ReasoningLog: { steps: ['Supply Planning accepted the direct route.', 'Routing to Dispatch Agent.'] },
          ActionPayload: { type: directTransfer.isConcurrent ? 'CONCURRENT_TRANSFER_PLAN' : 'TRANSFER', ...directTransfer }
        });
        await tx.commit();
      });

      const replicaCount = directTransfer.isConcurrent ? directTransfer.replicaCount : 1;
      setAgentRuntime('DISPATCH', 'RUNNING');
      const dispatchQty = directTransfer.qtyPerRequest || directTransfer.qty;
      const replicaTasks = Array.from({ length: replicaCount }, (_unused, index) => index + 1);
      let releaseGate;
      const startGate = new Promise(resolve => { releaseGate = resolve; });
      const resultsPromise = Promise.all(replicaTasks.map(async replicaIndex => {
        await startGate;
        try {
          const transfer = await transferInventory({
            parentTaskId: planTask,
            runId,
            sourceWarehouse: directTransfer.sourceWarehouse,
            targetWarehouse: directTransfer.targetWarehouse,
            sku: directTransfer.sku,
            qty: dispatchQty,
            reason: directTransfer.isConcurrent ? 'Concurrent direct transfer chat' : 'Direct transfer chat',
            replicaIndex: directTransfer.isConcurrent ? replicaIndex : null,
            replicaTotal: directTransfer.isConcurrent ? replicaCount : null
          });
          return { ok: true, transfer };
        } catch (error) {
          const failed = await recordDispatchFailure({
            parentTaskId: planTask,
            runId,
            sourceWarehouse: directTransfer.sourceWarehouse,
            targetWarehouse: directTransfer.targetWarehouse,
            sku: directTransfer.sku,
            qty: dispatchQty,
            error,
            replicaIndex: directTransfer.isConcurrent ? replicaIndex : null,
            replicaTotal: directTransfer.isConcurrent ? replicaCount : null
          });
          return { ok: false, ...failed };
        }
      }));
      releaseGate();
      const results = await resultsPromise;
      setAgentRuntime('DISPATCH', 'STOPPED');
      const successCount = results.filter(item => item.ok).length;
      const failCount = results.length - successCount;
      const firstTransfer = results.find(item => item.ok)?.transfer || null;
      const action = directTransfer.isConcurrent ? 'CONCURRENT_DIRECT_TRANSFER' : (successCount ? 'DIRECT_TRANSFER' : 'DISPATCH_FAILED');
      const rootReply = await synthesizeRootReplyWithGemini({
        locale,
        message,
        judgement: { is_transfer: true, ...directTransfer },
        action,
        outcome: { successCount, failCount, firstTransfer, dispatchResults: results },
        timeline: [
          { agent: 'Root Agent', status: 'COMPLETED', action: 'Gemini parsed the direct transfer command.' },
          { agent: 'Supply Planning Agent', status: 'COMPLETED', action: 'Prepared the dispatch route.' },
          { agent: 'Dispatch & Routing Agent', status: successCount ? 'COMPLETED' : 'FAILED', action: `${successCount} success, ${failCount} failed.` }
        ]
      });
      return res.json({ ok: true, runId, judgement: { is_transfer: true, ...directTransfer }, rootReply, action, transfer: firstTransfer, dispatchResults: results });
    }

    const judgement = await judgeDemandWithGemini(message, locale);
    const sku = judgement.affected_sku || 'SKU-DEHUM-X9';
    const targetWarehouse = judgement.affected_region || 'WH-SHA-01';
    const recommended = judgement.is_demand_surge ? recommendedQty(judgement) : 0;

    if (!judgement.is_demand_surge) {
      await database.runTransactionAsync(async tx => {
        insertTask(tx, {
          TaskID: demandTask,
          AgentRole: 'DEMAND_SENSING',
          Status: 'COMPLETED',
          InputContext: { run_id: runId, user_message: message },
          ReasoningLog: judgement,
          ActionPayload: { demand_surge: false }
        });
        await tx.commit();
      });
      const rootReply = await synthesizeRootReplyWithGemini({
        locale,
        message,
        judgement,
        action: 'DIRECT_REPLY',
        outcome: {
          summary: 'Root Agent answered directly because no transfer command or weather-driven supply-chain action was required.',
          capabilities: [
            'Answer questions about what the supply-chain agent can do.',
            'Detect weather-driven dehumidifier demand surges.',
            'Ask Supply Planning Agent to decide transfer or procurement.',
            'Call Dispatch & Routing Agent to transfer inventory in Spanner.',
            'Create Procurement Agent purchase requests that need manual approval.'
          ]
        },
        timeline: [
          { agent: 'Root Agent', status: 'COMPLETED', action: 'Answered the user directly without invoking downstream agents.' }
        ]
      });
      return res.json({ ok: true, runId, judgement, rootReply, action: 'DIRECT_REPLY' });
    }

    if (agentRuntime.SUPPLY_PLANNING === 'STOPPED') agentRuntime.SUPPLY_PLANNING = 'RUNNING';
    const { sourceWarehouse, sourceAvailable } = await selectBestSourceWarehouse(targetWarehouse, sku);
    const multiRegionImpact = detectMultiRegion(message, judgement);
    const needsProcurement = multiRegionImpact || !sourceWarehouse || sourceAvailable < recommended;

    if (needsProcurement) {
      const purchaseQty = Math.max(recommended - sourceAvailable, recommended);
      await database.runTransactionAsync(async tx => {
        insertTask(tx, {
          TaskID: demandTask,
          AgentRole: 'DEMAND_SENSING',
          Status: 'COMPLETED',
          InputContext: { run_id: runId, user_message: message },
          ReasoningLog: judgement,
          ActionPayload: { demand_surge: true, targetWarehouse, sku, recommended_replenishment: recommended }
        });
        insertTask(tx, {
          TaskID: planTask,
          ParentTaskID: demandTask,
          AgentRole: 'SUPPLY_PLANNING',
          Status: 'WAITING_APPROVAL',
          InputContext: { run_id: runId, targetWarehouse, sourceWarehouse, sku, deficit: recommended },
          ReasoningLog: { steps: ['Read global inventory from Spanner.', multiRegionImpact ? 'Detected multi-region pressure.' : `Source ${sourceWarehouse} has only ${sourceAvailable} units.`, 'Escalated to Procurement for approval.'] },
          ActionPayload: { type: 'PURCHASE', targetWarehouse, sourceWarehouse, sku, qty: purchaseQty }
        });
        await tx.commit();
      });
      const procurement = await createProcurementRequest({
        parentTaskId: planTask,
        supplyTaskId: planTask,
        runId,
        targetWarehouse,
        sourceWarehouse,
        sku,
        qty: purchaseQty,
        reason: multiRegionImpact ? 'Multi-region weather pressure.' : 'Internal source stock is insufficient.'
      });
      agentRuntime.SUPPLY_PLANNING = 'STOPPED';
      const rootReply = await synthesizeRootReplyWithGemini({
        locale,
        message,
        judgement,
        action: 'PROCUREMENT_PENDING_APPROVAL',
        outcome: { procurement, sourceAvailable, recommended, multiRegionImpact },
        timeline: [
          { agent: 'Root Agent', status: 'COMPLETED', action: 'Detected demand surge.' },
          { agent: 'Supply Planning Agent', status: 'WAITING_APPROVAL', action: 'Chose procurement instead of transfer.' },
          { agent: 'Procurement Agent', status: 'PENDING_APPROVAL', action: 'Created a purchase request awaiting manual approval.' }
        ]
      });
      return res.json({ ok: true, runId, judgement, rootReply, action: 'PROCUREMENT_PENDING_APPROVAL', procurement });
    }

    await database.runTransactionAsync(async tx => {
      insertTask(tx, {
        TaskID: demandTask,
        AgentRole: 'DEMAND_SENSING',
        Status: 'COMPLETED',
        InputContext: { run_id: runId, user_message: message },
        ReasoningLog: judgement,
        ActionPayload: { demand_surge: true, targetWarehouse, sku, recommended_replenishment: recommended }
      });
      insertTask(tx, {
        TaskID: planTask,
        ParentTaskID: demandTask,
        AgentRole: 'SUPPLY_PLANNING',
        Status: 'COMPLETED',
        InputContext: { run_id: runId, targetWarehouse, sourceWarehouse, sku, deficit: recommended },
        ReasoningLog: { steps: ['Read Spanner inventory.', `Selected source ${sourceWarehouse} with ${sourceAvailable} units.`, 'Selected internal transfer.'] },
        ActionPayload: { type: 'TRANSFER', sourceWarehouse, targetWarehouse, sku, qty: recommended }
      });
      await tx.commit();
    });
    agentRuntime.SUPPLY_PLANNING = 'STOPPED';
    setAgentRuntime('DISPATCH', 'RUNNING');
    let transfer;
    try {
      transfer = await transferInventory({ parentTaskId: planTask, runId, sourceWarehouse, targetWarehouse, sku, qty: recommended, reason: 'Demand sensing replenishment' });
    } finally {
      agentRuntime.DISPATCH = 'STOPPED';
    }
    const rootReply = await synthesizeRootReplyWithGemini({
      locale,
      message,
      judgement,
      action: 'TRANSFER',
      outcome: { transfer, recommended, sourceAvailable },
      timeline: [
        { agent: 'Root Agent', status: 'COMPLETED', action: 'Detected weather-driven demand surge.' },
        { agent: 'Supply Planning Agent', status: 'COMPLETED', action: 'Selected an internal transfer.' },
        { agent: 'Dispatch & Routing Agent', status: 'COMPLETED', action: 'Committed inventory transfer in Spanner.' }
      ]
    });
    return res.json({ ok: true, runId, judgement, rootReply, action: 'TRANSFER', transfer });
  } catch (error) {
    Object.keys(agentRuntime).forEach(role => {
      if (role !== 'DEMAND_SENSING' && agentRuntime[role] === 'RUNNING') agentRuntime[role] = 'STOPPED';
    });
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/demo/weather-shock', async (_req, res) => {
  try {
    await initializeDemoData();
    res.json({ ok: true, message: 'Demo data initialized. Use the chat to trigger agents.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Spanner multi-agent demo API listening on http://localhost:${port}`);
});
