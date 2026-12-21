# NEXUS-X Backend (Standalone Research Prototype API)

FastAPI + Pydantic v2 + NumPy + NetworkX backend implementing the exact mathematical model from `NEXUS_X_Hackathon_Idea_Submission.pdf` and maintaining deterministic parity (`≤ 1e-6`) with `nexus-x-web/src/lib/math/`.

> **Synthetic Data Disclaimer:** All graph topologies, weights, CPT tables, scenarios, and intervention efforts are **synthetic assumptions** only. This backend does **not** connect to UPMRC internal systems, live telemetry, or databases.

## Quickstart

```bash
cd /home/antigravity/nexus-x-backend
python3 -m pip install -r requirements.txt
pytest
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- OpenAPI Swagger UI: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

## Endpoints
- `GET /health`
- `GET /api/v1/graph`
- `POST /api/v1/graph/validate`
- `POST /api/v1/exposure`
- `POST /api/v1/bayesian/posterior`
- `POST /api/v1/monte-carlo`
- `POST /api/v1/scenarios/compare`
- `POST /api/v1/scenarios/validate`
- `POST /api/v1/interventions/rank`

## Notes on Determinism
- Deterministic exposure, leave-one-out contributions, rankings, Bayesian posteriors/sensitivities, intervention priorities, and validation benchmarks match the TypeScript engine within `1e-6`.
- Monte Carlo simulation uses `numpy.random.Generator(PCG64(seed))` for fast vectorized reproducibility (`runtime_ms` reported live via `time.perf_counter()`). Because TypeScript uses `mulberry32`, the two engines match statistically at large `N` rather than sample-for-sample.
