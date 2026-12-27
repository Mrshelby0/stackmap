// The shapes every other file in core/ works with.
// parse.ts turns YAML into a Stack; rules.ts and impact.ts only ever read a Stack.

export type ServiceKind = 'app' | 'worker' | 'database' | 'cache' | 'queue' | 'proxy'

export interface PortMapping {
  /** Address on your machine. undefined means "every network interface". */
  hostIp?: string
  /** Host ports as a range. undefined means Docker picks a random free port. */
  host?: { from: number; to: number }
  container: string
  protocol: string
  /** The text as written in the file, for showing to people. */
  raw: string
}

export interface Service {
  name: string
  line: number
  kind: ServiceKind
  image?: string
  builds: boolean
  command?: string
  ports: PortMapping[]
  environment: Record<string, string>
  volumes: string[]
  hasHealthcheck: boolean
  privileged: boolean
}

/** `from` needs `to`. */
export interface Link {
  from: string
  to: string
  /**
   * declared: written in depends_on or links
   * detected: not declared, but `from` has an address in its settings pointing at `to`
   */
  source: 'declared' | 'detected'
  /** depends_on condition, such as service_healthy */
  condition?: string
}

export interface Stack {
  services: Service[]
  links: Link[]
  /** depends_on entries that name a service that isn't in the file */
  missing: { from: string; to: string }[]
}

export type ParseResult =
  | { ok: true; stack: Stack }
  | { ok: false; message: string; line?: number }

export type Severity = 'high' | 'medium' | 'low'

export interface Problem {
  rule: string
  severity: Severity
  /** Services to highlight on the map */
  services: string[]
  title: string
  why: string
  fix: string
}
