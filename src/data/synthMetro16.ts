import type { DependencyEdge, MetroGraph, MetroNode } from '../types/graph'

/**
 * SYNTH-METRO-16 — Synthetic 16-node, 5-layer Directed Acyclic Graph (DAG).
 * All components, 3D layout coordinates, dependency weights w_ij, and criticality
 * weights c_j are illustrative synthetic assumptions for offline research and
 * demonstration. They do NOT represent any real UPMRC asset, map, or measurement.
 */
const NODES: MetroNode[] = [
  // Layer 1: Power Supply
  {
    id: 'PWR-01',
    label: 'Grid Feeder Alpha',
    shortLabel: 'Grid Feeder',
    subsystem: 'power',
    layer: 1,
    position: { x: -4.2, y: -4.0, z: 0.4 },
    criticalityWeight: 1.4,
    description: 'Synthetic upstream primary electrical feeder supplying traction and station buses.',
    provenance: 'synthetic_default',
  },
  {
    id: 'PWR-02',
    label: 'Traction Substation Bus',
    shortLabel: 'Traction Bus',
    subsystem: 'power',
    layer: 1,
    position: { x: 0.0, y: -4.0, z: -0.6 },
    criticalityWeight: 1.5,
    description: 'Synthetic traction power bus feeding wayside signalling loads and train propulsion.',
    provenance: 'synthetic_default',
  },
  {
    id: 'PWR-03',
    label: 'Backup Power / UPS Unit',
    shortLabel: 'Backup UPS',
    subsystem: 'power',
    layer: 1,
    position: { x: 4.2, y: -4.0, z: 0.5 },
    criticalityWeight: 1.3,
    description: 'Synthetic reserve battery/UPS source supporting critical comms, interlocking, and OCC desks.',
    provenance: 'synthetic_default',
  },

  // Layer 2: Communications
  {
    id: 'COM-01',
    label: 'Core Fibre Backbone',
    shortLabel: 'Fibre Core',
    subsystem: 'communications',
    layer: 2,
    position: { x: -3.8, y: -2.0, z: -0.5 },
    criticalityWeight: 1.3,
    description: 'Synthetic primary station-to-control optical communication trunk.',
    provenance: 'synthetic_default',
  },
  {
    id: 'COM-02',
    label: 'Radio / Comms Link Beta',
    shortLabel: 'Comms Link β',
    subsystem: 'communications',
    layer: 2,
    position: { x: 0.4, y: -2.0, z: 0.9 },
    criticalityWeight: 1.2,
    description: 'Synthetic train-to-wayside/OCC radio communication link (PDF hypothetical pair B).',
    provenance: 'synthetic_default',
  },
  {
    id: 'COM-03',
    label: 'Redundant Telemetry Relay',
    shortLabel: 'Telemetry Relay',
    subsystem: 'communications',
    layer: 2,
    position: { x: 4.0, y: -2.0, z: -0.4 },
    criticalityWeight: 1.0,
    description: 'Synthetic secondary monitoring relay bridging station equipment and coordination.',
    provenance: 'synthetic_default',
  },

  // Layer 3: Station Equipment
  {
    id: 'STN-01',
    label: 'Station SCADA Panel',
    shortLabel: 'SCADA Panel',
    subsystem: 'station',
    layer: 3,
    position: { x: -4.6, y: 0.0, z: 0.6 },
    criticalityWeight: 1.2,
    description: 'Synthetic local supervisory monitoring panel aggregating station equipment status.',
    provenance: 'synthetic_default',
  },
  {
    id: 'STN-02',
    label: 'Platform Screen Interface',
    shortLabel: 'PSD Interface',
    subsystem: 'station',
    layer: 3,
    position: { x: -1.5, y: 0.0, z: -0.9 },
    criticalityWeight: 1.1,
    description: 'Synthetic interface synchronizing platform screen doors with train stop readiness.',
    provenance: 'synthetic_default',
  },
  {
    id: 'STN-03',
    label: 'Ventilation & Auxiliary Systems',
    shortLabel: 'Aux Ventilation',
    subsystem: 'station',
    layer: 3,
    position: { x: 1.6, y: 0.0, z: 0.8 },
    criticalityWeight: 0.9,
    description: 'Synthetic station environmental and auxiliary mechanical support subsystem.',
    provenance: 'synthetic_default',
  },
  {
    id: 'STN-04',
    label: 'Station Lighting & Emergency Power',
    shortLabel: 'Emergency Light',
    subsystem: 'station',
    layer: 3,
    position: { x: 4.6, y: 0.0, z: -0.3 },
    criticalityWeight: 1.0,
    description: 'Synthetic station emergency lighting and essential passenger-area backup load.',
    provenance: 'synthetic_default',
  },

  // Layer 4: Signalling
  {
    id: 'SIG-01',
    label: 'Trackside Interlocking Unit',
    shortLabel: 'Interlocking',
    subsystem: 'signalling',
    layer: 4,
    position: { x: -3.5, y: 2.0, z: -0.3 },
    criticalityWeight: 1.8,
    description: 'Synthetic route-locking logic unit coordinating safe movement authority conditions.',
    provenance: 'synthetic_default',
  },
  {
    id: 'SIG-02',
    label: 'Axle Counter / Track Circuit',
    shortLabel: 'Track Circuit',
    subsystem: 'signalling',
    layer: 4,
    position: { x: 0.0, y: 2.0, z: 0.9 },
    criticalityWeight: 1.5,
    description: 'Synthetic track-section occupancy detection input feeding interlocking and dispatch.',
    provenance: 'synthetic_default',
  },
  {
    id: 'SIG-03',
    label: 'Wayside Signal Controller',
    shortLabel: 'Signal Ctrl',
    subsystem: 'signalling',
    layer: 4,
    position: { x: 3.6, y: 2.0, z: -0.5 },
    criticalityWeight: 1.6,
    description: 'Synthetic controller converting interlocking state into wayside movement authority.',
    provenance: 'synthetic_default',
  },

  // Layer 5: Train Operations
  {
    id: 'OPS-01',
    label: 'OCC Coordination Desk',
    shortLabel: 'OCC Desk',
    subsystem: 'operations',
    layer: 5,
    position: { x: -3.2, y: 4.0, z: 0.3 },
    criticalityWeight: 1.9,
    description: 'Synthetic operational coordination hub relying on communications and backup power.',
    provenance: 'synthetic_default',
  },
  {
    id: 'OPS-02',
    label: 'Timetable / Headway Dispatch',
    shortLabel: 'Headway Dispatch',
    subsystem: 'operations',
    layer: 5,
    position: { x: 3.2, y: 4.0, z: 0.2 },
    criticalityWeight: 1.7,
    description: 'Synthetic headway regulation and service recovery planning function.',
    provenance: 'synthetic_default',
  },
  {
    id: 'OPS-03',
    label: 'Train Movement Readiness',
    shortLabel: 'Train Readiness',
    subsystem: 'operations',
    layer: 5,
    position: { x: 0.0, y: 4.6, z: -0.7 },
    criticalityWeight: 2.2,
    description: 'Top-level synthetic operational readiness indicator (target event T).',
    provenance: 'synthetic_default',
  },
]

