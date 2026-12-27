import { isMap, isScalar, LineCounter, parseDocument } from 'yaml'
import type { Link, ParseResult, PortMapping, Service, ServiceKind } from './types'

// YAML is untyped: a user can write anything. So everything starts as `unknown`
// and these small helpers narrow it down before we trust it.
type Dict = Record<string, unknown>
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v)
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])
const asText = (v: unknown): string => (v == null ? '' : String(v))

export function parseCompose(source: string): ParseResult {
  const lineCounter = new LineCounter()
  // merge: true enables the `<<: *anchor` shorthand that many compose files use.
  const doc = parseDocument(source, { lineCounter, merge: true })

  const error = doc.errors[0]
  if (error) {
    return {
      ok: false,
      line: lineCounter.linePos(error.pos[0]).line,
      message: error.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, ''),
    }
  }

  let root: unknown
  try {
    root = doc.toJS()
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'This YAML could not be read.' }
  }

  if (!isDict(root) || !isDict(root.services) || Object.keys(root.services).length === 0) {
    return { ok: false, message: 'No services found. A compose file needs a "services:" section with at least one service in it.' }
  }

  const serviceLines = new Map<string, number>()
  const servicesNode = doc.get('services', true)
  if (isMap(servicesNode)) {
    for (const item of servicesNode.items) {
      const key = item.key
      if (isScalar(key) && key.range) {
        serviceLines.set(asText(key.value), lineCounter.linePos(key.range[0]).line)
      }
    }
  }

  const entries = Object.entries(root.services).map(([name, body]) => [name, isDict(body) ? body : {}] as const)
  const names = new Set(entries.map(([name]) => name))
  const services = entries.map(([name, body]) => readService(name, body, serviceLines.get(name) ?? 1))

  const links: Link[] = []
  const missing: { from: string; to: string }[] = []

  entries.forEach(([from, body], i) => {
    for (const { to, condition } of readDependencies(body)) {
      if (!names.has(to)) missing.push({ from, to })
      else links.push({ from, to, source: 'declared', condition })
    }
    // People often forget depends_on, but DATABASE_URL=postgres://db:5432 still gives it away.
    for (const to of names) {
      const known = links.some((l) => l.from === from && l.to === to)
      if (to !== from && !known && mentionsHost(services[i].environment, to)) {
        links.push({ from, to, source: 'detected' })
      }
    }
  })

  return { ok: true, stack: { services, links, missing } }
}

function readService(name: string, body: Dict, line: number): Service {
  const image = body.image ? asText(body.image) : undefined
  const command = body.command ? asList(body.command).map(asText).join(' ') : undefined
  const healthcheck = body.healthcheck
  return {
    name,
    line,
    image,
    command,
    kind: detectKind(name, image, command),
    builds: body.build != null,
    ports: asList(body.ports).map(readPort).filter((p) => p !== null),
    environment: readEnvironment(body.environment),
    volumes: asList(body.volumes).map((v) => (isDict(v) ? `${asText(v.source)}:${asText(v.target)}` : asText(v))),
    hasHealthcheck: isDict(healthcheck) && healthcheck.disable !== true,
    privileged: body.privileged === true,
  }
}

/** depends_on can be a list of names, or a map of name -> { condition }. */
function readDependencies(body: Dict): { to: string; condition?: string }[] {
  const found = new Map<string, string | undefined>()
  if (isDict(body.depends_on)) {
    for (const [to, options] of Object.entries(body.depends_on)) {
      found.set(to, isDict(options) && options.condition ? asText(options.condition) : undefined)
    }
  } else {
    for (const to of asList(body.depends_on)) found.set(asText(to), undefined)
  }
  for (const link of asList(body.links)) {
    const to = asText(link).split(':')[0]
    if (!found.has(to)) found.set(to, undefined)
  }
  return [...found].map(([to, condition]) => ({ to, condition }))
}

/** environment can be a map (KEY: value) or a list ("KEY=value"). */
function readEnvironment(value: unknown): Record<string, string> {
  if (isDict(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asText(v)]))
  return Object.fromEntries(
    asList(value).map((item) => {
      const text = asText(item)
      const at = text.indexOf('=')
      return at === -1 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)]
    }),
  )
}

/** ${PORT:-8000} becomes 8000. A variable with no default is left as it is. */
export const applyDefaults = (text: string) => text.replace(/\$\{\w+:?-([^}]*)\}/g, '$1')

function readRange(text: string): { from: number; to: number } | undefined {
  const match = /^(\d+)(?:-(\d+))?$/.exec(text)
  return match ? { from: Number(match[1]), to: Number(match[2] ?? match[1]) } : undefined
}

export function readPort(value: unknown): PortMapping | null {
  if (isDict(value)) {
    const host = asText(value.published)
    const container = asText(value.target)
    return {
      hostIp: value.host_ip ? asText(value.host_ip) : undefined,
      host: readRange(applyDefaults(host)),
      container,
      protocol: asText(value.protocol) || 'tcp',
      raw: host ? `${host}:${container}` : container,
    }
  }
  const raw = asText(value)
  // [ip:][host:]container[/protocol], where an IPv6 address sits in square brackets
  const match = /^(?:(\[[^\]]+\]|[^:]+):)??(?:([^:]*):)?([^:/]+)(?:\/(\w+))?$/.exec(applyDefaults(raw))
  if (!match) return null
  const [, hostIp, host, container, protocol] = match
  return { hostIp, host: readRange(host ?? ''), container, protocol: protocol ?? 'tcp', raw }
}

function mentionsHost(environment: Record<string, string>, host: string): boolean {
  const name = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Matches postgres://user:pass@db:5432, http://api/, and db:5432
  const address = new RegExp(`(?:://|@)${name}(?=[:/?,]|$)|(?:^|,)${name}:\\d+`)
  return Object.entries(environment).some(
    ([key, value]) => address.test(value) || (/(HOST|SERVER)$/i.test(key) && value === host),
  )
}

const KINDS: [ServiceKind, RegExp][] = [
  ['database', /postgres|postgis|pgvector|timescale|mysql|mariadb|mongo|cockroach|clickhouse|cassandra|elasticsearch|opensearch/],
  ['cache', /redis|valkey|memcached|keydb|dragonfly/],
  ['queue', /rabbitmq|kafka|redpanda|nats|activemq/],
  ['proxy', /nginx|traefik|caddy|haproxy|envoy/],
]
// Tools that look at a database are not databases themselves.
const COMPANION = /exporter|commander|express|admin|insight|-ui\b/

export function detectKind(name: string, image?: string, command?: string): ServiceKind {
  if (image && !COMPANION.test(image)) {
    for (const [kind, pattern] of KINDS) if (pattern.test(image)) return kind
  }
  if (/worker|celery|sidekiq|scheduler|cron|\bbeat\b/.test(name)) return 'worker'
  // A start script can mention a worker and still end by running a web server.
  const servesWeb = /runserver|gunicorn|uvicorn|daphne|hypercorn/.test(command ?? '')
  return !servesWeb && /\b(celery|sidekiq)\b/.test(command ?? '') ? 'worker' : 'app'
}
