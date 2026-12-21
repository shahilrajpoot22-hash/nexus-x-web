import type { InterventionAction } from '../types/scenario'

/**
 * Hypothetical inspection, testing, and verification actions (PDF Section 3.F).
 * Effort values are normalised synthetic units (1 = very light check, 10 = major audit).
 * These actions compare modelled exposure reduction only; they do NOT authorise
 * maintenance or replace qualified railway engineering judgement.
 */
export const INTERVENTION_ACTIONS: InterventionAction[] = [
  {
    id: 'ACT-PWR03-TRANSFER',
    title: 'Verify Backup Power Transfer',
    description:
      'Hypothetical inspection/test of Backup Power / UPS Unit (PWR-03) failover readiness and battery state assumption.',
    targetType: 'node',
    effort: 2.0,
    nodeAdjustments: {
      'PWR-03': { scoreMultiplier: 0.25, probMultiplier: 0.30 },
    },
    caveat: 'Synthetic modelling assumption; actual UPS testing requires authorised engineering procedures.',
  },
  {
    id: 'ACT-COM02-LINK',
    title: 'Inspect Comms Link Beta Redundancy',
    description:
      'Hypothetical check of intermittent degradation on Radio / Comms Link Beta (COM-02) and handoff reliability.',
    targetType: 'node',
    effort: 2.5,
    nodeAdjustments: {
      'COM-02': { scoreMultiplier: 0.30, probMultiplier: 0.35 },
    },
    caveat: 'Illustrative action effect only; real radio diagnostics require operator telemetry.',
  },
  {
    id: 'ACT-DUAL-PAIR-CHECK',
    title: 'Coordinated UPS + Comms Verification',
    description:
      'Combined hypothetical verification targeting both Backup Power (PWR-03) and Comms Link Beta (COM-02) dependencies.',
    targetType: 'composite',
    effort: 4.0,
    nodeAdjustments: {
      'PWR-03': { scoreMultiplier: 0.25, probMultiplier: 0.30 },
      'COM-02': { scoreMultiplier: 0.30, probMultiplier: 0.35 },
    },
    caveat: 'Assumes independent synthetic effort summation for prototype comparison.',
  },
  {
    id: 'ACT-EDGE-COM02-OPS01',
    title: 'Test OCC Alternate Comms Path',
    description:
      'Hypothetical dependency-decoupling verification lowering assumed coupling weight from COM-02 into OCC Desk (OPS-01).',
    targetType: 'edge',
    effort: 3.0,
    edgeAdjustments: {
      'E-COM02-OPS01': { weightMultiplier: 0.45 },
    },
    caveat: 'Models architectural redundancy improvement as a synthetic edge-weight change.',
  },
  {
    id: 'ACT-SIG01-DIAG',
    title: 'Audit Interlocking Dependency Links',
    description:
      'Hypothetical verification checking local interlocking condition (SIG-01) and its backup-power coupling weight.',
    targetType: 'composite',
    effort: 5.0,
    nodeAdjustments: {
      'SIG-01': { scoreMultiplier: 0.35, probMultiplier: 0.40 },
    },
    edgeAdjustments: {
      'E-PWR03-SIG01': { weightMultiplier: 0.55 },
    },
    caveat: 'Does not replace formal railway signalling safety assurance or IEC/EN compliance.',
  },
  {
    id: 'ACT-PWR01-FEEDER',
    title: 'Inspect Primary Grid Feeder Alpha',
    description:
      'Hypothetical assessment of primary electrical feeder (PWR-01) stability and upstream disturbance exposure.',
    targetType: 'node',
    effort: 6.0,
    nodeAdjustments: {
      'PWR-01': { scoreMultiplier: 0.30, probMultiplier: 0.35 },
    },
    caveat: 'High-effort synthetic action intended to contrast with targeted lower-effort checks.',
  },
  {
    id: 'ACT-FULL-CORRIDOR',
    title: 'Broad Multi-Subsystem Inspection',
    description:
      'Hypothetical comprehensive audit spanning power, communications, and trackside occupancy nodes.',
    targetType: 'composite',
    effort: 9.0,
    nodeAdjustments: {
      'PWR-01': { scoreMultiplier: 0.45, probMultiplier: 0.50 },
      'PWR-02': { scoreMultiplier: 0.40, probMultiplier: 0.45 },
      'PWR-03': { scoreMultiplier: 0.30, probMultiplier: 0.35 },
      'COM-01': { scoreMultiplier: 0.40, probMultiplier: 0.45 },
      'COM-02': { scoreMultiplier: 0.35, probMultiplier: 0.40 },
      'SIG-02': { scoreMultiplier: 0.40, probMultiplier: 0.45 },
    },
    caveat: 'Demonstrates diminishing priority-per-unit-effort when effort cost scales rapidly.',
  },
]
