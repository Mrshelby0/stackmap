import { describe, expect, it } from 'vitest'
import { EXAMPLES } from '../examples'
import { NODE_HEIGHT, NODE_WIDTH, layoutStack, linkCurves, linkId, type Point } from './layout'
import { detectKind, parseCompose } from './parse'

const typical = `services:
  nginx: { image: "nginx:1.27", depends_on: [backend, frontend, ingest] }
  frontend: { build: ./frontend, depends_on: [backend] }
  backend: { build: ./backend, depends_on: [postgres, redis, ingest] }
  celery-worker: { build: ./backend, depends_on: [postgres, redis, backend] }
  celery-beat: { build: ./backend, depends_on: [postgres, redis, backend] }
  ingest: { build: ./ingest, depends_on: [postgres, redis] }
  postgres: { image: "postgres:16" }
  redis: { image: "redis:7" }`

// Services that need each other, directly and through a third one
const twoWay = typical.replace('ingest: { build: ./ingest, depends_on: [', 'ingest: { build: ./ingest, depends_on: [backend, ')
const longCircle = 'services:\n  a: { depends_on: [b] }\n  b: { depends_on: [c] }\n  c: { depends_on: [d] }\n  d: { depends_on: [a] }'

const bezier = ([a, b, c, d]: Point[], t: number): Point => {
  const u = 1 - t
  const mix = (k: 'x' | 'y') => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]
  return { x: mix('x'), y: mix('y') }
}

describe.each([['small', EXAMPLES[0].source], ['shop', EXAMPLES[2].source], ['typical', typical], ['two-way', twoWay], ['long circle', longCircle]])('layout of %s', (_, source) => {
  it.each(['LR', 'TB'] as const)('never draws a link through a box (%s)', (direction) => {
    const parsed = parseCompose(source)
    if (!parsed.ok) throw new Error(parsed.message)
    const { positions, routes } = layoutStack(parsed.stack, direction)
    const vertical = direction === 'TB'
    const crossed: string[] = []

    for (const link of parsed.stack.links) {
      const from = positions.get(link.from)!
      const to = positions.get(link.to)!
      for (const curve of linkCurves(from, to, routes.get(linkId(link))!, vertical)) {
        for (let t = 0; t <= 1; t += 0.02) {
          const p = bezier(curve, t)
          for (const [name, box] of positions) {
            const inside = p.x > box.x + 1 && p.x < box.x + NODE_WIDTH - 1 && p.y > box.y + 1 && p.y < box.y + NODE_HEIGHT - 1
            if (inside) crossed.push(`${linkId(link)} crosses ${name}`)
          }
        }
      }
    }
    expect([...new Set(crossed)]).toEqual([])
  })
})

describe('detectKind for services that start with a script', () => {
  it('sees a web server even when the command mentions a scheduler', () => {
    expect(detectKind('backend', 'x:dev', 'sh -c "python manage.py setup_scheduler && gunicorn app.wsgi"')).toBe('app')
    expect(detectKind('backend', 'x:dev', 'sh -c "wait-for celery-broker && python manage.py runserver"')).toBe('app')
  })
  it('still recognises workers', () => {
    expect(detectKind('jobs', 'x:dev', 'celery -A app worker')).toBe('worker')
    expect(detectKind('celery-beat', 'x:dev')).toBe('worker')
  })
})
