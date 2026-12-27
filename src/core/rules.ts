import type { PortMapping, Problem, Service, Severity, Stack } from './types'
import { applyDefaults } from './parse'

// A rule is just a function: Stack in, problems out.
// To add a check, write one function and put it in the RULES list. Nothing else changes.
type Rule = (stack: Stack) => Problem[]

export const isDataStore = (s: Service) => s.kind === 'database' || s.kind === 'cache' || s.kind === 'queue'
const isLoopback = (ip?: string) => ip === 'localhost' || ip === '[::1]' || ip === '::1' || !!ip?.startsWith('127.')
const isEveryInterface = (ip?: string) => !ip || ip === '0.0.0.0' || ip === '[::]' || ip === '::'

const SECRET_NAME = /PASS(WORD|WD)?$|SECRET|TOKEN$|API_?KEY|PRIVATE_KEY/i
const URL_WITH_PASSWORD = /:\/\/[^:/@\s]*:([^@/\s]+)@/

export function isSecretInFile(key: string, value: string): boolean {
  const literal = (v: string) => v !== '' && !v.includes('$')
  const passwordInUrl = URL_WITH_PASSWORD.exec(value)?.[1]
  if (passwordInUrl && literal(passwordInUrl)) return true
  return SECRET_NAME.test(key) && literal(value) && !/^(true|false|yes|no|\d)$/i.test(value)
}

const secretsInFile: Rule = ({ services }) =>
  services.flatMap((s) => {
    const keys = Object.keys(s.environment).filter((key) => isSecretInFile(key, applyDefaults(s.environment[key])))
    if (keys.length === 0) return []
    return [{
      rule: 'secret-in-file',
      severity: 'high',
      services: [s.name],
      title: `Password or key written in ${s.name}`,
      why: `${keys.join(', ')} ${keys.length > 1 ? 'have values' : 'has a value'} in this file, so anyone who can see the repo can see ${keys.length > 1 ? 'them' : 'it'}.`,
      fix: `Put the value in a .env file that git ignores, then refer to it here as \${${keys[0]}}. If it was ever pushed, change it too.`,
    }]
  })

const exposedDataStore: Rule = ({ services }) =>
  services.filter(isDataStore).flatMap((s) => {
    const open = s.ports.find((p) => !isLoopback(p.hostIp))
    if (!open) return []
    const local = open.host ? `127.0.0.1:${open.host.from}:${open.container}` : `127.0.0.1::${open.container}`
    return [{
      rule: 'exposed-data-store',
      severity: 'high',
      services: [s.name],
      title: `${s.name} is open to the network`,
      why: `Port "${open.raw}" is published beyond this computer, so other machines may be able to connect to it.`,
      fix: `Use "${local}" to allow only this computer. Other services don't need the port at all: they reach it by the name ${s.name}.`,
    }]
  })

const rangesOverlap = (a: PortMapping, b: PortMapping) =>
  !!a.host && !!b.host && a.host.from <= b.host.to && b.host.from <= a.host.to

const portClash: Rule = ({ services }) => {
  const all = services.flatMap((s) => s.ports.map((port) => ({ service: s.name, port })))
  return all.flatMap((a, i) =>
    all.slice(i + 1).flatMap((b): Problem[] => {
      const sameAddress =
        isEveryInterface(a.port.hostIp) || isEveryInterface(b.port.hostIp) || a.port.hostIp === b.port.hostIp
      if (a.service === b.service || a.port.protocol !== b.port.protocol || !sameAddress || !rangesOverlap(a.port, b.port)) return []
      const port = Math.max(a.port.host!.from, b.port.host!.from)
      return [{
        rule: 'port-clash',
        severity: 'high',
        services: [a.service, b.service],
        title: `${a.service} and ${b.service} both want port ${port}`,
        why: 'Only one program can use a port at a time, so whichever starts second will fail.',
        fix: `Change the first number for one of them, such as "${port + 1}:${b.port.container}" in ${b.service}.`,
      }]
    }),
  )
}