const EDGES: DependencyEdge[] = [
  // Power -> Power (intra-layer feed, strict DAG ordering)
  {
    id: 'E-PWR01-PWR02',
    source: 'PWR-01',
    target: 'PWR-02',
    weight: 0.72,
    rationale: 'Synthetic traction bus depends on primary grid feeder supply.',
    provenance: 'synthetic_default',
  },

  // Power -> Communications
  {
    id: 'E-PWR01-COM01',
    source: 'PWR-01',
    target: 'COM-01',
    weight: 0.56,
    rationale: 'Primary optical trunk depends on sustained station/grid feed.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-PWR03-COM02',
    source: 'PWR-03',
    target: 'COM-02',
    weight: 0.52,
    rationale: 'Radio link beta relies on backup power during supply transients.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-PWR03-COM03',
    source: 'PWR-03',
    target: 'COM-03',
    weight: 0.62,
    rationale: 'Telemetry relay draws failover support from UPS unit.',
    provenance: 'synthetic_default',
  },

  // Power -> Station Equipment
  {
    id: 'E-PWR01-STN01',
    source: 'PWR-01',
    target: 'STN-01',
    weight: 0.60,
    rationale: 'Station SCADA panel requires stable feeder availability.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-PWR02-STN03',
    source: 'PWR-02',
    target: 'STN-03',
    weight: 0.55,
    rationale: 'Auxiliary ventilation shares station electrical bus capacity.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-PWR03-STN04',
    source: 'PWR-03',
    target: 'STN-04',
    weight: 0.68,
    rationale: 'Emergency lighting directly depends on backup UPS readiness.',
    provenance: 'synthetic_default',
  },

  // Power -> Signalling
  {
    id: 'E-PWR02-SIG02',
    source: 'PWR-02',
    target: 'SIG-02',
    weight: 0.58,
    rationale: 'Trackside occupancy circuits depend on regulated traction/wayside power.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-PWR03-SIG01',
    source: 'PWR-03',
    target: 'SIG-01',
    weight: 0.72,
    rationale: 'Interlocking reserve availability relies on backup power/UPS (PDF pair A).',
    provenance: 'synthetic_default',
  },

  // Power -> Train Operations (direct reserve power dependency for OCC continuity)
  {
    id: 'E-PWR03-OPS01',
    source: 'PWR-03',
    target: 'OPS-01',
    weight: 0.70,
    rationale: 'OCC desk continuity relies directly on backup power availability (PDF pair A).',
    provenance: 'synthetic_default',
  },

  // Communications -> Station Equipment
  {
    id: 'E-COM01-STN01',
    source: 'COM-01',
    target: 'STN-01',
    weight: 0.66,
    rationale: 'Local SCADA exchanges telemetry across the core fibre backbone.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-COM03-STN02',
    source: 'COM-03',
    target: 'STN-02',
    weight: 0.48,
    rationale: 'Platform screen interface receives remote diagnostic relay signals.',
    provenance: 'synthetic_default',
  },

  // Communications -> Signalling
  {
    id: 'E-COM01-SIG01',
    source: 'COM-01',
    target: 'SIG-01',
    weight: 0.64,
    rationale: 'Interlocking status links propagate across the optical backbone.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-COM02-SIG01',
    source: 'COM-02',
    target: 'SIG-01',
    weight: 0.66,
    rationale: 'Interlocking coordination uses radio/comms link beta (PDF pair B).',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-COM02-SIG03',
    source: 'COM-02',
    target: 'SIG-03',
    weight: 0.54,
    rationale: 'Wayside signal updates depend partly on train-wayside radio link.',
    provenance: 'synthetic_default',
  },

  // Communications -> Train Operations
  {
    id: 'E-COM02-OPS01',
    source: 'COM-02',
    target: 'OPS-01',
    weight: 0.78,
    rationale: 'OCC coordination depends directly on radio/comms link beta (PDF pair B).',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-COM03-OPS02',
    source: 'COM-03',
    target: 'OPS-02',
    weight: 0.50,
    rationale: 'Headway dispatch draws auxiliary station timing from telemetry relay.',
    provenance: 'synthetic_default',
  },

  // Station Equipment -> Signalling
  {
    id: 'E-STN01-SIG02',
    source: 'STN-01',
    target: 'SIG-02',
    weight: 0.46,
    rationale: 'SCADA panel provides local condition monitoring context to track circuits.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-STN02-SIG03',
    source: 'STN-02',
    target: 'SIG-03',
    weight: 0.62,
    rationale: 'Wayside departure authority coordinates with platform screen door status.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-STN04-OPS01',
    source: 'STN-04',
    target: 'OPS-01',
    weight: 0.34,
    rationale: 'Emergency station power alarms feed situational visibility at OCC.',
    provenance: 'synthetic_default',
  },

  // Signalling -> Signalling (intra-layer DAG)
  {
    id: 'E-SIG02-SIG01',
    source: 'SIG-02',
    target: 'SIG-01',
    weight: 0.70,
    rationale: 'Interlocking logic depends on accurate track occupancy inputs.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-SIG01-SIG03',
    source: 'SIG-01',
    target: 'SIG-03',
    weight: 0.80,
    rationale: 'Wayside signal controller executes route commands from interlocking.',
    provenance: 'synthetic_default',
  },

  // Signalling -> Train Operations
  {
    id: 'E-SIG01-OPS03',
    source: 'SIG-01',
    target: 'OPS-03',
    weight: 0.82,
    rationale: 'Overall train movement readiness requires healthy interlocking integrity.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-SIG03-OPS03',
    source: 'SIG-03',
    target: 'OPS-03',
    weight: 0.76,
    rationale: 'Movement authority outputs govern safe train dispatch readiness.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-SIG02-OPS02',
    source: 'SIG-02',
    target: 'OPS-02',
    weight: 0.60,
    rationale: 'Headway spacing relies on reliable occupancy detection signals.',
    provenance: 'synthetic_default',
  },

  // Train Operations -> Top-Level Train Readiness (intra-layer DAG)
  {
    id: 'E-OPS01-OPS03',
    source: 'OPS-01',
    target: 'OPS-03',
    weight: 0.74,
    rationale: 'Operational coordination desk supports resilient train movement readiness.',
    provenance: 'synthetic_default',
  },
  {
    id: 'E-OPS02-OPS03',
    source: 'OPS-02',
    target: 'OPS-03',
    weight: 0.62,
    rationale: 'Headway dispatch stability influences corridor-level readiness.',
    provenance: 'synthetic_default',
  },
]

export const SYNTH_METRO_16: MetroGraph = {
  id: 'SYNTH-METRO-16',
  name: 'Synthetic Metro-Like Network (16 Nodes)',
  description:
    'Clearly labelled synthetic 16-node, 5-layer DAG representing power, communications, station equipment, signalling, and train operations dependencies. Not derived from any real metro operator dataset.',
  nodes: NODES,
  edges: EDGES,
}

export const SUBSYSTEM_META = {
  power: { label: 'Power Supply', layer: 1, color: '#f59e0b', y: -4.0 },
  communications: { label: 'Communications', layer: 2, color: '#22d3ee', y: -2.0 },
  station: { label: 'Station Equipment', layer: 3, color: '#60a5fa', y: 0.0 },
  signalling: { label: 'Signalling', layer: 4, color: '#34d399', y: 2.0 },
  operations: { label: 'Train Operations', layer: 5, color: '#f1f5f9', y: 4.0 },
} as const

export const TOP_LEVEL_OPS_NODE_ID = 'OPS-03'
