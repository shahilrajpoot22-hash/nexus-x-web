"""Standalone Python parity-check engine for NEXUS-X (no backend server).

Mirrors Section 3 formulas (A–F) from NEXUS_X_Hackathon_Idea_Submission.pdf using
only the Python standard library so hackathon evaluators can verify exact numerical
agreement with the React/TypeScript engine in src/lib/math/.
"""

from __future__ import annotations
from collections import deque
from typing import Dict, List, Tuple


def clamp_unit(value: float) -> float:
    return max(0.0, min(1.0, float(value)))


def noisy_or(terms: List[float]) -> float:
    survival = 1.0
    for term in terms:
        survival *= 1.0 - clamp_unit(term)
    return clamp_unit(1.0 - survival)


def topological_sort(node_ids: List[str], edges: List[Tuple[str, str, float]]) -> List[str]:
    in_degree: Dict[str, int] = {nid: 0 for nid in node_ids}
    outgoing: Dict[str, List[str]] = {nid: [] for nid in node_ids}
    for src, dst, _w in edges:
        outgoing[src].append(dst)
        in_degree[dst] += 1

    queue = deque(sorted(nid for nid in node_ids if in_degree[nid] == 0))
    order: List[str] = []
    while queue:
        cur = queue.popleft()
        order.append(cur)
        for nxt in outgoing[cur]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)
                queue = deque(sorted(queue))

    if len(order) != len(node_ids):
        raise ValueError("Graph contains a cycle; DAG required for exact topological pass.")
    return order


def compute_exposure(
    node_ids: List[str],
    edges: List[Tuple[str, str, float]],
    local_scores: Dict[str, float],
    criticality: Dict[str, float],
    mode: str = "pdf_single_hop",
) -> Tuple[Dict[str, Tuple[float, float]], float]:
    """Return ({node_id: (E_j, R_j)}, weighted_mean_S_k)."""
    incoming: Dict[str, List[Tuple[str, float]]] = {nid: [] for nid in node_ids}
    for src, dst, w in edges:
        incoming[dst].append((src, clamp_unit(w)))

    order = topological_sort(node_ids, edges)
    results: Dict[str, Tuple[float, float]] = {}

    for nid in order:
        terms = []
        for src, w in incoming[nid]:
            upstream = results[src][1] if mode == "cascade_extension" else clamp_unit(local_scores[src])
            terms.append(w * upstream)
        ej = noisy_or(terms)
        xj = clamp_unit(local_scores[nid])
        rj = clamp_unit(1.0 - (1.0 - xj) * (1.0 - ej))
        results[nid] = (ej, rj)

    num = sum(criticality[nid] * results[nid][1] for nid in node_ids)
    den = sum(criticality[nid] for nid in node_ids)
    sys_exposure = clamp_unit(num / den) if den > 0 else 0.0
    return results, sys_exposure


def bayesian_posterior(
    prior_t: float,
    likelihoods: List[Tuple[float, float]],
) -> float:
    """Compute exact Bayes posterior P(T | e) given pairs (P(e_m | T), P(e_m | not T))."""
    p_t = clamp_unit(prior_t)
    l_t = 1.0
    l_nt = 1.0
    for a, b in likelihoods:
        l_t *= a
        l_nt *= b
    num = l_t * p_t
    denom = num + l_nt * (1.0 - p_t)
    return num / denom if denom > 0 else p_t


def intervention_priority(s_before: float, s_after: float, effort: float) -> float:
    if effort <= 0:
        raise ValueError("Effort must be positive.")
    return (s_before - s_after) / effort
