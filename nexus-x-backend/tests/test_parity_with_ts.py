from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path

from app.data.repository import load_repository
from app.engine.bayesian import compute_bayesian_posterior
from app.engine.exposure import compute_graph_exposure
from app.engine.interventions import rank_interventions
from app.engine.monte_carlo import run_monte_carlo_simulation
from app.engine.validation import run_validation_suite

TOL = 1e-6
FRONTEND_DIR = Path("/home/antigravity/nexus-x-web")


def _load_ts_reference_payload() -> dict:
    """Invoke the existing TypeScript math engine read-only via Vite SSR loader."""
    script = r"""
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, logLevel: 'error' });
const { SYNTH_METRO_16 } = await server.ssrLoadModule('/src/data/synthMetro16.ts');
const { SCENARIO_PRESETS, getPresetById } = await server.ssrLoadModule('/src/data/presets.ts');
const { SYNTHETIC_BAYESIAN_SPEC } = await server.ssrLoadModule('/src/data/bayesianCpts.ts');
const { INTERVENTION_ACTIONS } = await server.ssrLoadModule('/src/data/interventions.ts');
const math = await server.ssrLoadModule('/src/lib/math/index.ts');

const exposureCases = [];
for (const preset of SCENARIO_PRESETS) {
  for (const mode of ['pdf_single_hop', 'cascade_extension']) {
    for (const agg of ['weighted_mean', 'peak_node', 'top_level_ops']) {
      const res = math.computeGraphExposure(SYNTH_METRO_16, preset.conditions, mode, agg);
      exposureCases.push({
        presetId: preset.id,
        mode,
        agg,
        systemExposure: res.systemExposure,
        nodes: Object.fromEntries(Object.entries(res.nodes).map(([k, v]) => [k, {
          localScore: v.localScore,
          incomingExposure: v.incomingExposure,
          combinedExposure: v.combinedExposure,
          baselineRank: v.baselineRank,
          nexusRank: v.nexusRank,
          rankShift: v.rankShift,
          contributions: v.contributions.map(c => ({ sourceId: c.sourceId, marginalContribution: c.marginalContribution })),
        }])),
      });
    }
  }
}

const bayesCases = [
  {},
  { 'PWR-03': 'degraded', 'COM-02': 'degraded' },
  { 'PWR-03': 'failed', 'COM-02': 'degraded', 'SIG-01': 'failed' },
].map(ev => ({
  evidence: ev,
  result: math.computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, ev),
  curve: math.computeBayesianPriorSensitivity(SYNTHETIC_BAYESIAN_SPEC, ev, 19),
}));

const hidden = getPresetById('hidden_interaction_pdf');
const interventions = math.rankInterventions(SYNTH_METRO_16, hidden.conditions, INTERVENTION_ACTIONS, {
  exposureMode: 'pdf_single_hop',
  aggregatorMode: 'weighted_mean',
  method: 'deterministic',
});
const interventionsCascade = math.rankInterventions(SYNTH_METRO_16, hidden.conditions, INTERVENTION_ACTIONS, {
  exposureMode: 'cascade_extension',
  aggregatorMode: 'weighted_mean',
  method: 'deterministic',
});

const validation = math.runValidationSuite(SYNTH_METRO_16, SCENARIO_PRESETS, 'pdf_single_hop', 'weighted_mean');
const mc = math.runMonteCarloSimulation(SYNTH_METRO_16, hidden.conditions, {
  trials: 10000,
  seed: 20261222,
  thresholdTau: 0.35,
  exposureMode: 'pdf_single_hop',
  aggregatorMode: 'weighted_mean',
});

console.log(JSON.stringify({
  exposureCases,
  bayesCases,
  interventions,
  interventionsCascade,
  validation,
  mc: {
    meanExposure: mc.meanExposure,
    stdDev: mc.stdDev,
    exceedanceProbability: mc.exceedanceProbability,
    p50: mc.percentiles.p50,
    p95: mc.percentiles.p95,
  },
}));
await server.close();
"""
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e", script],
        cwd=str(FRONTEND_DIR),
        text=True,
    )
    return json.loads(raw)


