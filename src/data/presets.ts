import type { NodeCondition, NodeStateDistribution } from '../types/graph'
import type { ScenarioPreset } from '../types/scenario'
import { SYNTH_METRO_16 } from './synthMetro16'

function deriveDistribution(score: number): NodeStateDistribution {
  const s = Math.max(0, Math.min(1, score))
  // Illustrative synthetic mapping from local condition score x_i to discrete prior probabilities
  if (s <= 0.1) {
    return { normal: 0.90, degraded: 0.08, failed: 0.02 }
  }
  if (s <= 0.25) {
    const degraded = 0.14 + s * 0.6
    const failed = 0.03 + s * 0.1
    return {
      normal: Number((1 - degraded - failed).toFixed(4)),
      degraded: Number(degraded.toFixed(4)),
      failed: Number(failed.toFixed(4)),
    }
  }
  if (s <= 0.55) {
    const degraded = 0.42 + (s - 0.25) * 0.35
    const failed = 0.08 + (s - 0.25) * 0.45
    const normal = Math.max(0.05, 1 - degraded - failed)
    const total = normal + degraded + failed
    return {
      normal: Number((normal / total).toFixed(4)),
      degraded: Number((degraded / total).toFixed(4)),
      failed: Number((failed / total).toFixed(4)),
    }
  }
  const failed = Math.min(0.82, 0.28 + (s - 0.55) * 1.1)
  const degraded = Math.min(0.45, 0.92 - failed)
  const normal = Math.max(0.02, 1 - degraded - failed)
  const total = normal + degraded + failed
  return {
    normal: Number((normal / total).toFixed(4)),
    degraded: Number((degraded / total).toFixed(4)),
    failed: Number((failed / total).toFixed(4)),
  }
}

