import { describe, expect, it } from 'vitest'
import type { AggregatorMode, ExposureMode } from '../types/graph'

describe('Phase 0 environment and configuration contracts', () => {
  it('supports locked exposure and aggregator modes', () => {
    const defaultExposure: ExposureMode = 'pdf_single_hop'
    const altExposure: ExposureMode = 'cascade_extension'
    const defaultAggregator: AggregatorMode = 'weighted_mean'
    const altAggregators: AggregatorMode[] = ['peak_node', 'top_level_ops']

    expect(defaultExposure).toBe('pdf_single_hop')
    expect(altExposure).toBe('cascade_extension')
    expect(defaultAggregator).toBe('weighted_mean')
    expect(altAggregators).toHaveLength(2)
  })
})
