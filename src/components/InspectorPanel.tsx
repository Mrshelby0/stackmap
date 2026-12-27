import type { Problem, Severity, Stack } from '../core/types'

interface Props {
  stack: Stack
  problems: Problem[]
  selected: string | null
  down: ReadonlySet<string>
  impact: Map<string, string[]>
  onSelect: (name: string | null) => void
  onRestartAll: () => void
  onGoToLine: (line: number) => void
}

const SEVERITY: Record<Severity, { label: string; color: string }> = {
  high: { label: 'Fix first', color: 'text-signal' },
  medium: { label: 'Fix soon', color: 'text-caution' },
  low: { label: 'Good to fix', color: 'text-mist' },
}

export function InspectorPanel({ stack, problems, selected, down, impact, onSelect, onRestartAll, onGoToLine }: Props) {
  const service = stack.services.find((s) => s.name === selected)
  const shown = service ? problems.filter((p) => p.services.includes(service.name)) : problems
  const lineOf = (p: Problem) => stack.services.find((s) => s.name === p.services[0])?.line ?? 1

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-4">
      {down.size > 0 && (
        <section aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg leading-6 font-semibold">
              {[...down].join(' and ')} {down.size > 1 ? 'are' : 'is'} down
            </h2>
            <button type="button" onClick={onRestartAll} className="h-10 shrink-0 rounded-[3px] border border-seam px-3 font-medium hover:bg-raised">
              Restart all
            </button>
          </div>
          {impact.size === 0 ? (
            <p className="mt-1 text-mist">Nothing else in this file depends on it.</p>
          ) : (
            <>
              <p className="mt-1 text-mist">
                {impact.size} of the other {stack.services.length - down.size} services could fail:
              </p>
              <ul className="mt-2 space-y-1.5">
                {[...impact].map(([name, trail]) => (
                  <li key={name}>
                    <strong className="font-semibold text-caution">{name}</strong> needs {trail.slice(1).join(', which needs ')}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {service && (
        <section>
          <div className="flex items-center justify-between gap-3">
            <h2 className="truncate text-lg font-semibold">{service.name}</h2>
            <button type="button" onClick={() => onSelect(null)} className="h-10 shrink-0 rounded-[3px] border border-seam px-3 font-medium hover:bg-raised">
              Show all
            </button>
          </div>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:break-words [&_dt]:text-mist">
            <dt>Runs</dt>
            <dd>{service.image ?? (service.builds ? 'Built from this project' : 'Not specified')}</dd>
            {service.command && <><dt>Command</dt><dd>{service.command}</dd></>}
            <dt>Ports</dt>
            <dd>{service.ports.map((p) => p.raw).join(', ') || 'None published'}</dd>
            <dt>Needs</dt>
            <dd>{stack.links.filter((l) => l.from === service.name).map((l) => l.to).join(', ') || 'Nothing'}</dd>
            <dt>Needed by</dt>
            <dd>{stack.links.filter((l) => l.to === service.name).map((l) => l.from).join(', ') || 'Nothing'}</dd>
            <dt>Settings</dt>
            <dd>{Object.keys(service.environment).join(', ') || 'None'}</dd>
          </dl>
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">
          {shown.length === 0 ? 'No problems found' : `${shown.length} ${shown.length === 1 ? 'problem' : 'problems'}${service ? ` involving ${service.name}` : ''}`}
        </h2>
        {shown.length === 0 && (
          <p className="mt-1 text-mist">This passes every check StackMap has. It can't see problems inside your code or images.</p>
        )}
        <ul className="mt-3 divide-y divide-seam border-t border-seam">
          {shown.map((p) => (
            <li key={`${p.rule}:${p.services}:${p.title}`} className="py-3">
              <button type="button" onClick={() => onSelect(p.services[0])} className="text-left hover:underline">
                <span className={`text-sm font-semibold ${SEVERITY[p.severity].color}`}>{SEVERITY[p.severity].label}</span>
                <span className="block leading-snug font-semibold">{p.title}</span>
              </button>
              <p className="mt-1 text-mist">{p.why}</p>
              <p className="mt-1.5">{p.fix}</p>
              <button type="button" onClick={() => onGoToLine(lineOf(p))} className="mt-2 h-10 shrink-0 rounded-[3px] border border-seam px-3 font-medium hover:bg-raised">
                Go to line {lineOf(p)}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
