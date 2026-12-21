from __future__ import annotations

import math

import pytest

from app.core.errors import CycleDetectedError, InvalidCptError, InvalidEvidenceError
from app.data.repository import load_repository
from app.engine.bayesian import compute_bayesian_posterior, validate_bayesian_spec
from app.engine.dag import get_downstream_cone, get_upstream_cone, validate_dag
from app.engine.exposure import (
    aggregate_system_exposure,
    compute_graph_exposure_from_scores,
    compute_noisy_or,
)
from app.engine.interventions import apply_intervention_action, rank_interventions
from app.engine.monte_carlo import run_monte_carlo_simulation
from app.engine.validation import run_validation_suite
from app.schemas.bayesian import BayesianEvidenceNodeInput, BayesianSpecInput, LikelihoodTriple
from app.schemas.graph import DependencyEdgeModel, MetroGraphModel, MetroNodeModel, Vec3


def _mini_graph() -> MetroGraphModel:
    return MetroGraphModel(
        id="MINI-3",
        name="Minimal Hand-Verified DAG",
        nodes=[
            MetroNodeModel(id="A", label="A", short_label="A", subsystem="power", layer=1, position=Vec3(x=0, y=0, z=0), criticality_weight=1.0),
            MetroNodeModel(id="B", label="B", short_label="B", subsystem="communications", layer=2, position=Vec3(x=0, y=1, z=0), criticality_weight=1.0),
            MetroNodeModel(id="C", label="C", short_label="C", subsystem="operations", layer=5, position=Vec3(x=0, y=2, z=0), criticality_weight=2.0),
        ],
        edges=[
            DependencyEdgeModel(id="E-AC", source="A", target="C", weight=0.7),
            DependencyEdgeModel(id="E-BC", source="B", target="C", weight=0.8),
        ],
    )


def test_synth_metro_16_dag_and_cones() -> None:
    repo = load_repository()
    dag = validate_dag(repo.graph.nodes, repo.graph.edges)
    assert dag.is_valid_dag is True
    assert dag.node_count == 16
    assert dag.edge_count == 27
    assert len(dag.topological_order) == 16

    pos = {nid: idx for idx, nid in enumerate(dag.topological_order)}
    for edge in repo.graph.edges:
        assert pos[edge.source] < pos[edge.target]

    up = get_upstream_cone(repo.graph, "OPS-01")
    assert {"PWR-03", "COM-02", "OPS-01"}.issubset(up)
    assert "OPS-03" not in up

    down = get_downstream_cone(repo.graph, "PWR-03")
    assert {"COM-02", "SIG-01", "OPS-01", "OPS-03"}.issubset(down)


def test_dag_detects_cycles_self_loops_duplicates_and_dangling() -> None:
    repo = load_repository()
    cycle_edges = list(repo.graph.edges) + [
        DependencyEdgeModel(id="E-CYC", source="OPS-03", target="PWR-03", weight=0.5),
        DependencyEdgeModel(id="E-SELF", source="PWR-01", target="PWR-01", weight=0.3),
        DependencyEdgeModel(id="E-DANGLING", source="GHOST", target="OPS-03", weight=0.4),
        repo.graph.edges[0],
    ]
    res = validate_dag(repo.graph.nodes, cycle_edges)
    assert res.is_valid_dag is False
    assert "PWR-03" in res.cycle_node_ids
    assert "OPS-03" in res.cycle_node_ids
    assert "PWR-01" in res.cycle_node_ids
    assert "E-DANGLING" in res.dangling_edge_ids
    assert repo.graph.edges[0].id in res.duplicate_edge_ids


