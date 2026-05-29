# Spanner Multi-Agent Supply Chain Demo

A Datadog-inspired dashboard for demonstrating a supply-chain multi-agent workflow backed by Google Cloud Spanner.

The demo includes:

- Real Spanner ledger tables for warehouses, inventory, agent tasks, and inventory ledger events.
- A conversational Root Agent entry point using Gemini.
- Supply Planning, Dispatch & Routing, and Procurement agent flows.
- A visual multi-agent thought chain with replay and per-agent input / thinking / output details.
- Manual procurement approval / rejection in the graph.
- Database initialization that can create the Spanner database and missing tables before seeding demo data.
- ADK source-code viewer for all four agents plus their Spanner tool functions.

## Setup

1. Install dependencies:

```powershell
npm install
```

2. Copy the environment template:

```powershell
Copy-Item .env.example .env
```

3. Edit `.env`:

```env
GOOGLE_CLOUD_PROJECT=daniel-472603
SPANNER_INSTANCE_ID=your-existing-spanner-instance
SPANNER_DATABASE_ID=multiagent
PORT=8080
```

4. Authenticate locally:

```powershell
gcloud auth application-default login
gcloud config set project daniel-472603
```

5. Create database / tables and seed data:

```powershell
npm run init-db
npm run seed
```

You can also use the dashboard's Initialize DB dialog to choose a project, Spanner instance, and database name.

6. Start the app:

```powershell
npm run dev
```

Open http://localhost:5173.

## macOS / Linux

```bash
npm install
cp .env.example .env
gcloud auth application-default login
gcloud config set project daniel-472603
npm run init-db
npm run seed
npm run dev
```

## Demo Prompts

Weather-driven planning:

```text
Shanghai will have a week for heavy rain.
Both Shanghai & Chengdu will have heavy rain in the following two weeks.
```

Direct transfer:

```text
Please transfer 20 dehumidifiers from shanghai to guangzhou.
```

Concurrent transfer:

```text
Please transfer dehumidifiers from guangzhou to shanghai, send out 8 concurrent requests, each has 50 humidifiers.
```

## Key Files

- `server.js`: Express API, Gemini orchestration, Spanner transactions, and dashboard backend.
- `src/main.jsx`: React dashboard, chat, thought-chain visualization, modals, and controls.
- `src/styles.css`: Datadog-inspired UI styling.
- `scripts/schema.js`: Cloud Spanner GoogleSQL schema.
- `scripts/spanner-init.js`: Ensures database and required schema exist.
- `scripts/init-db.js`: CLI entry point for database/schema initialization.
- `scripts/seed-db.js`: Seed data loader.
- `adk_supply_agents/agent.py`: Google ADK agent definitions.
- `adk_supply_agents/spanner_tools.py`: ADK tool functions for Spanner-backed inventory and procurement operations.

## Security Notes

Do not commit local credentials or environment files. The repository ignores `.env`, `adc-copy.json`, logs, `node_modules`, and build output.