function makeConditions(overrides: Record<string, number>, defaultScore = 0.05): Record<string, NodeCondition> {
  const conditions: Record<string, NodeCondition> = {}
  for (const node of SYNTH_METRO_16.nodes) {
    const score = Number((overrides[node.id] ?? defaultScore).toFixed(4))
    const distribution = deriveDistribution(score)
    conditions[node.id] = {
      score,
      degradedProbability: Number((distribution.degraded + distribution.failed).toFixed(4)),
      distribution,
      provenance: 'synthetic_default',
    }
  }
  return conditions
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'baseline_nominal',
    name: 'Baseline Nominal',
    shortName: 'Nominal',
    tagline: 'All synthetic subsystems operating with minimal degradation.',
    description:
      'Reference baseline where all 16 synthetic components hold low condition scores (0.02–0.08). Establishes the quiet benchmark for comparing interacting scenarios.',
    isPlantedInteraction: false,
    plantedTargetNodeIds: [],
    conditions: makeConditions(
      {
        'PWR-01': 0.04,
        'PWR-02': 0.03,
        'PWR-03': 0.05,
        'COM-01': 0.04,
        'COM-02': 0.06,
        'COM-03': 0.04,
        'STN-01': 0.05,
        'STN-02': 0.04,
        'STN-03': 0.08,
        'STN-04': 0.05,
        'SIG-01': 0.03,
        'SIG-02': 0.04,
        'SIG-03': 0.03,
        'OPS-01': 0.04,
        'OPS-02': 0.05,
        'OPS-03': 0.02,
      },
      0.04,
    ),
  },
  {
    id: 'hidden_interaction_pdf',
    name: 'Hidden Interaction (PDF Hypothetical)',
    shortName: 'Hidden Pair',
    tagline: 'Moderate COM-02 + PWR-03 degradations elevate OPS-01 & SIG-01.',
    description:
      'Hypothetical illustrative scenario adapted from PDF page 2: radio/comms link beta (COM-02) shows intermittent moderate degradation (x = 0.45) while backup power (PWR-03) shows reduced availability (x = 0.42). Alone, neither crosses a severe threshold, yet dependent nodes OPS-01 and SIG-01 jump to the top of NEXUS-X rankings despite low local scores.',
    isPlantedInteraction: true,
    isPdfHypothetical: true,
    plantedTargetNodeIds: ['OPS-01', 'SIG-01'],
    conditions: makeConditions(
      {
        'PWR-01': 0.05,
        'PWR-02': 0.06,
        'PWR-03': 0.42, // Moderate backup-power reduction (PDF pair A)
        'COM-01': 0.08,
        'COM-02': 0.45, // Moderate comms degradation (PDF pair B)
        'COM-03': 0.09,
        'STN-01': 0.14,
        'STN-02': 0.11,
        'STN-03': 0.19, // Local noise above OPS-01 & SIG-01 to challenge baseline ranking
        'STN-04': 0.16,
        'SIG-01': 0.07, // Low local score — hidden downstream elevation!
        'SIG-02': 0.08,
        'SIG-03': 0.06,
        'OPS-01': 0.08, // Low local score — hidden downstream elevation!
        'OPS-02': 0.10,
        'OPS-03': 0.06,
      },
      0.06,
    ),
  },
  {
    id: 'power_feeder_cascade',
    name: 'Power Feeder Cascade',
    shortName: 'Feeder Fault',
    tagline: 'Primary grid feeder degradation radiating across dependent layers.',
    description:
      'Synthetic upstream disturbance originating at Grid Feeder Alpha (PWR-01 = 0.78) with mild reserve stress on Backup Power (PWR-03 = 0.30). Highlights how root power degradation elevates Traction Bus, Fibre Backbone, and Station SCADA simultaneously.',
    isPlantedInteraction: true,
    plantedTargetNodeIds: ['PWR-02', 'STN-01', 'COM-01'],
    conditions: makeConditions(
      {
        'PWR-01': 0.78, // Severe upstream synthetic disturbance
        'PWR-02': 0.12,
        'PWR-03': 0.30,
        'COM-01': 0.10,
        'COM-02': 0.12,
        'COM-03': 0.08,
        'STN-01': 0.10,
        'STN-02': 0.09,
        'STN-03': 0.15,
        'STN-04': 0.11,
        'SIG-01': 0.08,
        'SIG-02': 0.07,
        'SIG-03': 0.06,
        'OPS-01': 0.07,
        'OPS-02': 0.06,
        'OPS-03': 0.05,
      },
      0.07,
    ),
  },
  {
    id: 'triple_moderate_storm',
    name: 'Triple Moderate Interaction',
    shortName: 'Triple Fault',
    tagline: 'Three moderate faults compound non-linearly at Signalling & Operations.',
    description:
      'Synthetic multi-subsystem stress scenario introducing three moderate faults below critical alert thresholds: Traction Bus (PWR-02 = 0.44), Core Fibre (COM-01 = 0.46), and Track Circuit (SIG-02 = 0.40). Demonstrates Noisy-OR compounding at SIG-01 and STN-01.',
    isPlantedInteraction: true,
    plantedTargetNodeIds: ['SIG-01', 'STN-01', 'SIG-03'],
    conditions: makeConditions(
      {
        'PWR-01': 0.12,
        'PWR-02': 0.44, // Moderate fault 1
        'PWR-03': 0.24,
        'COM-01': 0.46, // Moderate fault 2
        'COM-02': 0.22,
        'COM-03': 0.14,
        'STN-01': 0.09, // Low local, pushed up by COM-01 + PWR-01
        'STN-02': 0.12,
        'STN-03': 0.17,
        'STN-04': 0.14,
        'SIG-01': 0.06, // Low local, pushed up by PWR-03 + COM-01 + COM-02 + SIG-02
        'SIG-02': 0.40, // Moderate fault 3
        'SIG-03': 0.09,
        'OPS-01': 0.09,
        'OPS-02': 0.11,
        'OPS-03': 0.08,
      },
      0.08,
    ),
  },
  {
    id: 'post_intervention_verification',
    name: 'Post-Intervention Verification',
    shortName: 'Post-Action',
    tagline: 'Hidden Interaction preset after verifying Backup Power & Comms Link.',
    description:
      'Synthetic follow-up comparison to the PDF Hypothetical scenario assuming hypothetical inspection/verification reduced PWR-03 (0.42 → 0.10) and COM-02 (0.45 → 0.14) condition assumptions. Used strictly for side-by-side modelled delta comparison.',
    isPlantedInteraction: false,
    plantedTargetNodeIds: [],
    conditions: makeConditions(
      {
        'PWR-01': 0.05,
        'PWR-02': 0.06,
        'PWR-03': 0.10, // After hypothetical verification
        'COM-01': 0.08,
        'COM-02': 0.14, // After hypothetical verification
        'COM-03': 0.09,
        'STN-01': 0.14,
        'STN-02': 0.11,
        'STN-03': 0.19,
        'STN-04': 0.16,
        'SIG-01': 0.07,
        'SIG-02': 0.08,
        'SIG-03': 0.06,
        'OPS-01': 0.08,
        'OPS-02': 0.10,
        'OPS-03': 0.06,
      },
      0.06,
    ),
  },
]

export const DEFAULT_PRESET_ID = 'hidden_interaction_pdf'

export function getPresetById(id: string): ScenarioPreset {
  return SCENARIO_PRESETS.find((preset) => preset.id === id) ?? SCENARIO_PRESETS[0]
}
