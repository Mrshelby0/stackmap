import type { Link } from './types'

/**
 * If the services in `down` stop, which others could fail?
 *
 * This is a breadth-first search (BFS) that walks the links backwards. We start from what
 * is down, find everything that needs it, then everything that needs those, and so on.
 *
 * Returns each affected service with the trail that reaches it. For web -> api -> db, killing
 * db gives web the trail ['web', 'api', 'db']. BFS goes one step outwards at a time, so the
 * first trail that reaches a service is also the shortest.
 */
export function findImpact(links: Link[], down: ReadonlySet<string>): Map<string, string[]> {
  const affected = new Map<string, string[]>()
  const queue = [...down].map((name) => [name])

  while (queue.length > 0) {
    const trail = queue.shift()!
    for (const { from, to } of links) {
      if (to !== trail[0] || down.has(from) || affected.has(from)) continue
      const longer = [from, ...trail]
      affected.set(from, longer)
      queue.push(longer)
    }
  }
  return affected
}
