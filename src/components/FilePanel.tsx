import { useRef, type RefObject } from 'react'
import { EXAMPLES } from '../examples'

interface Props {
  editor: RefObject<HTMLTextAreaElement | null>
  source: string
  error: { message: string; line?: number } | null
  onChange: (source: string) => void
}

export function FilePanel({ source, error, onChange, editor }: Props) {
  const picker = useRef<HTMLInputElement>(null)

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Compose file</h2>
        <button type="button" onClick={() => picker.current?.click()} className="h-10 rounded-[3px] bg-foam px-4 font-semibold text-harbour hover:bg-white">
          Open file
        </button>
        <input
          ref={picker}
          type="file"
          accept=".yml,.yaml"
          aria-label="Compose file"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = '' // so picking the same file again still counts as a change
            if (file) onChange(await file.text())
          }}
        />
      </div>

      <label className="flex items-center gap-3 text-mist">
        Example
        <select
          value={EXAMPLES.find((x) => x.source === source)?.name ?? ''}
          onChange={(e) => onChange(EXAMPLES.find((x) => x.name === e.target.value)!.source)}
          className="h-10 min-w-0 flex-1 rounded-[3px] border border-seam bg-harbour px-2 text-base text-foam"
        >
          <option value="" disabled>Your file</option>
          {EXAMPLES.map((x) => <option key={x.name}>{x.name}</option>)}
        </select>
      </label>

      <textarea
        ref={editor}
        value={source}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Compose file text"
        aria-invalid={!!error}
        spellCheck={false}
        autoCapitalize="off"
        wrap="off"
        className="min-h-0 flex-1 resize-none rounded-[3px] border border-seam bg-harbour p-3 font-mono text-base leading-6 lg:text-sm"
      />

      {error && (
        <p role="alert" className="border-l-2 border-signal pl-3">
          {error.line && <strong className="font-semibold">Line {error.line}: </strong>}
          {error.message} The map shows your last working version.
        </p>
      )}
      <p className="text-sm text-mist">Your file stays in this browser. Nothing is uploaded.</p>
    </div>
  )
}
