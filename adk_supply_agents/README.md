# ADK Supply Agents

This package contains the Google ADK agent definitions shown in the dashboard.

- `root_agent`: user-facing agent for weather demand sensing, capability explanation, and direct transfer orchestration.
- `supply_planning_agent`: plans replenishment from weather-driven demand signals.
- `dispatch_routing_agent`: validates and executes cross-warehouse transfers using Spanner transactions.
- `procurement_agent`: creates purchase requests when procurement is needed.

## Install

```bash
python -m pip install -r ../requirements-adk.txt
```

## Run

```bash
adk run adk_supply_agents
```

Or:

```bash
adk web
```

The agents use the same Spanner database as the React demo:

```env
GOOGLE_CLOUD_PROJECT=daniel-472603
GOOGLE_CLOUD_LOCATION=us-central1
SPANNER_INSTANCE_ID=danielspanner
SPANNER_DATABASE_ID=multiagent
GOOGLE_GENAI_USE_VERTEXAI=true
```
