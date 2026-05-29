import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  AlertTriangle,
  Boxes,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Code2,
  Database,
  GitBranch,
  Globe2,
  HelpCircle,
  KeyRound,
  Languages,
  Menu,
  MessageSquare,
  Moon,
  Play,
  RadioTower,
  RefreshCcw,
  Route,
  ShieldCheck,
  ShoppingCart,
  Send,
  Sun,
  Trash2,
  Wrench,
  X,
  Zap
} from 'lucide-react';
import './styles.css';

const API = import.meta.env.VITE_API_BASE || 'http://localhost:8080';

const copy = {
  zh: {
    title: 'Spanner 多智能体供应链控制台',
    subtitle: '真实 Spanner 底座 + 多智能体协同 + 数据库可观测性',
    refresh: '刷新',
    thought: 'Agentic Thought Stream',
    ledger: 'Spanner 实时账本沙盘',
    observability: '数据库可观测性',
    inventory: '库存水位',
    tasks: '任务状态',
    lineage: '决策血缘',
    warehouse: '仓库',
    sku: 'SKU',
    available: '可用',
    locked: '锁定',
    action: '动作',
    audit: '审计事件',
    procurementHistory: '采购请求历史',
    code: '代码',
    agentCode: 'ADK Agent 代码',
    empty: '暂无数据，先运行数据库初始化。',
    dbMissing: '后端未连接，请检查 .env 的 SPANNER_INSTANCE_ID。',
    updated: '最后刷新',
    ops: '演示控制',
    auth: '认证校验',
    init: '数据库初始化',
    theme: '风格切换',
    light: '浅色调',
    dark: '深色调',
    checking: '校验中',
    initializing: '初始化中',
    authOk: '认证通过，Spanner 可查询',
    authHelp: '如果认证失败，请在终端先运行：gcloud auth application-default login',
    initOk: '数据库已初始化',
    chat: '智能供应链智能体',
    chatPlaceholder: '例如：上海未来一周连续暴雨，空气湿度很高，除湿机可能会缺货吗？',
    ask: '发送',
    rootReply: 'Root Agent 反馈',
    agentState: 'Agent 面板',
    recentFlow: '多智能体思考链路',
    history: 'Agent 历史',
    clearHistory: '清空历史',
    spannerOps: 'Spanner 调用细节',
    input: '输入',
    thinking: '思考',
    output: '输出',
    idle: '空闲',
    triggeredBy: '触发自本次对话',
    running: '运行',
    stopped: '停止',
    rootThinking: 'Root Agent 正在分析输入，判断是否需要调度其他 Agent。'
  },
  en: {
    title: 'Spanner Multi-Agent Supply Console',
    subtitle: 'Real Spanner ledger + simulated agent orchestration + database observability',
    refresh: 'Refresh',
    thought: 'Agentic Thought Stream',
    ledger: 'Spanner Live Ledger Sandbox',
    observability: 'Database Observability',
    inventory: 'Inventory Levels',
    tasks: 'Task State',
    lineage: 'Decision Lineage',
    warehouse: 'Warehouse',
    sku: 'SKU',
    available: 'Available',
    locked: 'Locked',
    action: 'Action',
    audit: 'Audit Event',
    procurementHistory: 'Procurement Request History',
    code: 'Code',
    agentCode: 'ADK Agent Code',
    empty: 'No data yet. Initialize the database first.',
    dbMissing: 'Backend is not connected. Check SPANNER_INSTANCE_ID in .env.',
    updated: 'Updated',
    ops: 'Demo Controls',
    auth: 'Auth Check',
    init: 'Initialize DB',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    checking: 'Checking',
    initializing: 'Initializing',
    authOk: 'Auth OK, Spanner query succeeded',
    authHelp: 'If auth fails, run: gcloud auth application-default login',
    initOk: 'Database initialized',
    chat: 'Smart Supply Chain Agent',
    chatPlaceholder: 'Example: Shanghai will have a week of heavy rain and high humidity. Will dehumidifier demand spike?',
    ask: 'Send',
    rootReply: 'Root Agent Reply',
    agentState: 'Agent Panel',
    recentFlow: 'Multi-Agent Thought Chain',
    history: 'Agent History',
    clearHistory: 'Clear History',
    spannerOps: 'Spanner Calls',
    input: 'Input',
    thinking: 'Thinking',
    output: 'Output',
    idle: 'Idle',
    triggeredBy: 'Triggered by latest chat',
    running: 'Running',
    stopped: 'Stopped',
    rootThinking: 'Root Agent is analyzing the input and deciding whether other agents are needed.'
  }
};

const agentMeta = {
  DEMAND_SENSING: { icon: RadioTower, color: 'cyan' },
  SUPPLY_PLANNING: { icon: BrainCircuit, color: 'purple' },
  DISPATCH: { icon: Route, color: 'green' },
  PROCUREMENT: { icon: ShoppingCart, color: 'orange' }
};

const codeTabs = ['DEMAND_SENSING', 'SUPPLY_PLANNING', 'DISPATCH', 'PROCUREMENT', 'TOOLS'];

