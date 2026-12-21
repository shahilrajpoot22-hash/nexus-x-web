import { runMonteCarloSimulation } from '../math/monteCarlo'
import type { MonteCarloOptions } from '../math/monteCarlo'
import type { MetroGraph, NodeCondition } from '../../types/graph'
import type { MonteCarloResult } from '../../types/simulation'

export interface MonteCarloWorkerRequest {
  requestId: number
  graph: MetroGraph
  conditions: Record<string, NodeCondition>
  options: MonteCarloOptions
}

export interface MonteCarloWorkerResponse {
  requestId: number
  result?: MonteCarloResult
  error?: string
}

self.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  const { requestId, graph, conditions, options } = event.data
  try {
    const result = runMonteCarloSimulation(graph, conditions, options)
    const payload: MonteCarloWorkerResponse = { requestId, result }
    self.postMessage(payload)
  } catch (err) {
    const payload: MonteCarloWorkerResponse = {
      requestId,
      error: err instanceof Error ? err.message : 'Monte Carlo worker failed',
    }
    self.postMessage(payload)
  }
}
