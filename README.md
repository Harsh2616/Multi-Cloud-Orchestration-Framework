# Multi-Cloud Service Orchestration Framework (MCOF)

Enterprise-grade multi-cloud orchestration platform managing **AWS**, **Azure**, and **Private Cloud (OpenStack)** with intelligent VNF placement, ONAP-style automated orchestration, Scikit-learn ML anomaly detection, self-healing failover, YANG configuration validation, and RBAC/audit logging.

## Architecture
- **Frontend (`Frontend/`)**: 7-view operational dashboard (`Overview`, `Cloud inventory`, `VNF manager`, `ONAP Orchestration`, `Live telemetry`, `Network topology`, `YANG models`) using Chart.js and D3.js.
- **Backend (`Backend/`)**: Express REST API with structured JSON logging (`services/logger.js`), JWT + RBAC (`services/auth.js`, `middleware/authMiddleware.js`), and PostgreSQL persistence with automatic file-backed fallback (`services/db.js`).
- **Intelligent Placement (`Backend/services/placementEngine.js`)**: Multi-criteria scoring engine evaluating CPU, memory, network capacity, latency, and availability.
- **ONAP Orchestrator (`Backend/services/onapOrchestrator.js`)**: Dynamic VNF service-chain distribution with pre-orchestration YANG validation.
- **ML Anomaly Detection (`Backend/ml/anomaly_detector.py`, `Backend/services/anomalyService.js`)**: Python `scikit-learn` `IsolationForest` anomaly detection for cloud and VNF telemetry.
- **Self-Healing (`Backend/services/selfHealing.js`)**: Automated VNF recovery with health verification and failover migration to alternative clouds.
- **Cloud Adapters (`Backend/adapters/cloudAdapters.js`)**: Modular AWS, Azure, and OpenStack adapters with explicit `live` vs `simulation` mode reporting.

## Environment Variables
Configure via `Backend/.env` (never hardcode secrets):
- `PORT` (default: `3001`)
- `JWT_SECRET` (optional in dev; required in production)
- `AUTH_REQUIRED` (`true` or `false`, default `false`)
- `DATABASE_URL` (optional PostgreSQL connection string; falls back to `Backend/data/mcof_store.json`)
- `PYTHON_BIN` (default: `python`)
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`
- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_SUBSCRIPTION_ID`
- `OS_AUTH_URL`, `OS_USERNAME`, `OS_PASSWORD`, `OS_PROJECT_NAME`

## Setup & Execution
```bash
# 1. Start the backend + frontend server
cd Backend
npm start
# Server listens on http://localhost:3001

# 2. Run automated tests
cd ..
node --test Backend/tests/mcof.test.js
```