function safeJson(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function n(value) {
  return Number(value || 0).toLocaleString();
}

function App() {
  const [lang, setLang] = useState('zh');
  const [theme, setTheme] = useState(() => window.localStorage.getItem('theme') || 'dark');
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [replayStep, setReplayStep] = useState(null);
  const [optimisticRun, setOptimisticRun] = useState(null);
  const [preReplayData, setPreReplayData] = useState(null);
  const [replayingRunId, setReplayingRunId] = useState('');
  const [selectedRunId, setSelectedRunId] = useState('');
  const [selectedGraphTaskId, setSelectedGraphTaskId] = useState('');
  const [showTaskDetail, setShowTaskDetail] = useState(false);
  const [selectedAuditLedger, setSelectedAuditLedger] = useState(null);
  const [observabilityPage, setObservabilityPage] = useState(1);
  const [activeDataTab, setActiveDataTab] = useState('ledger');
  const [codeModal, setCodeModal] = useState(null);
  const [initModal, setInitModal] = useState(false);
  const [initForm, setInitForm] = useState({ projectId: '', instanceId: '', databaseId: '' });
  const [data, setData] = useState({ warehouses: [], inventory: [], tasks: [], ledger: [], agents: {} });
  const [health, setHealth] = useState({ projectId: '', instanceId: '', databaseId: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rootReply, setRootReply] = useState('');
  const pendingRootReplyRef = useRef('');
  const pendingNoticeRef = useRef('');
  const replayTimersRef = useRef([]);
  const [busy, setBusy] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const t = copy[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('theme', theme);
  }, [theme]);

  async function load() {
    try {
      const [stateRes, healthRes] = await Promise.all([
        fetch(`${API}/api/state`),
        fetch(`${API}/api/health`)
      ]);
      const [stateBody, healthBody] = await Promise.all([stateRes.json(), healthRes.json()]);
      if (!stateRes.ok) throw new Error(stateBody.error || 'Failed to load state.');
      if (!healthRes.ok) throw new Error(healthBody.error || 'Failed to load health.');
      setData(stateBody);
      setHealth(healthBody);
      setInitForm({
        projectId: healthBody.projectId || '',
        instanceId: healthBody.instanceId || '',
        databaseId: healthBody.databaseId || ''
      });
      setError('');
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message);
    }
  }

  async function trigger(path, name) {
    setBusy(name);
    setNotice('');
    try {
      const res = await fetch(`${API}${path}`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Demo action failed.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function adminAction(path, name, payload = null) {
    setBusy(name);
    setNotice('');
    try {
      const res = await fetch(`${API}${path}`, {
        method: name === 'auth' ? 'GET' : 'POST',
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined
      });
      const body = await res.json();
      if (!res.ok || body.ok === false) throw new Error(body.error || 'Operation failed.');
      setNotice(
        name === 'auth'
          ? `${t.authOk}${body.credentialPath ? ` (${body.credentialPath})` : ''}`
          : name === 'clear'
            ? t.clearOk || 'History cleared'
            : t.initOk
      );
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function updateRuntime(role, state) {
    try {
      const res = await fetch(`${API}/api/agent-runtime`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, state })
      });
      const body = await res.json();
      if (!res.ok || body.ok === false) throw new Error(body.error || 'Runtime update failed.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function decideProcurement(taskId, decision) {
    setBusy(`procurement-${decision}`);
    setNotice('');
    try {
      const res = await fetch(`${API}/api/procurement/${taskId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision })
      });
      const body = await res.json();
      if (!res.ok || body.ok === false) throw new Error(body.error || 'Procurement decision failed.');
      setNotice(decision === 'approve' ? 'Procurement approved.' : 'Procurement rejected.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function openAgentCode(role = 'DEMAND_SENSING') {
    try {
      const res = await fetch(role === 'TOOLS' ? `${API}/api/tools-code` : `${API}/api/agent-code/${role}`);
      const body = await res.json();
      if (!res.ok || body.ok === false) throw new Error(body.error || 'Failed to load agent code.');
      setCodeModal(body);
    } catch (err) {
      setError(err.message);
    }
  }

  async function askDemandAgent(event) {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message) return;
    setPreReplayData(data);
    const now = new Date().toISOString();
    setOptimisticRun([{
      TaskID: `LOCAL-ROOT-${Date.now()}`,
      AgentRole: 'DEMAND_SENSING',
      Status: 'RUNNING',
      CreatedAt: now,
      UpdatedAt: now,
      Order: 1,
      ReasoningLog: { steps: [t.rootThinking, message] },
      ActionPayload: { user_message: message }
    }]);
    setBusy('chat');
    setNotice('');
    setRootReply('');
    try {
      const res = await fetch(`${API}/api/agent-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, locale: lang })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Demand sensing failed.');
      setChatInput('');
      pendingRootReplyRef.current = body.rootReply || body.judgement?.rationale || '';
      pendingNoticeRef.current = body.rootReply ? t.triggeredBy : (body.judgement?.rationale || t.triggeredBy);
      setRootReply('');
      setNotice('');
      await load();
      setOptimisticRun(null);
      if (body.runId) {
        setSelectedRunId(body.runId);
        setReplayingRunId(body.runId);
        setReplayStep(0);
      }
    } catch (err) {
      setError(err.message);
      setOptimisticRun(null);
      setPreReplayData(null);
      setReplayingRunId('');
    } finally {
      setBusy('');
    }
  }

  useEffect(() => {
    load();
    const id = window.setInterval(load, 2500);
    return () => window.clearInterval(id);
  }, []);

  const activeRun = useMemo(() => {
    const selected = selectedRunId
      ? (data.recentRuns || []).find(run => run.runId === selectedRunId)?.tasks
      : null;
    const source = optimisticRun || selected || data.recentRun || [];
    return source
      .filter(task => !['SKIPPED'].includes(task.Status))
      .map((task, index) => ({ ...task, Order: index + 1 }));
  }, [data.recentRun, data.recentRuns, optimisticRun, selectedRunId]);

  useEffect(() => {
    if (!activeRun.length) {
      setSelectedGraphTaskId('');
      return;
    }
    if (!activeRun.some(task => task.TaskID === selectedGraphTaskId)) {
      setSelectedGraphTaskId(activeRun[0].TaskID);
    }
  }, [activeRun, selectedGraphTaskId]);

  const dispatchStep = activeRun.findIndex(task => task.AgentRole === 'DISPATCH');
  const hideCurrentRunEffects = !!preReplayData
    && !!replayingRunId
    && dispatchStep >= 0
    && (replayStep === null || replayStep < dispatchStep);
  const displayData = hideCurrentRunEffects ? preReplayData : data;
  const displayTasks = displayData.tasks || [];
  const displayLedger = displayData.ledger || [];
  const displayInventory = displayData.inventory || [];
  const activeRunIds = new Set(activeRun.map(task => task.TaskID));
  const activeLedger = displayLedger.filter(row => activeRunIds.has(row.TaskID));
  const observabilityPageSize = 10;
  const observabilityPageCount = Math.max(1, Math.ceil(displayLedger.length / observabilityPageSize));
  const observabilityRows = displayLedger.slice(
    (observabilityPage - 1) * observabilityPageSize,
    observabilityPage * observabilityPageSize
  );

  const inventoryByWarehouse = useMemo(() => {
    return (displayData.warehouses || []).map(warehouse => {
      const rows = displayInventory.filter(item => item.WarehouseID === warehouse.WarehouseID);
      return { ...warehouse, rows };
    });
  }, [displayData.warehouses, displayInventory]);

  const skuMaxQty = useMemo(() => {
    return displayInventory.reduce((acc, row) => {
      const qty = Number(row.AvailableQty || 0);
      acc[row.SKUID] = Math.max(acc[row.SKUID] || 0, qty);
      return acc;
    }, {});
  }, [displayInventory]);

  const selectedGraphTask = activeRun.find(task => task.TaskID === selectedGraphTaskId) || activeRun[0];
  const displayAgentStatus = useMemo(() => {
    const roleNames = {
      DEMAND_SENSING: 'Root Agent',
      SUPPLY_PLANNING: 'Supply Planning Agent',
      DISPATCH: 'Dispatch & Routing Agent',
      PROCUREMENT: 'Procurement Agent'
    };
    const roles = Object.keys(agentMeta);
    if (replayStep !== null && activeRun.length) {
      const currentTask = activeRun[Math.min(replayStep, activeRun.length - 1)];
      return roles.map(role => {
        const roleTask = activeRun.find(task => task.AgentRole === role);
        const isCurrent = currentTask?.AgentRole === role;
        return {
          role,
          name: roleNames[role] || role,
          runtime: isCurrent ? 'RUNNING' : 'STOPPED',
          status: isCurrent ? 'RUNNING' : 'STOPPED',
          taskId: roleTask?.TaskID || null,
          updatedAt: roleTask?.UpdatedAt || null,
          summary: roleTask ? safeJson(roleTask.ReasoningLog) : null
        };
      });
    }
    const backend = data.agentStatus || [];
    return roles.map(role => {
      const item = backend.find(entry => entry.role === role);
      if (item) return { ...item, name: roleNames[role] || item.name };
      return {
        role,
        name: roleNames[role] || role,
        runtime: role === 'DEMAND_SENSING' ? 'RUNNING' : 'STOPPED',
        status: 'IDLE',
        taskId: null,
        updatedAt: null,
        summary: null
      };
    });
  }, [activeRun, data.agentStatus, replayStep]);

  function replayFlow() {
    if (!activeRun.length) return;
    replayTimersRef.current.forEach(timer => window.clearTimeout(timer));
    replayTimersRef.current = [];
    const dispatchIndexes = activeRun
      .map((task, index) => task.AgentRole === 'DISPATCH' ? index : -1)
      .filter(index => index >= 0);
    const sequence = dispatchIndexes.length > 1
      ? activeRun.map((_, index) => index).filter(index => activeRun[index].AgentRole !== 'DISPATCH' || index === dispatchIndexes[0])
      : activeRun.map((_, index) => index);
    setReplayStep(sequence[0] ?? 0);
    sequence.forEach((step, index) => {
      const timer = window.setTimeout(() => setReplayStep(step), index * 1200);
      replayTimersRef.current.push(timer);
    });
    const finishTimer = window.setTimeout(() => {
      setReplayStep(null);
      setPreReplayData(null);
      setReplayingRunId('');
      if (pendingRootReplyRef.current) {
        setRootReply(pendingRootReplyRef.current);
      }
      if (pendingNoticeRef.current) {
        setNotice(pendingNoticeRef.current);
      }
      pendingRootReplyRef.current = '';
      pendingNoticeRef.current = '';
    }, sequence.length * 1200 + 900);
    replayTimersRef.current.push(finishTimer);
  }

  function openInitModal() {
    setInitForm({
      projectId: health.projectId || 'daniel-472603',
      instanceId: health.instanceId || '',
      databaseId: health.databaseId || 'multiagent'
    });
    setInitModal(true);
  }

  useEffect(() => {
    if (!replayingRunId || !activeRun.length) return undefined;
    replayFlow();
    return () => {
      replayTimersRef.current.forEach(timer => window.clearTimeout(timer));
      replayTimersRef.current = [];
    };
  }, [replayingRunId]);

  useEffect(() => {
    setObservabilityPage(page => Math.min(page, observabilityPageCount));
  }, [displayLedger.length, observabilityPageCount]);

  useEffect(() => {
    if (activeDataTab === 'observability') setObservabilityPage(1);
  }, [activeDataTab]);

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <Database size={24} />
          <div>
            <h1>{t.title}</h1>
            <p>{t.subtitle}</p>
          </div>
        </div>
        <div className="toolbar">
          <button className="ghost" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>
            <Languages size={16} />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button className="ghost" onClick={load}>
            <RefreshCcw size={16} />
            {t.refresh}
          </button>
        </div>
      </header>

      {(error || notice) && (
        <section className={error ? 'alert' : 'notice'}>
          {error ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{error ? (error.includes('SPANNER_INSTANCE_ID') ? t.dbMissing : error) : notice}</span>
        </section>
      )}

      <section className="main-grid">
        <Panel title={t.chat} icon={MessageSquare} className="span-5">
          <form className="chat-box" onSubmit={askDemandAgent}>
            <textarea
              value={chatInput}
              onChange={event => setChatInput(event.target.value)}
              placeholder={t.chatPlaceholder}
              rows={5}
            />
            <button className="primary" disabled={busy === 'chat' || !chatInput.trim()}>
              <Send size={16} />
              {busy === 'chat' ? 'Gemini...' : t.ask}
            </button>
          </form>
          {rootReply && (
            <div className="root-reply">
              <div className="root-reply-title">{t.rootReply}</div>
              <p>{rootReply}</p>
            </div>
          )}
        </Panel>

        <Panel
          title={t.agentState}
          icon={Activity}
          className="span-7"
          action={(
            <button className="ghost icon-button" onClick={() => openAgentCode()} title={t.agentCode} aria-label={t.agentCode}>
              <Code2 size={16} />
            </button>
          )}
        >
          <AgentStatusGrid statuses={displayAgentStatus} labels={t} />
        </Panel>

        <Panel title={t.recentFlow} icon={Clock3} className="span-12">
          <OrchestrationFlow
            run={activeRun}
            runs={data.recentRuns || []}
            selectedRunId={selectedRunId}
            onSelectRun={setSelectedRunId}
            selectedTaskId={selectedGraphTaskId}
            onSelectTask={taskId => {
              setSelectedGraphTaskId(taskId);
              setShowTaskDetail(true);
            }}
            onDecision={decideProcurement}
            onClearHistory={() => {
              if (window.confirm(lang === 'zh' ? '确定要清空 Agent 历史吗？' : 'Clear Agent History?')) {
                adminAction('/api/admin/clear-history', 'clear');
              }
            }}
            empty={t.empty}
            replayStep={replayStep}
            onReplay={replayFlow}
            labels={t}
          />
        </Panel>

        <Panel title={activeDataTab === 'ledger' ? t.ledger : activeDataTab === 'observability' ? t.observability : t.procurementHistory} icon={activeDataTab === 'ledger' ? Database : activeDataTab === 'observability' ? GitBranch : ShoppingCart} className="span-12">
          <div className="tab-bar">
            <button className={activeDataTab === 'ledger' ? 'active' : ''} onClick={() => setActiveDataTab('ledger')}><Database size={16} />{t.ledger}</button>
            <button className={activeDataTab === 'observability' ? 'active' : ''} onClick={() => setActiveDataTab('observability')}><GitBranch size={16} />{t.observability}</button>
            <button className={activeDataTab === 'procurement' ? 'active' : ''} onClick={() => setActiveDataTab('procurement')}><ShoppingCart size={16} />{t.procurementHistory}</button>
          </div>
          {activeDataTab === 'ledger' && (
            <div className="warehouse-grid">
              {inventoryByWarehouse.map(warehouse => (
                <div className="warehouse" key={warehouse.WarehouseID}>
                  <div className="warehouse-head">
                    <strong>{warehouse.Region}</strong>
                    <span>{warehouse.WarehouseID}</span>
                  </div>
                  <div className="inv-list">
                    {warehouse.rows.map(row => (
                      <InventoryRow
                        key={`${row.WarehouseID}-${row.SKUID}`}
                        row={row}
                        maxQty={skuMaxQty[row.SKUID] || Number(row.AvailableQty || 1)}
                        ledger={activeLedger}
                        tasks={displayTasks}
                        lockedLabel={t.locked}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {activeDataTab === 'observability' && (
            <div className="observability">
              <div className="ledger-table">
                <div className="table-head">
                  <span>{t.warehouse}</span>
                  <span>{t.sku}</span>
                  <span>{t.action}</span>
                  <span>{t.available}</span>
                  <span>{t.tasks}</span>
                </div>
                {observabilityRows.map(row => (
                  <button className="table-row table-row-button" key={row.LedgerID} onClick={() => setSelectedAuditLedger(row)}>
                    <span>{row.WarehouseID}</span>
                    <span>{row.SKUID}</span>
                    <span className={Number(row.ChangeQty) > 0 ? 'pos' : 'neg'}>{row.ChangeType} {Number(row.ChangeQty) > 0 ? '+' : ''}{n(row.ChangeQty)}</span>
                    <span>{n(row.BalanceAfter)}</span>
                    <span>{row.TaskID}</span>
                  </button>
                ))}
                {displayLedger.length === 0 && <Empty text={t.empty} />}
              </div>
              {displayLedger.length > observabilityPageSize && (
                <div className="pager">
                  <button type="button" className="ghost" onClick={() => setObservabilityPage(page => Math.max(1, page - 1))} disabled={observabilityPage === 1}>
                    Prev
                  </button>
                  <span>{observabilityPage} / {observabilityPageCount}</span>
                  <button type="button" className="ghost" onClick={() => setObservabilityPage(page => Math.min(observabilityPageCount, page + 1))} disabled={observabilityPage === observabilityPageCount}>
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
          {activeDataTab === 'procurement' && (
            <ProcurementHistory rows={data.procurementHistory || []} empty={t.empty} />
          )}
        </Panel>
      </section>

      {showTaskDetail && selectedGraphTask && (
        <div className="modal-backdrop" role="presentation" onClick={() => setShowTaskDetail(false)}>
          <section className="task-modal task-detail-modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <div className="task-modal-head">
              <div>
                <strong>{selectedGraphTask.AgentRole}</strong>
                <span>{new Date(selectedGraphTask.CreatedAt).toLocaleTimeString()}</span>
              </div>
              <button className="ghost icon-button" onClick={() => setShowTaskDetail(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <SelectedTaskDetail task={selectedGraphTask} labels={t} onDecision={decideProcurement} busy={busy} />
          </section>
        </div>
      )}

      {codeModal && (
        <div className="modal-backdrop" role="presentation" onClick={() => setCodeModal(null)}>
          <section className="code-modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <div className="code-modal-head">
              <div>
                <strong>{t.agentCode}</strong>
                <span>{codeModal.name} · {codeModal.file}</span>
              </div>
              <button className="ghost icon-button" onClick={() => setCodeModal(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="code-modal-tabs">
              {codeTabs.map(role => (
                <button
                  key={role}
                  className={`code-modal-tab ${codeModal.role === role ? 'active' : ''}`}
                  onClick={() => openAgentCode(role)}
                >
                  {role === 'DEMAND_SENSING' ? 'Root Agent' : role === 'TOOLS' ? 'Tools' : role.replace('_', ' ')}
                </button>
              ))}
            </div>
            <pre>{codeModal.code}</pre>
          </section>
        </div>
      )}

      {selectedAuditLedger && (
        <div className="modal-backdrop" role="presentation" onClick={() => setSelectedAuditLedger(null)}>
          <section className="task-modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <div className="task-modal-head">
              <div>
                <strong>{t.lineage}</strong>
                <span>{selectedAuditLedger.LedgerID}</span>
              </div>
              <button className="ghost icon-button" onClick={() => setSelectedAuditLedger(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <AuditLineage ledger={selectedAuditLedger} tasks={displayTasks} labels={t} />
          </section>
        </div>
      )}

      {initModal && (
        <div className="modal-backdrop" role="presentation" onClick={() => setInitModal(false)}>
          <section className="init-modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <div className="task-modal-head">
              <div>
                <strong>{t.init}</strong>
                <span>{(initForm.projectId || health.projectId || 'daniel-472603')} / {(initForm.instanceId || health.instanceId || '')} / {(initForm.databaseId || health.databaseId || 'multiagent')}</span>
              </div>
              <button className="ghost icon-button" onClick={() => setInitModal(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <form
              className="init-form"
              onSubmit={event => {
                event.preventDefault();
                adminAction('/api/admin/initialize', 'init', initForm);
                setInitModal(false);
              }}
            >
              <label>
                <span>Project ID</span>
                <input value={initForm.projectId} onChange={event => setInitForm(form => ({ ...form, projectId: event.target.value }))} placeholder="daniel-472603" />
              </label>
              <label>
                <span>Spanner Instance ID</span>
                <input value={initForm.instanceId} onChange={event => setInitForm(form => ({ ...form, instanceId: event.target.value }))} placeholder="danielspanner" />
              </label>
              <label>
                <span>Database ID</span>
                <input value={initForm.databaseId} onChange={event => setInitForm(form => ({ ...form, databaseId: event.target.value }))} placeholder="multiagent" />
              </label>
              <div className="init-actions">
                <button type="button" className="ghost" onClick={() => setInitModal(false)}>Cancel</button>
                <button type="submit" className="primary" disabled={busy === 'init'}>{busy === 'init' ? t.initializing : t.init}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <div className="control-dock">
        {menuOpen && (
          <div className="control-menu">
            <div className="control-title-row">
              <div className="control-title">{t.ops}</div>
              <div className="control-help-wrap">
                <button className="ghost icon-button control-help-button" aria-label={t.authHelp}>
                  <HelpCircle size={14} />
                </button>
                <div className="control-help-popover">{t.authHelp}</div>
              </div>
            </div>
            <button onClick={() => adminAction('/api/admin/auth-check', 'auth')} disabled={!!busy}>
              <KeyRound size={16} />
              {busy === 'auth' ? t.checking : t.auth}
            </button>
            <button onClick={openInitModal} disabled={!!busy}>
              <Wrench size={16} />
              {t.init}
            </button>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              {t.theme}: {theme === 'dark' ? t.light : t.dark}
            </button>
          </div>
        )}
        <button className="dock-button" onClick={() => setMenuOpen(open => !open)} aria-label={t.ops}>
          <Menu size={20} />
        </button>
      </div>
    </main>
  );
}

function AgentStatusGrid({ statuses, labels }) {
  const rows = Object.keys(agentMeta).map(role => {
    const item = statuses.find(entry => entry.role === role);
    if (!item) {
      return {
        role,
        name: role === 'DEMAND_SENSING' ? 'Root Agent' : role,
        runtime: role === 'DEMAND_SENSING' ? 'RUNNING' : 'STOPPED',
        status: 'IDLE'
      };
    }
    return {
      ...item,
      name: role === 'DEMAND_SENSING' ? 'Root Agent' : item.name
    };
  });
  const stateLabels = {
    RUNNING: labels.running,
    STOPPED: labels.stopped
  };

  return (
    <div className="agent-status-grid">
      {rows.map(item => {
        const meta = agentMeta[item.role] || { icon: Activity, color: 'gray' };
        const Icon = meta.icon;
        const runtime = item.runtime || (item.role === 'DEMAND_SENSING' ? 'RUNNING' : 'STOPPED');
        return (
          <div className={`agent-status ${meta.color}`} key={item.role}>
            <Icon size={18} />
            <div>
              <div className="agent-status-head">
                <strong>{item.name}</strong>
              </div>
              <div className="runtime-lights" aria-label={`${item.name} runtime`}>
                {['RUNNING', 'STOPPED'].map(state => (
                  <span className={`runtime-light ${state.toLowerCase()} ${runtime === state ? 'active' : ''}`} title={stateLabels[state]} key={state}>
                    <i />
                    {stateLabels[state]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function OrchestrationFlow({ run, runs, selectedRunId, onSelectRun, selectedTaskId, onSelectTask, onDecision, onClearHistory, empty, replayStep, onReplay, labels }) {
  if (!run.length) return <Empty text={empty} />;
  const itemRefs = useRef([]);
  const dispatchTasks = run.filter(task => task.AgentRole === 'DISPATCH' && task.Status !== 'SKIPPED');
  const concurrentDispatch = dispatchTasks.length > 1;
  const spineTasks = concurrentDispatch ? run.filter(task => task.AgentRole !== 'DISPATCH' || task.Status === 'SKIPPED') : run;
  const firstDispatchIndex = run.findIndex(task => task.AgentRole === 'DISPATCH' && task.Status !== 'SKIPPED');
  const visualRun = !concurrentDispatch && replayStep !== null
    ? run.slice(0, Math.min(run.length, replayStep + 1))
    : run;
  const isReplayActive = task => {
    const index = run.findIndex(item => item.TaskID === task.TaskID);
    return replayStep === index || (concurrentDispatch && replayStep === firstDispatchIndex && task.AgentRole === 'DISPATCH' && task.Status !== 'SKIPPED');
  };

  useEffect(() => {
    if (replayStep === null) return;
    itemRefs.current[replayStep]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [replayStep]);

  return (
    <div className="flow-replay">
      <div className="run-history">
        <div className="flow-column-head">
          <strong>{labels.history}</strong>
          <button className="ghost icon-button" onClick={onClearHistory} title={labels.clearHistory} aria-label={labels.clearHistory}>
            <Trash2 size={14} />
          </button>
        </div>
        {(runs || []).slice(0, 5).map((item, index) => (
          <button
            className={`run-pill ${selectedRunId === item.runId || (!selectedRunId && index === 0) ? 'active' : ''}`}
            key={item.runId}
            onClick={() => onSelectRun(item.runId)}
          >
            <span>{index + 1}</span>
            <strong>{new Date(item.updatedAtText).toLocaleTimeString()}</strong>
            <small>{String(item.title || item.runId).slice(0, 56)}</small>
          </button>
        ))}
      </div>
      <div className={`agent-graph ${concurrentDispatch ? 'concurrent' : ''}`}>
        {concurrentDispatch ? (
          <div className="graph-fanout">
            <div className="graph-spine">
              {spineTasks.map((task, index) => (
                <React.Fragment key={task.TaskID}>
                  <GraphNode task={task} active={isReplayActive(task)} selected={selectedTaskId === task.TaskID} onClick={() => onSelectTask(task.TaskID)} onDecision={onDecision} labels={labels} />
                  {index < spineTasks.length - 1 && <span className="chain-arrow" />}
                </React.Fragment>
              ))}
              {spineTasks.length > 0 && <span className="chain-arrow fanout-down-arrow" />}
              <div className="fanout-label">
                <span>{dispatchTasks.length} dispatch_agent replicas</span>
              </div>
            </div>
            <div className="fanout-rays" aria-hidden="true">
              {dispatchTasks.map((task, index) => {
                const midpoint = (dispatchTasks.length - 1) / 2;
                const angle = (index - midpoint) * 7;
                return (
                  <span
                    className="fanout-ray"
                    key={`${task.TaskID}-ray`}
                    style={{ transform: `rotate(${angle}deg)` }}
                  />
                );
              })}
            </div>
            <div className="dispatch-grid">
              {dispatchTasks.map(task => (
                <div className="dispatch-branch" key={task.TaskID}>
                  <GraphNode
                    task={task}
                    compact
                    active={isReplayActive(task)}
                    selected={selectedTaskId === task.TaskID}
                    onClick={() => onSelectTask(task.TaskID)}
                    onDecision={onDecision}
                    labels={labels}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="graph-chain">
            {visualRun.map((task, index) => (
              <React.Fragment key={task.TaskID}>
                <GraphNode
                  task={task}
                  active={replayStep === index}
                  selected={selectedTaskId === task.TaskID}
                  onClick={() => onSelectTask(task.TaskID)}
                  onDecision={onDecision}
                  labels={labels}
                  statusOverride={replayStep === null || concurrentDispatch
                    ? null
                    : index < replayStep
                      ? 'COMPLETED'
                      : index === replayStep
                        ? 'RUNNING'
                        : task.Status}
                />
                {index < visualRun.length - 1 && <span className="chain-arrow" />}
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
      <div className="replay-panel">
        <button className="primary replay-button" onClick={onReplay}>
          <Play size={16} />
          Replay
        </button>
        <div className="replay-list">
          {run.map((task, index) => (
            <ReplayItem
              key={task.TaskID}
              task={task}
              active={isReplayActive(task)}
              itemRef={node => {
                itemRefs.current[index] = node;
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function GraphNode({ task, active, selected, onClick, onDecision, labels, compact = false, statusOverride = null }) {
  const meta = agentMeta[task.AgentRole] || { icon: Activity, color: 'gray' };
  const Icon = meta.icon;
  const label = task.AgentRole === 'DEMAND_SENSING' ? 'root_agent' : `${task.AgentRole.toLowerCase()}_agent`;
  const input = safeJson(task.InputContext);
  const replicaSuffix = input?.replica_index ? ` #${input.replica_index}/${input.replica_total || '?'}` : '';
  const timeLabel = new Date(task.CreatedAt).toLocaleTimeString();
  const english = labels?.running === 'Running';
  const statusMap = english
    ? {
        WAITING_APPROVAL: 'Waiting approval',
        PENDING_APPROVAL: 'Waiting approval',
        WAITING_INBOUND: 'Waiting inbound',
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
        COMPLETED: 'Completed',
        FAILED: 'Failed',
        RUNNING: 'Running'
      }
    : {
        WAITING_APPROVAL: '等待批复',
        PENDING_APPROVAL: '等待批复',
        WAITING_INBOUND: '等待采购入库',
        APPROVED: '已批准',
        REJECTED: '已拒绝',
        COMPLETED: '已完成',
        FAILED: '失败',
        RUNNING: '运行中'
      };
  const statusValue = statusOverride || task.Status;
  const statusText = statusMap[String(statusValue || '').toUpperCase()] || statusValue;
  const canDecide = task.AgentRole === 'PROCUREMENT' && task.Status === 'PENDING_APPROVAL' && typeof onDecision === 'function';
  return (
    <div
      role="button"
      tabIndex={0}
      className={`graph-node graph-button ${meta.color} ${String(statusValue || '').toLowerCase()} ${active ? 'active' : ''} ${selected ? 'selected' : ''} ${compact ? 'compact' : ''}`}
      onClick={onClick}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick?.();
        }
      }}
    >
      <span className="graph-index">{task.Order}</span>
      <Icon size={18} />
      <div className="graph-node-body">
        <div className="graph-node-head">
          <strong>{label}{replicaSuffix}</strong>
          <span className="graph-status-pill">{statusText}</span>
        </div>
        <small>{compact || replicaSuffix ? `${timeLabel} / ${task.Status}` : timeLabel}</small>
        {canDecide && (
          <div className="graph-inline-actions" onClick={event => event.stopPropagation()}>
            <button type="button" className="graph-inline-approve" onClick={() => onDecision(task.TaskID, 'approve')} aria-label="Approve" title="Approve">
              <CheckCircle2 size={14} />
            </button>
            <button type="button" className="graph-inline-reject" onClick={() => onDecision(task.TaskID, 'reject')} aria-label="Reject" title="Reject">
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SelectedTaskDetail({ task, labels, onDecision, busy }) {
  const input = safeJson(task.InputContext);
  const reasoning = safeJson(task.ReasoningLog);
  const payload = safeJson(task.ActionPayload);
  const steps = Array.isArray(reasoning?.steps)
    ? reasoning.steps
    : reasoning?.thought_process
      ? reasoning.thought_process
      : reasoning?.rationale
        ? [reasoning.rationale]
        : [];
  const spannerOps = spannerOperationsForTask(task, input, payload);
  const procurementTaskId = task.AgentRole === 'SUPPLY_PLANNING'
    ? payload?.procurementTaskId || null
    : task.AgentRole === 'PROCUREMENT'
      ? task.TaskID
      : null;
  const needsApproval = (task.AgentRole === 'SUPPLY_PLANNING' && task.Status === 'WAITING_APPROVAL')
    || (task.AgentRole === 'PROCUREMENT' && task.Status === 'PENDING_APPROVAL');
  return (
    <div className="task-detail">
      <div className="task-detail-head">
        <div>
          <strong>{task.AgentRole}</strong>
          <span>{new Date(task.CreatedAt).toLocaleTimeString()}</span>
        </div>
        <span className={`badge ${String(task.Status).toLowerCase()}`}>{task.Status}</span>
      </div>
      {needsApproval && (
        <div className="approval-card">
          <div>
            <strong>Manual approval required</strong>
            <p>{task.AgentRole === 'SUPPLY_PLANNING'
              ? 'Supply Planning has escalated a procurement request and is waiting for your decision.'
              : 'Procurement is waiting for your decision before it can issue the purchase request.'}</p>
          </div>
          <div className="approval-actions">
            <button type="button" className="primary" disabled={!onDecision || !procurementTaskId || busy === 'procurement-approve'} onClick={() => onDecision(procurementTaskId, 'approve')}>
              <CheckCircle2 size={16} />
              Approve
            </button>
            <button type="button" className="ghost" disabled={!onDecision || !procurementTaskId || busy === 'procurement-reject'} onClick={() => onDecision(procurementTaskId, 'reject')}>
              <X size={16} />
              Reject
            </button>
          </div>
        </div>
      )}
      <div className="task-detail-block">
        <h4>{labels.input}</h4>
        <pre>{JSON.stringify(input || {}, null, 2)}</pre>
      </div>
      <div className="task-detail-block">
        <h4>{labels.thinking}</h4>
        <pre>{steps.length ? steps.map(line => `- ${line}`).join('\n') : '--'}</pre>
      </div>
      <div className="task-detail-block">
        <h4>{labels.output}</h4>
        <pre>{JSON.stringify(payload || {}, null, 2)}</pre>
      </div>
      {spannerOps.length > 0 && (
        <div className="task-detail-block spanner-call-block">
          <h4>{labels.spannerOps}</h4>
          {spannerOps.map(item => (
            <div className="spanner-call" key={item.title}>
              <strong>{item.title}</strong>
              <span>{item.location}</span>
              <pre>{item.sql}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function spannerOperationsForTask(task, input, payload) {
  const role = task.AgentRole;
  if (role === 'DISPATCH') {
    return [
      {
        title: 'Read-write transaction',
        location: 'server.js · transferInventory()',
        sql: `database.runTransactionAsync(async tx => {
  SELECT AvailableQty, LockedQty
  FROM Inventory
  WHERE WarehouseID=@sourceWarehouse AND SKUID=@sku;

  tx.update('Inventory', source - qty);
  tx.update('Inventory', target + qty);
  tx.insert('Inventory_Ledger', DISPATCH_OUT);
  tx.insert('Inventory_Ledger', DISPATCH_IN);
  await tx.commit();
})`
      }
    ];
  }
  if (role === 'SUPPLY_PLANNING') {
    return [
      {
        title: 'Demand routing and escalation',
        location: 'server.js · /api/agent-chat',
        sql: `SELECT WarehouseID, AvailableQty
FROM Inventory
WHERE SKUID=@sku AND WarehouseID != @targetWarehouse
ORDER BY AvailableQty DESC
LIMIT 1;`
      },
      {
        title: 'Procurement escalation write',
        location: 'server.js · createProcurementRequest()',
        sql: `tx.insert('Agent_Tasks', {
  AgentRole: 'PROCUREMENT',
  Status: 'PENDING_APPROVAL',
  ActionPayload: {
    type: 'PURCHASE_REQUEST',
    request_id: '@request_id',
    approval_required: true
  }
});
tx.update('Agent_Tasks', {
  TaskID: '@supply_task_id',
  Status: 'WAITING_APPROVAL',
  ActionPayload: {
    type: 'ESCALATE_TO_PROCUREMENT',
    procurementTaskId: '@procurement_task_id'
  }
});`
      }
    ];
  }
  if (role === 'PROCUREMENT') {
    return [
      {
        title: 'Purchase request write',
        location: 'server.js · createProcurementRequest()',
        sql: `tx.insert('Agent_Tasks', {
  AgentRole: 'PROCUREMENT',
  Status: 'PENDING_APPROVAL',
  ActionPayload: {
    type: 'PURCHASE_REQUEST',
    sku: '${payload?.sku || input?.sku || '@sku'}',
    qty: ${payload?.qty || input?.qty || '@qty'},
    approval_required: true
  }
});`
      },
      {
        title: 'Approval decision update',
        location: 'server.js · /api/procurement/:taskId/decision',
        sql: `tx.update('Agent_Tasks', {
  TaskID: '@taskId',
  Status: 'APPROVED',
  ActionPayload: {
    decision: 'APPROVED',
    approved: true
  }
});`
      }
    ];
  }
  if (role === 'DEMAND_SENSING') {
    return [
      {
        title: 'Agent state write',
        location: 'server.js · /api/agent-chat',
        sql: `tx.insert('Agent_Tasks', {
  AgentRole: 'DEMAND_SENSING',
  InputContext: user message,
  ReasoningLog: Gemini / ADK reasoning,
  ActionPayload: parsed intent
});`
      }
    ];
  }
  return [];
}

function ReplayItem({ task, active, itemRef }) {
  const reasoning = safeJson(task.ReasoningLog);
  const payload = safeJson(task.ActionPayload);
  const input = safeJson(task.InputContext);
  const title = task.AgentRole === 'DEMAND_SENSING' ? 'root_agent' : `${task.AgentRole.toLowerCase()}_agent`;
  const lines = Array.isArray(reasoning?.steps)
    ? reasoning.steps
    : reasoning?.rationale
      ? [reasoning.rationale]
      : reasoning?.thought_process || [];
  return (
    <article className={`replay-item ${active ? 'active' : ''}`} ref={itemRef}>
      <div className="replay-index">{task.Order}</div>
      <div>
        <div className="replay-head">
          <strong>{title}</strong>
          <span>{new Date(task.CreatedAt).toLocaleTimeString()}</span>
        </div>
        {lines.slice(0, 3).map(line => <p key={line}>{line}</p>)}
        {payload && <small>{JSON.stringify(payload)}</small>}
        {!payload && input?.reason && <small>{input.reason}</small>}
      </div>
    </article>
  );
}

function LegacyFlow({ run, empty }) {
  if (!run.length) return <Empty text={empty} />;
  return (
    <div className="flow">
      {run.map(task => {
        const meta = agentMeta[task.AgentRole] || { icon: Activity, color: 'gray' };
        const Icon = meta.icon;
        return (
          <div className={`flow-step ${meta.color}`} key={task.TaskID}>
            <div className="flow-order">{task.Order}</div>
            <Icon size={17} />
            <div>
              <strong>{task.AgentRole}</strong>
              <span>{task.Status}</span>
              <small>{new Date(task.CreatedAt).toLocaleTimeString()} · {task.TaskID}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function InventoryRow({ row, maxQty, ledger, tasks, lockedLabel }) {
  const changes = ledger.filter(item => item.WarehouseID === row.WarehouseID && item.SKUID === row.SKUID);
  const latest = changes[0];
  const task = latest ? tasks.find(item => item.TaskID === latest.TaskID) : null;
  const pct = Math.max(2, Math.min(100, Math.round((Number(row.AvailableQty || 0) / Math.max(Number(maxQty || 1), 1)) * 100)));
  return (
    <div className="inv-row">
      <span>{row.SKUID}</span>
      <strong>{n(row.AvailableQty)}</strong>
      <div className="sku-meter">
        <span style={{ width: `${pct}%` }} />
      </div>
      <small>{lockedLabel}: {n(row.LockedQty)}</small>
      {changes.slice(0, 4).map(item => {
        const itemTask = tasks.find(rowTask => rowTask.TaskID === item.TaskID);
        const payload = safeJson(itemTask?.ActionPayload);
        const input = safeJson(itemTask?.InputContext);
        const waybill = payload?.waybill_id || input?.waybill_id || (item?.TaskID ? `WB-${String(item.TaskID).slice(-8).toUpperCase()}` : null);
        const change = Number(item.ChangeQty || 0);
        return (
          <div className={`movement ${change > 0 ? 'in' : 'out'}`} key={item.LedgerID}>
            <b>{change > 0 ? '+' : ''}{n(change)}</b>
            <span>{item.ChangeType}</span>
            {waybill && <em>{waybill}</em>}
          </div>
        );
      })}
      {changes.length > 4 && <small className="movement-more">+{changes.length - 4} more ledger rows</small>}
      {!latest && (
        <div className="movement stable">
          <b>0</b>
          <span>NO_CHANGE</span>
          <em>--</em>
        </div>
      )}
    </div>
  );
}

function ProcurementHistory({ rows, empty }) {
  const visibleRows = (rows || []).filter(row => row.status !== 'SKIPPED');
  if (!visibleRows.length) return <Empty text={empty} />;
  return (
    <div className="procurement-history">
      <div className="proc-head">
        <span>Time</span>
        <span>Status</span>
        <span>SKU</span>
        <span>Qty</span>
        <span>Target</span>
        <span>Supplier / Reason</span>
      </div>
      {visibleRows.map(row => (
        <div className="proc-row" key={row.taskId}>
          <span>{new Date(row.createdAt).toLocaleTimeString()}</span>
          <strong className={String(row.status).toLowerCase()}>{row.status}</strong>
          <span>{row.sku || '--'}</span>
          <span>{row.qty ? n(row.qty) : '--'}</span>
          <span>{row.targetWarehouse || '--'}</span>
          <span>{row.supplier || row.reason || row.action}</span>
        </div>
      ))}
    </div>
  );
}

function Panel({ title, icon: Icon, className = '', action = null, children }) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-title">
        <Icon size={18} />
        <h2>{title}</h2>
        {action && <div className="panel-action">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function TaskRow({ task, agents }) {
  const meta = agentMeta[task.AgentRole] || { icon: Activity, color: 'gray' };
  const Icon = meta.icon;
  const reasoning = safeJson(task.ReasoningLog);
  const summary = Array.isArray(reasoning?.steps)
    ? reasoning.steps[reasoning.steps.length - 1]
    : reasoning?.thought_process?.[0] || task.Status;

  return (
    <article className={`task-row ${meta.color}`}>
      <Icon size={18} />
      <div>
        <div className="task-top">
          <strong>{agents?.[task.AgentRole] || task.AgentRole}</strong>
          <span className={`badge ${task.Status.toLowerCase()}`}>{task.Status}</span>
        </div>
        <p>{summary}</p>
        <small>{task.TaskID}</small>
      </div>
    </article>
  );
}

function AuditLineage({ ledger, tasks, labels }) {
  const chain = [];
  let current = tasks.find(task => task.TaskID === ledger.TaskID);
  const visited = new Set();
  while (current && !visited.has(current.TaskID)) {
    chain.unshift(current);
    visited.add(current.TaskID);
    current = current.ParentTaskID ? tasks.find(task => task.TaskID === current.ParentTaskID) : null;
  }
  const ledgerChange = Number(ledger.ChangeQty || 0);
  return (
    <div className="audit-lineage-detail">
      <div className="audit-ledger-summary">
        <strong>{ledger.ChangeType} {ledgerChange > 0 ? '+' : ''}{n(ledgerChange)}</strong>
        <span>{ledger.WarehouseID} / {ledger.SKUID}</span>
        <span>Balance after: {n(ledger.BalanceAfter)}</span>
        <span>{new Date(ledger.Timestamp).toLocaleString()}</span>
      </div>
      <div className="audit-chain">
        {chain.map((task, index) => {
          const input = safeJson(task.InputContext);
          const reasoning = safeJson(task.ReasoningLog);
          const payload = safeJson(task.ActionPayload);
          const steps = Array.isArray(reasoning?.steps)
            ? reasoning.steps
            : reasoning?.rationale
              ? [reasoning.rationale]
              : reasoning?.thought_process || [];
          return (
            <article className="audit-chain-step" key={task.TaskID}>
              <div className="audit-step-index">{String(index + 1).padStart(2, '0')}</div>
              <div>
                <div className="audit-step-head">
                  <strong>{task.AgentRole === 'DEMAND_SENSING' ? 'root_agent' : `${task.AgentRole.toLowerCase()}_agent`}</strong>
                  <span>{task.Status} · {new Date(task.CreatedAt).toLocaleTimeString()}</span>
                </div>
                <p>{steps[0] || input?.reason || '--'}</p>
                <pre>{JSON.stringify(payload || input || {}, null, 2)}</pre>
              </div>
            </article>
          );
        })}
        <article className="audit-chain-step spanner-final">
          <div className="audit-step-index">{String(chain.length + 1).padStart(2, '0')}</div>
          <div>
            <div className="audit-step-head">
              <strong>spanner_inventory_ledger</strong>
              <span>COMMITTED · {new Date(ledger.Timestamp).toLocaleTimeString()}</span>
            </div>
            <p>Inventory_Ledger row written inside the same Spanner transaction as the inventory balance update.</p>
            <pre>{JSON.stringify(ledger, null, 2)}</pre>
          </div>
        </article>
      </div>
      {chain.some(task => task.AgentRole === 'DISPATCH') && (
        <div className="task-detail-block spanner-call-block">
          <h4>{labels.spannerOps}</h4>
          <div className="spanner-call">
            <strong>Atomic inventory transfer</strong>
            <span>server.js · transferInventory()</span>
            <pre>{`database.runTransactionAsync(async tx => {
  SELECT AvailableQty FROM Inventory WHERE WarehouseID=@sourceWarehouse AND SKUID=@sku;
  SELECT AvailableQty FROM Inventory WHERE WarehouseID=@targetWarehouse AND SKUID=@sku;
  tx.update('Inventory', source - qty);
  tx.update('Inventory', target + qty);
  tx.insert('Inventory_Ledger', DISPATCH_OUT);
  tx.insert('Inventory_Ledger', DISPATCH_IN);
  await tx.commit();
})`}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({ text }) {
  return <div className="empty">{text}</div>;
}

createRoot(document.getElementById('root')).render(<App />);
