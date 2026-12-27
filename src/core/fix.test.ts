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

  it('changes exactly two lines in the small web app', () => {
    const source = EXAMPLES[0].source
    const fixed = applyEdits(source, findEdits(source, stackOf(source)))
    const before = source.split('\n')
    const after = fixed.split('\n')

    expect(after.filter((line, index) => line !== before[index])).toHaveLength(2)
  })

  it('leaves an already loopback-bound port unchanged', () => {
    const source = 'services:\n  db:\n    image: postgres\n    ports: ["127.0.0.1:5432:5432"]'

    expect(applyEdits(source, findEdits(source, stackOf(source)))).toBe(source)
  })

  it('replaces privileged true with false and keeps its comment', () => {
    const source = 'services:\n  app:\n    privileged: true # needed?'

    expect(applyEdits(source, findEdits(source, stackOf(source)))).toBe(
      'services:\n  app:\n    privileged: false # needed?',
    )
  })

  it.each([
    [
      'services:\n  app:\n    environment:\n      DB_PASSWORD: admin123',
      'services:\n  app:\n    environment:\n      DB_PASSWORD: "${DB_PASSWORD}"',
    ],
    [
      'services:\n  app:\n    environment:\n      - DB_PASSWORD=admin123',
      'services:\n  app:\n    environment:\n      - "DB_PASSWORD=${DB_PASSWORD}"',
    ],
  ])('replaces secrets in environment values', (source, expected) => {
    expect(applyEdits(source, findEdits(source, stackOf(source)))).toBe(expected)
  })

  it('does not edit the Online shop DATABASE_URL', () => {
    const source = EXAMPLES[2].source
    const fixed = applyEdits(source, findEdits(source, stackOf(source)))
    const line = source.split('\n').find((value) => value.includes('DATABASE_URL'))

    expect(line).toBeDefined()
    expect(fixed.split('\n').find((value) => value.includes('DATABASE_URL'))).toBe(line)
  })
})
