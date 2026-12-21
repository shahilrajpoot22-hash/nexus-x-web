from __future__ import annotations

import math

from app.core.config import settings
from app.core.errors import InvalidCptError, InvalidEvidenceError
from app.engine.exposure import clamp_unit
from app.schemas.bayesian import (
    BayesianPosteriorResponse,
    BayesianSensitivityPoint,
    BayesianSpecInput,
    LikelihoodTriple,
)
from app.schemas.graph import ComponentState


def _normalize_triple(t: LikelihoodTriple) -> dict[ComponentState, float]:
    n = t.normal if math.isfinite(t.normal) and t.normal > 0 else 0.0
    d = t.degraded if math.isfinite(t.degraded) and t.degraded > 0 else 0.0
    f = t.failed if math.isfinite(t.failed) and t.failed > 0 else 0.0
    total = n + d + f
    if total <= 0.0:
        return {"normal": 1.0, "degraded": 0.0, "failed": 0.0}
    return {"normal": n / total, "degraded": d / total, "failed": f / total}


def validate_bayesian_spec(spec: BayesianSpecInput) -> list[str]:
    """Validate Bayesian prior and CPT row probability axioms (sum = 1.0 ± tolerance)."""
    errors: list[str] = []
    tol = settings.prob_sum_tolerance

    if not math.isfinite(spec.prior_t) or spec.prior_t < 0.0 or spec.prior_t > 1.0:
        errors.append(f"Prior P(T) must be in [0, 1], received {spec.prior_t}.")

    seen_ids: set[str] = set()
    for node in spec.evidence_nodes:
        if node.node_id in seen_ids:
            errors.append(f"Duplicate evidence node ID '{node.node_id}'.")
        seen_ids.add(node.node_id)

        sum_t = node.likelihood_given_t.normal + node.likelihood_given_t.degraded + node.likelihood_given_t.failed
        sum_nt = (
            node.likelihood_given_not_t.normal
            + node.likelihood_given_not_t.degraded
            + node.likelihood_given_not_t.failed
        )
        if abs(sum_t - 1.0) > tol:
            errors.append(f"{node.node_id} P(state | T) sums to {sum_t:.6f}, expected 1.0.")
        if abs(sum_nt - 1.0) > tol:
            errors.append(f"{node.node_id} P(state | ¬T) sums to {sum_nt:.6f}, expected 1.0.")

    return errors


def compute_bayesian_posterior(
    spec: BayesianSpecInput,
    evidence: dict[str, ComponentState],
    override_prior_t: float | None = None,
    sensitivity_steps: int = 19,
    strict_cpt: bool = True,
) -> BayesianPosteriorResponse:
    """Exact Bayes theorem update matching PDF §3.D and TS src/lib/math/bayesian.ts."""
    if strict_cpt:
        errors = validate_bayesian_spec(spec)
        if errors:
            raise InvalidCptError(
                "Custom Bayesian CPT violates probability axioms.",
                details={"errors": errors},
            )

    valid_node_ids = {n.node_id for n in spec.evidence_nodes}
    unknown = sorted(set(evidence.keys()) - valid_node_ids)
    if unknown:
        raise InvalidEvidenceError(
            f"Unknown Bayesian evidence node ID(s): {', '.join(unknown)}.",
            details={"allowed_nodes": sorted(valid_node_ids)},
        )

    prior_t = clamp_unit(override_prior_t if override_prior_t is not None else spec.prior_t)
    prior_not_t = 1.0 - prior_t

    likelihood_given_t = 1.0
    likelihood_given_not_t = 1.0
    clean_evidence: dict[str, ComponentState] = {}

    for node in spec.evidence_nodes:
        observed = evidence.get(node.node_id)
        if observed is None:
            continue
        clean_evidence[node.node_id] = observed
        norm_t = _normalize_triple(node.likelihood_given_t)
        norm_nt = _normalize_triple(node.likelihood_given_not_t)
        likelihood_given_t *= norm_t[observed]
        likelihood_given_not_t *= norm_nt[observed]

    numerator = likelihood_given_t * prior_t
    evidence_probability = numerator + likelihood_given_not_t * prior_not_t
    posterior_t = clamp_unit(numerator / evidence_probability) if evidence_probability > 0.0 else prior_t

    # Prior sensitivity curve matching TS sweep across [0.02, 0.90]
    steps = max(2, int(sensitivity_steps))
    min_prior, max_prior = 0.02, 0.90
    sensitivity_curve: list[BayesianSensitivityPoint] = []
    for i in range(steps):
        p = min_prior + ((max_prior - min_prior) * i) / (steps - 1)
        num_i = likelihood_given_t * p
        ev_i = num_i + likelihood_given_not_t * (1.0 - p)
        post_i = clamp_unit(num_i / ev_i) if ev_i > 0.0 else p
        sensitivity_curve.append(
            BayesianSensitivityPoint(prior_t=round(p, 4), posterior_t=post_i)
        )

    return BayesianPosteriorResponse(
        spec_id=spec.id,
        target_event_label=spec.target_event_label,
        prior_t=prior_t,
        likelihood_given_t=likelihood_given_t,
        likelihood_given_not_t=likelihood_given_not_t,
        evidence_probability=evidence_probability,
        posterior_t=posterior_t,
        evidence=clean_evidence,
        sensitivity_curve=sensitivity_curve,
    )
