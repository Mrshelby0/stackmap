import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import { flushSync } from 'react-dom'
import { FilePanel } from './components/FilePanel'
import { InspectorPanel } from './components/InspectorPanel'
import { StackCanvas } from './components/StackCanvas'
import { findImpact } from './core/impact'
import { parseCompose } from './core/parse'
import { findProblems } from './core/rules'
import type { Stack } from './core/types'
import { EXAMPLES } from './examples'

type Tab = 'file' | 'map' | 'problems'

const firstResult = parseCompose(EXAMPLES[0].source)
const firstStack: Stack = firstResult.ok ? firstResult.stack : { services: [], links: [], missing: [] }

const wide = window.matchMedia('(min-width: 1100px)')
const watchWide = (notify: () => void) => {
  wide.addEventListener('change', notify)
  return () => wide.removeEventListener('change', notify)
}

export default function App() {
  // Only these pieces are stored. Problems and impact are worked out from them below,
  // so they can never disagree with the file on screen.
  const [source, setSource] = useState(EXAMPLES[0].source)
  const [stack, setStack] = useState(firstStack)
  const [error, setError] = useState<{ message: string; line?: number } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [down, setDown] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState<Tab>('map')
  const editor = useRef<HTMLTextAreaElement>(null)
  const isWide = useSyncExternalStore(watchWide, () => wide.matches)

  const problems = useMemo(() => findProblems(stack), [stack])
  const impact = useMemo(() => findImpact(stack.links, down), [stack, down])

  const load = useCallback((text: string) => {
    setSource(text)
    const result = parseCompose(text)
    if (!result.ok) return setError(result)
    const names = new Set(result.stack.services.map((s) => s.name))
    setError(null)
    setStack(result.stack)
    setSelected((name) => (name && names.has(name) ? name : null))
    setDown((old) => new Set([...old].filter((name) => names.has(name))))
  }, [])

  const toggle = useCallback((name: string) => {
    setDown((old) => {
      const next = new Set(old)
      if (!next.delete(name)) next.add(name)
      return next
    })
  }, [])

  const goToLine = (line: number) => {
    flushSync(() => setTab('file'))
    const box = editor.current
    if (!box) return

    const rows = box.value.split('\n')
    const start = rows.slice(0, line - 1).reduce((total, row) => total + row.length + 1, 0)
    const end = start + (rows[line - 1]?.length ?? 0)
    box.focus()
    box.setSelectionRange(start, end)
    box.scrollTop = (line - 1) * parseFloat(getComputedStyle(box).lineHeight)
  }

  const onDrop = async (e: DragEvent) => {
    const file = e.dataTransfer.files[0]
    if (!file) return
    e.preventDefault()
    load(await file.text())
  }

  const tabs: [Tab, string][] = [['file', 'File'], ['map', 'Map'], ['problems', `Problems (${problems.length})`]]
  // On a wide screen every panel is visible. On a phone, only the chosen tab.
  const visible = (name: Tab) => (isWide || tab === name ? '' : 'hidden')

  return (
    <div className="flex h-full flex-col" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <header className="flex flex-wrap items-baseline gap-x-4 border-b border-seam bg-dock px-4 py-2.5">
        <h1 className="font-stencil text-3xl leading-8 font-semibold">StackMap</h1>
        <p className="text-mist">See how your Docker services connect, and what breaks when one goes down.</p>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 min-[1100px]:grid-cols-[320px_minmax(0,1fr)_360px]">
        <div className={`min-h-0 border-seam bg-dock min-[1100px]:border-r ${visible('file')}`}>
          <FilePanel source={source} error={error} onChange={load} editor={editor} />
        </div>
        <div className={`relative min-h-0 ${visible('map')}`}>
          <StackCanvas
            stack={stack} problems={problems} selected={selected} down={down} impact={impact}
            vertical={!isWide} onSelect={setSelected} onToggle={toggle}
          />
          {!isWide && (selected || down.size > 0) && (
            <button type="button" onClick={() => setTab('problems')} className="absolute inset-x-4 top-3 min-h-11 rounded-[3px] bg-foam px-4 py-2 font-semibold text-harbour">
              {down.size > 0 ? `${impact.size} ${impact.size === 1 ? 'service' : 'services'} could fail. See why` : `See details for ${selected}`}
            </button>
          )}
        </div>
        <div className={`min-h-0 border-seam bg-dock min-[1100px]:border-l ${visible('problems')}`}>
          <InspectorPanel
            stack={stack} problems={problems} selected={selected} down={down} impact={impact}
            onSelect={setSelected} onRestartAll={() => setDown(new Set())} onGoToLine={goToLine}
          />
        </div>
      </main>

      {!isWide && (
        <nav className="grid grid-cols-3 border-t border-seam bg-dock">
          {tabs.map(([name, label]) => (
            <button
              key={name} type="button" onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}
              className={`h-13 border-t-2 font-medium ${tab === name ? 'border-foam' : 'border-transparent text-mist'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