def test_noisy_or_hand_derived_and_boundaries() -> None:
    mini = _mini_graph()
    sys_exp, nodes, _, _ = compute_graph_exposure_from_scores(
        mini, {"A": 0.4, "B": 0.5, "C": 0.1}, "pdf_single_hop", "weighted_mean"
    )
    assert math.isclose(nodes["A"].E_j, 0.0, abs_tol=1e-12)
    assert math.isclose(nodes["A"].R_j, 0.4, abs_tol=1e-12)
    assert math.isclose(nodes["C"].E_j, 0.568, abs_tol=1e-12)
    assert math.isclose(nodes["C"].R_j, 0.6112, abs_tol=1e-12)
    assert math.isclose(sys_exp, 0.5306, abs_tol=1e-12)

    contrib_b = next(c for c in nodes["C"].contributions if c.source_id == "B")
    contrib_a = next(c for c in nodes["C"].contributions if c.source_id == "A")
    assert math.isclose(contrib_b.marginal_contribution, 0.288, abs_tol=1e-12)
    assert math.isclose(contrib_a.marginal_contribution, 0.168, abs_tol=1e-12)

    assert compute_noisy_or([]) == 0.0
    assert compute_noisy_or([0.0, 0.0]) == 0.0
    assert compute_noisy_or([1.0, 0.5]) == 1.0
    assert compute_noisy_or([float("nan"), -5.0, 2.0]) == 1.0

    # Safe division-free leave-one-out when one parent contributes exactly 1.0
    ext = MetroGraphModel(
        id="EXT-3",
        nodes=mini.nodes,
        edges=[
            DependencyEdgeModel(id="E1", source="A", target="C", weight=1.0),
            DependencyEdgeModel(id="E2", source="B", target="C", weight=0.5),
        ],
    )
    _, ext_nodes, _, _ = compute_graph_exposure_from_scores(ext, {"A": 1.0, "B": 0.4, "C": 0.0})
    assert ext_nodes["C"].E_j == 1.0
    assert ext_nodes["C"].R_j == 1.0
    assert math.isclose(next(c for c in ext_nodes["C"].contributions if c.source_id == "A").marginal_contribution, 0.8, abs_tol=1e-12)
    assert math.isclose(next(c for c in ext_nodes["C"].contributions if c.source_id == "B").marginal_contribution, 0.0, abs_tol=1e-12)


def test_aggregators_and_cascade_cycle_rejection() -> None:
    repo = load_repository()
    scores = {n.id: 0.2 for n in repo.graph.nodes}
    scores["STN-03"] = 0.9
    scores["OPS-03"] = 0.45

    assert math.isclose(aggregate_system_exposure(repo.graph, scores, "peak_node"), 0.9, abs_tol=1e-12)
    assert math.isclose(aggregate_system_exposure(repo.graph, scores, "top_level_ops"), 0.45, abs_tol=1e-12)
    wm = aggregate_system_exposure(repo.graph, scores, "weighted_mean")
    assert 0.2 < wm < 0.9

    cyclic = repo.graph.model_copy(
        update={
            "edges": list(repo.graph.edges)
            + [DependencyEdgeModel(id="E-BAD", source="OPS-03", target="PWR-01", weight=0.5)]
        }
    )
    with pytest.raises(CycleDetectedError):
        compute_graph_exposure_from_scores(cyclic, {"PWR-01": 0.5}, "cascade_extension")


def test_bayesian_exactness_axioms_and_degenerate_guard() -> None:
    repo = load_repository()
    assert validate_bayesian_spec(repo.bayesian_spec) == []

    empty = compute_bayesian_posterior(repo.bayesian_spec, {})
    assert math.isclose(empty.posterior_t, repo.bayesian_spec.prior_t, abs_tol=1e-12)
    assert math.isclose(empty.evidence_probability, 1.0, abs_tol=1e-12)

    res = compute_bayesian_posterior(
        repo.bayesian_spec, {"PWR-03": "degraded", "COM-02": "degraded"}
    )
    assert math.isclose(res.likelihood_given_t, 0.2112, abs_tol=1e-12)
    assert math.isclose(res.likelihood_given_not_t, 0.036, abs_tol=1e-12)
    assert math.isclose(res.evidence_probability, 0.060528, abs_tol=1e-12)
    assert math.isclose(res.posterior_t, 0.029568 / 0.060528, abs_tol=1e-10)

    # Prior sensitivity curve must be strictly increasing
    for i in range(1, len(res.sensitivity_curve)):
        assert res.sensitivity_curve[i].posterior_t > res.sensitivity_curve[i - 1].posterior_t

    bad_cpt = repo.bayesian_spec.model_copy(
        update={
            "evidence_nodes": [
                BayesianEvidenceNodeInput(
                    node_id="PWR-03",
                    label="Bad",
                    likelihood_given_t=LikelihoodTriple(normal=0.5, degraded=0.5, failed=0.5),
                    likelihood_given_not_t=LikelihoodTriple(normal=0.8, degraded=0.1, failed=0.1),
                )
            ]
        }
    )
    with pytest.raises(InvalidCptError):
        compute_bayesian_posterior(bad_cpt, {"PWR-03": "degraded"})

    with pytest.raises(InvalidEvidenceError):
        compute_bayesian_posterior(repo.bayesian_spec, {"NO-SUCH-NODE": "failed"})

    zero_spec = BayesianSpecInput(
        id="ZERO-EV",
        prior_t=0.14,
        evidence_nodes=[
            BayesianEvidenceNodeInput(
                node_id="PWR-03",
                label="Zero",
                likelihood_given_t=LikelihoodTriple(normal=1.0, degraded=0.0, failed=0.0),
                likelihood_given_not_t=LikelihoodTriple(normal=1.0, degraded=0.0, failed=0.0),
            )
        ],
    )
    zero_res = compute_bayesian_posterior(zero_spec, {"PWR-03": "failed"})
    assert zero_res.evidence_probability == 0.0
    assert zero_res.posterior_t == 0.14


