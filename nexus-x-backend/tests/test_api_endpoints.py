from __future__ import annotations

import math

from fastapi.testclient import TestClient

from app.core.config import SYNTHETIC_PROVENANCE
from app.main import app

client = TestClient(app)


def _assert_synthetic_meta(body: dict) -> None:
    assert body["data_provenance"] == SYNTHETIC_PROVENANCE
    assert "synthetic" in body["disclaimer"].lower()
    assert "upmrc" in body["disclaimer"].lower()


def test_health_and_openapi() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["network_id"] == "SYNTH-METRO-16"
    assert body["node_count"] == 16
    assert body["edge_count"] == 27
    _assert_synthetic_meta(body)

    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    paths = openapi.json()["paths"]
    for expected in [
        "/health",
        "/api/v1/graph",
        "/api/v1/graph/validate",
        "/api/v1/exposure",
        "/api/v1/bayesian/posterior",
        "/api/v1/monte-carlo",
        "/api/v1/scenarios/compare",
        "/api/v1/scenarios/validate",
        "/api/v1/interventions/rank",
    ]:
        assert expected in paths


def test_cors_allows_vite_preview_origin() -> None:
    res = client.options(
        "/api/v1/graph",
        headers={
            "Origin": "http://localhost:4173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:4173"


def test_graph_get_and_validate_endpoints() -> None:
    g_res = client.get("/api/v1/graph")
    assert g_res.status_code == 200
    g_body = g_res.json()
    _assert_synthetic_meta(g_body)
    assert len(g_body["graph"]["nodes"]) == 16
    assert len(g_body["graph"]["edges"]) == 27
    assert len(g_body["presets"]) == 5

    v_ok = client.post(
        "/api/v1/graph/validate",
        json={"nodes": g_body["graph"]["nodes"], "edges": g_body["graph"]["edges"]},
    )
    assert v_ok.status_code == 200
    assert v_ok.json()["is_valid_dag"] is True
    assert len(v_ok.json()["topological_order"]) == 16

    cyclic_edges = list(g_body["graph"]["edges"]) + [
        {"id": "E-CYCLE", "source": "OPS-03", "target": "PWR-03", "weight": 0.5}
    ]
    v_cyc = client.post(
        "/api/v1/graph/validate",
        json={"nodes": g_body["graph"]["nodes"], "edges": cyclic_edges},
    )
    assert v_cyc.status_code == 200
    assert v_cyc.json()["is_valid_dag"] is False
    assert "OPS-03" in v_cyc.json()["cycle_node_ids"]


def test_exposure_endpoint_and_cycle_400() -> None:
    res = client.post(
        "/api/v1/exposure",
        json={
            "preset_id": "hidden_interaction_pdf",
            "exposure_mode": "pdf_single_hop",
            "aggregator_mode": "weighted_mean",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_synthetic_meta(body)
    assert math.isclose(body["system_exposure"], 0.302758, abs_tol=1e-5)
    assert body["ordered_by_nexus"][0]["node_id"] == "OPS-01"
    assert body["nodes"]["SIG-01"]["rank_shift"] == 10
    assert body["nodes"]["OPS-01"]["explanation"]["top_drivers"]

    # Unknown preset -> 404 structured error
    missing = client.post("/api/v1/exposure", json={"preset_id": "does_not_exist"})
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "resource_not_found"

    # Cyclic graph in cascade_extension -> 400 structured error
    graph = client.get("/api/v1/graph").json()["graph"]
    graph["edges"].append({"id": "E-CYC", "source": "OPS-03", "target": "PWR-01", "weight": 0.4})
    cyc = client.post(
        "/api/v1/exposure",
        json={"graph": graph, "exposure_mode": "cascade_extension"},
    )
    assert cyc.status_code == 400
    assert cyc.json()["error"]["code"] == "cycle_detected"


def test_bayesian_endpoint_and_validation_errors() -> None:
    res = client.post(
        "/api/v1/bayesian/posterior",
        json={"evidence": {"PWR-03": "degraded", "COM-02": "degraded"}},
    )
    assert res.status_code == 200
    body = res.json()
    _assert_synthetic_meta(body)
    assert math.isclose(body["posterior_t"], 0.488501, abs_tol=1e-5)
    assert len(body["sensitivity_curve"]) == 19

    # Invalid CPT sum -> 422 structured error
    bad_cpt = client.post(
        "/api/v1/bayesian/posterior",
        json={
            "evidence": {"PWR-03": "degraded"},
            "custom_cpt": {
                "prior_t": 0.2,
                "evidence_nodes": [
                    {
                        "node_id": "PWR-03",
                        "label": "Backup Power",
                        "likelihood_given_t": {"normal": 0.6, "degraded": 0.6, "failed": 0.1},
                        "likelihood_given_not_t": {"normal": 0.7, "degraded": 0.2, "failed": 0.1},
                    }
                ],
            },
        },
    )
    assert bad_cpt.status_code == 422
    assert bad_cpt.json()["error"]["code"] == "invalid_cpt"

    # Unknown evidence node -> 422 structured error
    bad_ev = client.post("/api/v1/bayesian/posterior", json={"evidence": {"FAKE": "failed"}})
    assert bad_ev.status_code == 422
    assert bad_ev.json()["error"]["code"] == "invalid_evidence"


def test_monte_carlo_endpoint_and_bounds() -> None:
    payload = {
        "preset_id": "hidden_interaction_pdf",
        "trials": 3000,
        "seed": 20261222,
        "threshold_tau": 0.35,
        "exposure_mode": "pdf_single_hop",
        "aggregator_mode": "weighted_mean",
    }
    r1 = client.post("/api/v1/monte-carlo", json=payload)
    r2 = client.post("/api/v1/monte-carlo", json=payload)
    assert r1.status_code == 200
    assert r2.status_code == 200
    b1, b2 = r1.json(), r2.json()
    _assert_synthetic_meta(b1)
    assert b1["mean_exposure"] == b2["mean_exposure"]
    assert b1["exceedance_count"] == b2["exceedance_count"]
    assert sum(h["count"] for h in b1["histogram"]) == 3000
    assert b1["runtime_ms"] >= 0

    too_many = client.post("/api/v1/monte-carlo", json={"trials": 100000})
    assert too_many.status_code == 422
    assert too_many.json()["error"]["code"] == "validation_error"


def test_scenarios_compare_and_validate_endpoints() -> None:
    cmp_res = client.post(
        "/api/v1/scenarios/compare",
        json={
            "scenario_a": {"preset_id": "hidden_interaction_pdf"},
            "scenario_b": {"preset_id": "post_intervention_verification"},
            "exposure_mode": "pdf_single_hop",
            "aggregator_mode": "weighted_mean",
            "include_preset_matrix": True,
        },
    )
    assert cmp_res.status_code == 200
    cmp_body = cmp_res.json()
    _assert_synthetic_meta(cmp_body)
    assert cmp_body["delta_system_exposure"] < 0
    assert len(cmp_body["node_deltas"]) == 16
    assert len(cmp_body["preset_matrix"]) == 5

    val_res = client.post(
        "/api/v1/scenarios/validate",
        json={"exposure_mode": "pdf_single_hop", "aggregator_mode": "weighted_mean"},
    )
    assert val_res.status_code == 200
    val_body = val_res.json()
    _assert_synthetic_meta(val_body)
    assert len(val_body["scenarios"]) == 3
    assert len(val_body["sensitivity_sweep"]) == 5


def test_interventions_rank_endpoint_and_effort_validation() -> None:
    res = client.post(
        "/api/v1/interventions/rank",
        json={
            "preset_id": "hidden_interaction_pdf",
            "exposure_mode": "pdf_single_hop",
            "aggregator_mode": "weighted_mean",
            "method": "deterministic",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_synthetic_meta(body)
    assert len(body["rankings"]) == 7
    assert body["rankings"][0]["action_id"] == "ACT-PWR03-TRANSFER"
    assert math.isclose(body["rankings"][0]["priority_score"], 0.029886, abs_tol=1e-5)

    # Zero effort override -> 422 structured error
    bad = client.post(
        "/api/v1/interventions/rank",
        json={"effort_overrides": {"ACT-PWR03-TRANSFER": 0.0}},
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "validation_error"

    # Extra unknown field -> 422 (ConfigDict extra="forbid")
    extra = client.post("/api/v1/exposure", json={"unexpected_field": 123})
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "validation_error"
