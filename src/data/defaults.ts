import type { ModelConfig } from '../types/scenario'

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  exposureMode: 'pdf_single_hop',
  aggregatorMode: 'weighted_mean',
  thresholdTau: 0.55,
  trialCount: 2000,
  seed: 20261222,
}

export const NETWORK_METADATA = {
  id: 'SYNTH-METRO-16',
  name: 'Synthetic Metro-Like Network (16 Nodes)',
  layers: 5,
  nodeCount: 16,
  pythonParityStatus: 'Planned standalone verification script (Phase 5)',
} as const