def test_numpy_monte_carlo_determinism_and_statistics() -> None:
    repo = load_repository()
    hidden = repo.get_preset("hidden_interaction_pdf")
    nominal = repo.get_preset("baseline_nominal")

    run_a = run_monte_carlo_simulation(
        repo.graph, hidden.conditions, trials=2000, seed=20261222, threshold_tau=0.35
    )
    run_b = run_monte_carlo_simulation(
        repo.graph, hidden.conditions, trials=2000, seed=20261222, threshold_tau=0.35
    )

    assert run_a.mean_exposure == run_b.mean_exposure
    assert run_a.std_dev == run_b.std_dev
    assert run_a.exceedance_count == run_b.exceedance_count
    assert run_a.percentiles == run_b.percentiles
    assert sum(b.count for b in run_a.histogram) == 2000
    assert math.isclose(run_a.exceedance_probability, run_a.exceedance_count / 2000, abs_tol=1e-12)
    assert run_a.percentiles.p5 <= run_a.percentiles.p50 <= run_a.percentiles.p90 <= run_a.percentiles.p95
    assert math.isclose(run_a.convergence[-1].running_mean, run_a.mean_exposure, abs_tol=1e-10)
    assert run_a.runtime_ms >= 0.0

    run_nom = run_monte_carlo_simulation(
        repo.graph, nominal.conditions, trials=2000, seed=20261222, threshold_tau=0.35
    )
    assert run_a.mean_exposure > run_nom.mean_exposure


def test_interventions_immutability_paired_mc_and_validation() -> None:
    repo = load_repository()
    hidden = repo.get_preset("hidden_interaction_pdf")

    orig_score = hidden.conditions["PWR-03"].score
    orig_weight = next(e for e in repo.graph.edges if e.id == "E-COM02-OPS01").weight
    edge_act = next(a for a in repo.interventions if a.id == "ACT-EDGE-COM02-OPS01")
    mod_graph, _ = apply_intervention_action(repo.graph, hidden.conditions, edge_act)

    assert hidden.conditions["PWR-03"].score == orig_score
    assert next(e for e in repo.graph.edges if e.id == "E-COM02-OPS01").weight == orig_weight
    assert next(e for e in mod_graph.edges if e.id == "E-COM02-OPS01").weight < orig_weight

    det = rank_interventions(repo.graph, hidden.conditions, repo.interventions, method="deterministic")
    for i in range(1, len(det)):
        assert det[i - 1].priority_score >= det[i].priority_score
    for r in det:
        assert math.isclose(r.priority_score, (r.exposure_before - r.exposure_after) / r.effort, abs_tol=1e-12)

    paired_a = rank_interventions(
        repo.graph, hidden.conditions, repo.interventions[:3], method="monte_carlo_paired", trials=500, seed=77
    )
    paired_b = rank_interventions(
        repo.graph, hidden.conditions, repo.interventions[:3], method="monte_carlo_paired", trials=500, seed=77
    )
    assert paired_a == paired_b

    report = run_validation_suite(repo.graph, repo.presets)
    pdf_row = next(s for s in report.scenarios if s.preset_id == "hidden_interaction_pdf")
    assert pdf_row.baseline_top3_hits == 0
    assert pdf_row.nexus_top3_hits == 2
    assert len(report.sensitivity_sweep) == 5
    for i in range(1, len(report.sensitivity_sweep)):
        assert report.sensitivity_sweep[i].system_exposure >= report.sensitivity_sweep[i - 1].system_exposure
