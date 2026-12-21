"""Standalone parity check comparing Python core outputs against SYNTH-METRO-16 TS fixtures.

Run with: python3 python_engine/test_parity.py
"""

from __future__ import annotations
import json
import math
import subprocess
from nexus_x_core import bayesian_posterior, compute_exposure, intervention_priority

TOL = 1e-6


def load_ts_fixture() -> dict:
    script = """
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, logLevel: 'error' });
const { SYNTH_METRO_16 } = await server.ssrLoadModule('/src/data/synthMetro16.ts');
const { getPresetById } = await server.ssrLoadModule('/src/data/presets.ts');
const { SYNTHETIC_BAYESIAN_SPEC } = await server.ssrLoadModule('/src/data/bayesianCpts.ts');
const { INTERVENTION_ACTIONS } = await server.ssrLoadModule('/src/data/interventions.ts');
const math = await server.ssrLoadModule('/src/lib/math/index.ts');

const preset = getPresetById('hidden_interaction_pdf');
const single = math.computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop', 'weighted_mean');
const cascade = math.computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'cascade_extension', 'weighted_mean');
const bayes = math.computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, { 'PWR-03': 'degraded', 'COM-02': 'degraded' });
const ranked = math.rankInterventions(SYNTH_METRO_16, preset.conditions, INTERVENTION_ACTIONS, {
  exposureMode: 'pdf_single_hop',
  aggregatorMode: 'weighted_mean',
  method: 'deterministic',
});

console.log(JSON.stringify({
  nodes: SYNTH_METRO_16.nodes.map(n => ({ id: n.id, c: n.criticalityWeight, x: preset.conditions[n.id].score })),
  edges: SYNTH_METRO_16.edges.map(e => [e.source, e.target, e.weight]),
  singleSys: single.systemExposure,
  singleNodes: Object.fromEntries(Object.entries(single.nodes).map(([k, v]) => [k, [v.incomingExposure, v.combinedExposure]])),
  cascadeSys: cascade.systemExposure,
  cascadeNodes: Object.fromEntries(Object.entries(cascade.nodes).map(([k, v]) => [k, [v.incomingExposure, v.combinedExposure]])),
  bayesPrior: SYNTHETIC_BAYESIAN_SPEC.priorT,
  bayesLikelihoods: [
    [SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[0].likelihoodGivenT.degraded, SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[0].likelihoodGivenNotT.degraded],
    [SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[1].likelihoodGivenT.degraded, SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[1].likelihoodGivenNotT.degraded],
  ],
  bayesPosterior: bayes.posteriorT,
  topAction: ranked[0],
}));
await server.close();
"""
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e", script],
        text=True,
    )
    return json.loads(raw)


def main() -> None:
    fx = load_ts_fixture()
    node_ids = [n["id"] for n in fx["nodes"]]
    crit = {n["id"]: n["c"] for n in fx["nodes"]}
    scores = {n["id"]: n["x"] for n in fx["nodes"]}
    edges = [(s, t, w) for s, t, w in fx["edges"]]

    py_single, py_single_sys = compute_exposure(node_ids, edges, scores, crit, "pdf_single_hop")
    assert math.isclose(py_single_sys, fx["singleSys"], abs_tol=TOL), "Single-hop system mismatch"
    for nid, (ej, rj) in py_single.items():
        ts_e, ts_r = fx["singleNodes"][nid]
        assert math.isclose(ej, ts_e, abs_tol=TOL), f"Single-hop E mismatch on {nid}"
        assert math.isclose(rj, ts_r, abs_tol=TOL), f"Single-hop R mismatch on {nid}"

    py_cascade, py_cascade_sys = compute_exposure(node_ids, edges, scores, crit, "cascade_extension")
    assert math.isclose(py_cascade_sys, fx["cascadeSys"], abs_tol=TOL), "Cascade system mismatch"
    for nid, (ej, rj) in py_cascade.items():
        ts_e, ts_r = fx["cascadeNodes"][nid]
        assert math.isclose(ej, ts_e, abs_tol=TOL), f"Cascade E mismatch on {nid}"
        assert math.isclose(rj, ts_r, abs_tol=TOL), f"Cascade R mismatch on {nid}"

    py_bayes = bayesian_posterior(fx["bayesPrior"], [tuple(p) for p in fx["bayesLikelihoods"]])
    assert math.isclose(py_bayes, fx["bayesPosterior"], abs_tol=TOL), "Bayesian posterior mismatch"

    top = fx["topAction"]
    py_prio = intervention_priority(top["exposureBefore"], top["exposureAfter"], top["effort"])
    assert math.isclose(py_prio, top["priorityScore"], abs_tol=TOL), "Intervention priority mismatch"

    print("PASS: Python <-> TypeScript parity verified within 1e-6 across all 16 nodes.")
    print(f"  Single-Hop S_k : py={py_single_sys:.6f}  ts={fx['singleSys']:.6f}")
    print(f"  Cascade    S_k : py={py_cascade_sys:.6f}  ts={fx['cascadeSys']:.6f}")
    print(f"  Bayes P(T|e)   : py={py_bayes:.6f}  ts={fx['bayesPosterior']:.6f}")
    print(f"  Top Priority   : py={py_prio:.6f}  ts={top['priorityScore']:.6f} ({top['actionId']})")


if __name__ == "__main__":
    main()
