import { describe, expect, it } from 'vitest'
import { EXAMPLES } from '../examples'
import { findImpact } from './impact'
import { applyDefaults, detectKind, parseCompose, readPort } from './parse'
import { findProblems } from './rules'

const stackOf = (source: string) => {
  const result = parseCompose(source)
  if (!result.ok) throw new Error(result.message)
  return result.stack
}
const rulesFor = (source: string) => findProblems(stackOf(source)).map((p) => p.rule)

describe('parseCompose', () => {
  it('reads services and links', () => {
    const { services, links } = stackOf(EXAMPLES[0].source)
    expect(services.map((s) => [s.name, s.kind])).toEqual([
      ['backend', 'app'], ['worker', 'worker'], ['db', 'database'], ['redis', 'cache'],
    ])
    expect(links.map((l) => `${l.from}>${l.to}`)).toEqual(['backend>db', 'backend>redis', 'worker>db', 'worker>redis'])
  })

  it('records the line where each service starts', () => {
    const search = stackOf(EXAMPLES[2].source).services.find((s) => s.name === 'search')
    expect(search?.line).toBe(39)
  })

  it('detects links from addresses in settings', () => {
    const { links } = stackOf(EXAMPLES[2].source)
    const detected = links.filter((l) => l.source === 'detected').map((l) => `${l.from}>${l.to}`)
    expect(detected).toEqual(['storefront>api', 'api>redis', 'api>search'])
  })

  it('does not mistake a similar name for a link', () => {
    const source = 'services:\n  a:\n    environment: { URL: "http://db-admin:80", MODE: db }\n  db: { image: "postgres:16" }'
    expect(stackOf(source).links).toEqual([])
  })

  it('reports the line of a YAML mistake', () => {
    const result = parseCompose('services:\n  a:\n    image: "redis\n')
    expect(result).toMatchObject({ ok: false, line: 4 })
  })

  it.each(['', 'hello', 'services:', '- a', 'services: {}'])('explains when there are no services: %j', (source) => {
    expect(parseCompose(source)).toMatchObject({ ok: false, message: expect.stringContaining('No services') })
  })
})

describe('readPort', () => {
  it.each([
    ['5432', undefined, undefined, '5432'],
    [80, undefined, undefined, '80'],
    ['8000:80', undefined, 8000, '80'],
    ['127.0.0.1:5433:5432', '127.0.0.1', 5433, '5432'],
    ['127.0.0.1::5432', '127.0.0.1', undefined, '5432'],
    ['[::1]:80:80', '[::1]', 80, '80'],
    ['${PORT:-9000}:80', undefined, 9000, '80'],
    ['53:53/udp', undefined, 53, '53'],
  ])('reads %s', (raw, hostIp, host, container) => {
    const port = readPort(raw)
    expect([port?.hostIp, port?.host?.from, port?.container]).toEqual([hostIp, host, container])
  })
})

describe('detectKind', () => {
  it('knows a database from a tool that looks at one', () => {
    expect(detectKind('db', 'pgvector/pgvector:pg16')).toBe('database')
    expect(detectKind('ui', 'mongo-express:1')).toBe('app')
  })
})

describe('applyDefaults', () => {
  it('uses a fallback when one is provided', () => {
    expect(applyDefaults('${PORT:-8000}')).toBe('8000')
  })
})

describe('findProblems', () => {
  it('finds what is wrong in the small web app', () => {
    expect(rulesFor(EXAMPLES[0].source)).toEqual([
      'secret-in-file', 'exposed-data-store',
      'not-waiting-for-ready', 'not-waiting-for-ready', 'data-not-kept',
      'unpinned-image', 'unpinned-image',
    ])
  })

  it('finds nothing in the fixed version', () => {
    expect(rulesFor(EXAMPLES[1].source)).toEqual([])
  })

  it('finds the port clash and the password inside a URL in the shop', () => {
    const problems = findProblems(stackOf(EXAMPLES[2].source))
    expect(problems.find((p) => p.rule === 'port-clash')?.services).toEqual(['storefront', 'dashboard'])
    expect(problems.filter((p) => p.rule === 'secret-in-file').map((p) => p.services)).toEqual([['api']])
  })

  it('never repeats a secret in its message', () => {
    expect(JSON.stringify(findProblems(stackOf(EXAMPLES[0].source)))).not.toContain('admin123')
  })

  it.each([
    ['DB_PASSWORD', '${DB_PASSWORD:-changeme}', ['secret-in-file']],
    ['DB_PASSWORD', '${DB_PASSWORD}', []],
    ['DB_PASSWORD', '${DB_PASSWORD:-}', []],
    ['DB_NAME', '${DB_NAME:-shop}', []],
  ])('checks interpolated environment value %s=%s', (key, value, expected) => {
    expect(rulesFor(`services:\n  app:\n    environment:\n      ${key}: "${value}"`)).toEqual(expected)
  })

  it('finds missing and circular dependencies', () => {
    expect(rulesFor('services:\n  a: { depends_on: [b, nope] }\n  b: { depends_on: [a] }')).toEqual([
      'missing-dependency', 'circular-dependency',
    ])
  })

  it('allows the same port on tcp and udp', () => {
    expect(rulesFor('services:\n  a: { ports: ["53:53"] }\n  b: { ports: ["53:53/udp"] }')).toEqual([])
  })

  it('warns when a service runs with privileged: true', () => {
    expect(rulesFor('services:\n  app: { privileged: true }')).toEqual(['privileged-container'])
    expect(rulesFor('services:\n  app: { privileged: false }')).toEqual([])
  })
})

describe('findImpact', () => {
  const { links } = stackOf(EXAMPLES[2].source)

  it('follows the damage through several services', () => {
    const impact = findImpact(links, new Set(['search']))
    expect([...impact.keys()].sort()).toEqual(['api', 'gateway', 'storefront'])
    expect(impact.get('storefront')).toEqual(['storefront', 'api', 'search'])
  })

  it('finishes when services depend on each other', () => {
    const circle = stackOf('services:\n  a: { depends_on: [b] }\n  b: { depends_on: [a] }').links
    expect([...findImpact(circle, new Set(['a'])).keys()]).toEqual(['b'])
  })
})