def test_full_deterministic_parity_with_typescript_within_1e6() -> None:
    repo = load_repository()
    ts_data = _load_ts_reference_payload()

    # 1. All 5 presets x 2 modes x 3 aggregators = 30 full graph checks (480 node checks!)
    for case in ts_data["exposureCases"]:
        preset = repo.get_preset(case["presetId"])
        py_sys, py_nodes, _, _ = compute_graph_exposure(
            repo.graph, preset.conditions, case["mode"], case["agg"]
        )
        assert math.isclose(py_sys, case["systemExposure"], abs_tol=TOL), f"sys mismatch {case['presetId']} {case['mode']} {case['agg']}"
        for nid, ts_n in case["nodes"].items():
            py_n = py_nodes[nid]
            assert math.isclose(py_n.x_i, ts_n["localScore"], abs_tol=TOL)
            assert math.isclose(py_n.E_j, ts_n["incomingExposure"], abs_tol=TOL)
            assert math.isclose(py_n.R_j, ts_n["combinedExposure"], abs_tol=TOL)
            assert py_n.baseline_rank == ts_n["baselineRank"]
            assert py_n.nexus_rank == ts_n["nexusRank"]
            assert py_n.rank_shift == ts_n["rankShift"]
            py_contribs = {c.source_id: c.marginal_contribution for c in py_n.contributions}
            for ts_c in ts_n["contributions"]:
                assert math.isclose(py_contribs[ts_c["sourceId"]], ts_c["marginalContribution"], abs_tol=TOL)

    # 2. Bayesian posteriors & 19-point prior sensitivity curves
    for bcase in ts_data["bayesCases"]:
        py_b = compute_bayesian_posterior(repo.bayesian_spec, bcase["evidence"], sensitivity_steps=19)
        ts_r = bcase["result"]
        assert math.isclose(py_b.prior_t, ts_r["priorT"], abs_tol=TOL)
        assert math.isclose(py_b.likelihood_given_t, ts_r["likelihoodGivenT"], abs_tol=TOL)
        assert math.isclose(py_b.likelihood_given_not_t, ts_r["likelihoodGivenNotT"], abs_tol=TOL)
        assert math.isclose(py_b.evidence_probability, ts_r["evidenceProbability"], abs_tol=TOL)
        assert math.isclose(py_b.posterior_t, ts_r["posteriorT"], abs_tol=TOL)
        for py_pt, ts_pt in zip(py_b.sensitivity_curve, bcase["curve"]):
            assert math.isclose(py_pt.prior_t, ts_pt["priorT"], abs_tol=TOL)
            assert math.isclose(py_pt.posterior_t, ts_pt["posteriorT"], abs_tol=TOL)

    # 3. Interventions in both Single-Hop & Cascade modes
    hidden = repo.get_preset("hidden_interaction_pdf")
    for mode, ts_list in [("pdf_single_hop", ts_data["interventions"]), ("cascade_extension", ts_data["interventionsCascade"])]:
        py_list = rank_interventions(
            repo.graph, hidden.conditions, repo.interventions, exposure_mode=mode, method="deterministic"
        )
        assert [x.action_id for x in py_list] == [x["actionId"] for x in ts_list]
        for py_i, ts_i in zip(py_list, ts_list):
            assert math.isclose(py_i.exposure_before, ts_i["exposureBefore"], abs_tol=TOL)
            assert math.isclose(py_i.exposure_after, ts_i["exposureAfter"], abs_tol=TOL)
            assert math.isclose(py_i.exposure_reduction, ts_i["exposureReduction"], abs_tol=TOL)
            assert math.isclose(py_i.priority_score, ts_i["priorityScore"], abs_tol=TOL)

    # 4. PDF Page 5 validation suite
    py_val = run_validation_suite(repo.graph, repo.presets)
    ts_val = ts_data["validation"]
    for py_s, ts_s in zip(py_val.scenarios, ts_val["scenarios"]):
        assert py_s.preset_id == ts_s["presetId"]
        assert py_s.baseline_top3_hits == ts_s["baselineTop3Hits"]
        assert py_s.nexus_top3_hits == ts_s["nexusTop3Hits"]
        assert py_s.baseline_top5_hits == ts_s["baselineTop5Hits"]
        assert py_s.nexus_top5_hits == ts_s["nexusTop5Hits"]
    for py_w, ts_w in zip(py_val.sensitivity_sweep, ts_val["sensitivitySweep"]):
        assert math.isclose(py_w.system_exposure, ts_w["systemExposure"], abs_tol=TOL)
        assert math.isclose(py_w.delta_from_nominal, ts_w["deltaFromNominal"], abs_tol=TOL)
        assert py_w.top_node_id == ts_w["topNodeId"]

    # 5. Statistical agreement: vectorized NumPy PCG64 vs. TS mulberry32 at N = 10,000
    py_mc = run_monte_carlo_simulation(
        repo.graph, hidden.conditions, trials=10000, seed=20261222, threshold_tau=0.35
    )
    ts_mc = ts_data["mc"]
    assert abs(py_mc.mean_exposure - ts_mc["meanExposure"]) < 0.01
    assert abs(py_mc.std_dev - ts_mc["stdDev"]) < 0.01
    assert abs(py_mc.exceedance_probability - ts_mc["exceedanceProbability"]) < 0.025
    assert abs(py_mc.percentiles.p50 - ts_mc["p50"]) < 0.015
    assert abs(py_mc.percentiles.p95 - ts_mc["p95"]) < 0.02
