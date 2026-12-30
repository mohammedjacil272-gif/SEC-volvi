import { ArrowRight, CheckCircle2, Play } from 'lucide-react'

export function SemanticMarkerLegend() {
  return (
    <div className="px-gutter-md py-gutter-xs rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 flex flex-wrap items-center gap-x-gutter-lg gap-y-1 text-[11px] text-light-on-surface-variant">
      <span className="font-mono uppercase tracking-wider font-semibold text-light-on-surface">
        Semantic Markers:
      </span>
      <span className="inline-flex items-center gap-1">
        <Play className="w-3 h-3 text-brand-blue" aria-hidden="true" />
        <span className="font-mono text-light-on-surface">START</span>
        <span>— Begin NOT_STARTED stage (server clock)</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <CheckCircle2
          className="w-3 h-3 text-light-tertiary"
          aria-hidden="true"
        />
        <span className="font-mono text-light-on-surface">END</span>
        <span>— Complete IN_PROGRESS stage</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <ArrowRight className="w-3 h-3 text-brand-cobalt" aria-hidden="true" />
        <span className="font-mono text-light-on-surface">END_AND_NEXT</span>
        <span>— Complete &amp; auto-start next eligible stage(s)</span>
      </span>
    </div>
  )
}
