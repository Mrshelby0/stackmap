import { describe, expect, it } from 'vitest'
import { EXAMPLES } from '../examples'
import { parseCompose } from './parse'
import { findProblems } from './rules'
import { applyEdits, findEdits } from './fix'

const stackOf = (source: string) => {
  const result = parseCompose(source)
  if (!result.ok) throw new Error(result.message)
  return result.stack
}

describe('applyEdits', () => {
  it('applies multiple edits at the correct positions', () => {
    expect(applyEdits('abcdefghij', [
      { start: 1, end: 3, text: 'X' },
      { start: 7, end: 8, text: 'Y' },
    ])).toBe('aXdefgYij')
  })
})

describe('findEdits', () => {
  it('fixes the small web app without leaving an exposed data store', () => {
    const source = EXAMPLES[0].source
    const fixed = applyEdits(source, findEdits(source, stackOf(source)))

    expect(findProblems(stackOf(fixed)).map((problem) => problem.rule)).not.toContain('exposed-data-store')
  })

  it('changes exactly one line in the small web app', () => {
    const source = EXAMPLES[0].source
    const fixed = applyEdits(source, findEdits(source, stackOf(source)))
    const before = source.split('\n')
    const after = fixed.split('\n')

    expect(after.filter((line, index) => line !== before[index])).toHaveLength(1)
  })

  it('leaves an already loopback-bound port unchanged', () => {
    const source = 'services:\n  db:\n    image: postgres\n    ports: ["127.0.0.1:5432:5432"]'

    expect(applyEdits(source, findEdits(source, stackOf(source)))).toBe(source)
  })
})
