import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { useNexusStore } from '../../store/useNexusStore'
import type { AnimationSpeed, WorkflowStep } from '../../store/useNexusStore'

const STEPS: Array<{ id: WorkflowStep; label: string; hint: string }> = [
  { id: 1, label: 'Components', hint: 'Define 16 synthetic nodes across 5 layers' },
  { id: 2, label: 'Dependencies', hint: 'Map 27 directed weighted edges w_ij' },
  { id: 3, label: 'Conditions', hint: 'Enter scenario scores x_i in [0, 1]' },
  { id: 4, label: 'Math Model', hint: 'Run Noisy-OR exposure E_j & R_j' },
  { id: 5, label: 'Risk + Actions', hint: 'View rank shifts & propagation paths' },
]

const SPEEDS: AnimationSpeed[] = [0.5, 1, 2]

export function WorkflowRail() {
  const workflowStep = useNexusStore((s) => s.workflowStep)
  const setWorkflowStep = useNexusStore((s) => s.setWorkflowStep)
  const propagationPlaying = useNexusStore((s) => s.propagationPlaying)
  const setPropagationPlaying = useNexusStore((s) => s.setPropagationPlaying)
  const replayPropagation = useNexusStore((s) => s.replayPropagation)
  const animationSpeed = useNexusStore((s) => s.animationSpeed)
  const setAnimationSpeed = useNexusStore((s) => s.setAnimationSpeed)
  const propagationLayer = useNexusStore((s) => s.propagationLayer)
  const setPropagationLayer = useNexusStore((s) => s.setPropagationLayer)
  const advancePropagationLayer = useNexusStore((s) => s.advancePropagationLayer)

  return (
    <div className="workflow-rail" role="region" aria-label="PDF workflow and propagation playback">
      <div className="workflow-steps" role="tablist" aria-label="Analysis workflow steps">
        {STEPS.map((step) => (
          <button
            key={step.id}
            id={`workflow-step-${step.id}`}
            type="button"
            role="tab"
            aria-selected={workflowStep === step.id}
            className="workflow-step-btn"
            data-active={workflowStep === step.id}
            title={step.hint}
            onClick={() => setWorkflowStep(step.id)}
          >
            <span className="workflow-step-num mono">{step.id}</span>
            <span className="workflow-step-label">{step.label}</span>
          </button>
        ))}
      </div>

      <div className="propagation-controls">
        <button
          id="btn-toggle-propagation"
          type="button"
          className="ctrl-icon-btn ctrl-primary-accent"
          aria-label={propagationPlaying ? 'Pause all animations' : 'Play animations'}
          aria-pressed={propagationPlaying}
          onClick={() => setPropagationPlaying(!propagationPlaying)}
        >
          {propagationPlaying ? <Pause size={13} /> : <Play size={13} />}
          <span>{propagationPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <button
          id="btn-replay-propagation"
          type="button"
          className="ctrl-icon-btn"
          title="Replay causal risk propagation wave in dependency order"
          aria-label="Replay risk propagation animation"
          onClick={replayPropagation}
        >
          <RotateCcw size={13} />
          <span>Replay</span>
        </button>

        <div className="speed-control" role="group" aria-label="Simulation animation speed">
          {SPEEDS.map((spd) => (
            <button
              key={spd}
              id={`btn-speed-${spd}`}
              type="button"
              className="speed-btn mono"
              data-active={animationSpeed === spd}
              aria-pressed={animationSpeed === spd}
              onClick={() => setAnimationSpeed(spd)}
            >
              {spd}×
            </button>
          ))}
        </div>

        <button
          id="btn-step-layer"
          type="button"
          className="ctrl-icon-btn"
          aria-label="Step risk propagation wave to next layer"
          onClick={() => advancePropagationLayer()}
        >
          <SkipForward size={13} />
          <span className="mono">L{propagationLayer}</span>
        </button>

        <div className="wave-dots" aria-label={`Active propagation wave through layer ${propagationLayer}`}>
          {[1, 2, 3, 4, 5].map((lvl) => (
            <button
              key={lvl}
              id={`wave-layer-${lvl}`}
              type="button"
              className="wave-dot"
              data-filled={lvl <= propagationLayer}
              title={`Focus propagation through Layer ${lvl}`}
              aria-label={`Set propagation wave to layer ${lvl}`}
              onClick={() => setPropagationLayer(lvl, true)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