const missingDependency: Rule = ({ missing }) =>
  missing.map(({ from, to }) => ({
    rule: 'missing-dependency',
    severity: 'high',
    services: [from],
    title: `${from} depends on ${to}, which isn't here`,
    why: `No service called ${to} exists in this file, so Docker Compose may refuse to start.`,
    fix: `Add a ${to} service, correct the spelling, or remove it from depends_on.`,
  }))

const circularDependency: Rule = ({ services, links }) => {
  const declared = links.filter((l) => l.source === 'declared')
  // Depth-first search. `path` is the trail we are walking right now:
  // arriving at a service that is already on the trail means we went in a circle.
  const done = new Set<string>()
  const cycles: string[][] = []
  const walk = (name: string, path: string[]) => {
    const start = path.indexOf(name)
    if (start !== -1) { cycles.push(path.slice(start)); return }
    if (done.has(name)) return
    for (const l of declared) if (l.from === name) walk(l.to, [...path, name])
    done.add(name)
  }
  services.forEach((s) => walk(s.name, []))
  return cycles.map((cycle) => ({
    rule: 'circular-dependency',
    severity: 'high',
    services: cycle,
    title: cycle.length === 1 ? `${cycle[0]} depends on itself` : `${cycle.join(' and ')} wait for each other`,
    why: 'Docker Compose cannot work out which one to start first, so it will refuse to start.',
    fix: 'Remove one of the depends_on entries to break the circle.',
  }))
}

const notWaitingForReady: Rule = ({ services, links }) =>
  services.filter(isDataStore).flatMap((s) => {
    const early = links.filter((l) => l.to === s.name && l.source === 'declared' && l.condition !== 'service_healthy')
    if (early.length === 0) return []
    const who = early.map((l) => l.from).join(' and ')
    return [{
      rule: 'not-waiting-for-ready',
      severity: 'medium',
      services: [s.name, ...early.map((l) => l.from)],
      title: `${who} may start before ${s.name} is ready`,
      why: `depends_on only waits for the ${s.name} container to start, not for ${s.name} to accept connections.`,
      fix: s.hasHealthcheck
        ? `Set "condition: service_healthy" under depends_on.`
        : `Add a healthcheck to ${s.name}, then set "condition: service_healthy" under depends_on.`,
    }]
  })

const dataNotKept: Rule = ({ services }) =>
  services.filter((s) => s.kind === 'database' && s.volumes.length === 0).map((s) => ({
    rule: 'data-not-kept',
    severity: 'medium',
    services: [s.name],
    title: `${s.name} has no volume for its data`,
    why: 'After "docker compose down", the next start begins with an empty database.',
    fix: `Add a named volume to ${s.name}, mounted where the image stores its data.`,
  }))

const privilegedContainer: Rule = ({ services }) =>
  services.filter((s) => s.privileged).map((s) => ({
    rule: 'privileged-container',
    severity: 'high',
    services: [s.name],
    title: `${s.name} runs in privileged mode`,
    why: 'Privileged mode gives the container broad access to the host, increasing the impact if it is compromised.',
    fix: `Remove privileged mode from ${s.name} and use cap_add to grant only the specific permission it needs.`,
  }))

const unpinnedImage: Rule = ({ services }) =>
  services.flatMap((s) => {
    if (!s.image || s.builds || s.image.includes('$') || s.image.includes('@')) return []
    // Only look after the last slash, so the port in localhost:5000/app isn't mistaken for a tag.
    const tag = s.image.split('/').pop()!.split(':')[1]
    if (tag && tag !== 'latest') return []
    return [{
      rule: 'unpinned-image',
      severity: 'low',
      services: [s.name],
      title: `${s.name} has no fixed version`,
      why: `"${s.image}" means whatever is newest, so it can change without warning and behave differently on another computer.`,
      fix: 'Add the version you tested with after a colon, like name:16.',
    }]
  })

const RULES: Rule[] = [
  secretsInFile,
  exposedDataStore,
  portClash,
  missingDependency,
  circularDependency,
  notWaitingForReady,
  dataNotKept,
  privilegedContainer,
  unpinnedImage,
]

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 }

export function findProblems(stack: Stack): Problem[] {
  return RULES.flatMap((rule) => rule(stack)).sort((a, b) => ORDER[a.severity] - ORDER[b.severity])
}
