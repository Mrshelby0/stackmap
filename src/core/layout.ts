import dagre from '@dagrejs/dagre'
import type { Stack } from './types'

export const NODE_WIDTH = 208
export const NODE_HEIGHT = 104

export interface Point { x: number; y: number }

export interface Layout {
  /** Top left corner of each service's box */
  positions: Map<string, Point>
  /** For links that skip over a column: the free spots they pass through, keyed by linkId */
  routes: Map<string, Point[]>
}

export const linkId = (link: { from: string; to: string }) => `${link.from}>${link.to}`

/** Works out where each box goes. Dagre puts services in layers so that links flow one way. */
export function layoutStack(stack: Stack, direction: 'LR' | 'TB'): Layout {
  const along = direction === 'LR' ? 'x' : 'y'
  const graph = new dagre.graphlib.Graph()
  graph.setGraph({ rankdir: direction, nodesep: direction === 'LR' ? 36 : 24, ranksep: direction === 'LR' ? 110 : 64 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const s of stack.services) graph.setNode(s.name, { width: NODE_WIDTH, height: NODE_HEIGHT })
  for (const l of stack.links) graph.setEdge(l.from, l.to)
  dagre.layout(graph)

  const layers = stack.services.map((s) => graph.node(s.name)[along])

  return {
    positions: new Map(
      stack.services.map((s) => {
        const { x, y } = graph.node(s.name) // dagre gives the centre, React Flow wants the corner
        return [s.name, { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }]
      }),
    ),
    // When a link skips a layer, dagre reserves a gap for it between the boxes there.
    // Those are the points that sit exactly on a layer. The first and last touch the boxes, so skip them.
    routes: new Map(
      stack.links.map((l) => {
        const points: Point[] = graph.edge(l.from, l.to).points ?? []
        return [linkId(l), points.slice(1, -1).filter((p) => layers.some((at) => Math.abs(at - p[along]) < 1))]
      }),
    ),
  }
}

const RETURN_OFFSET = 20

/**
 * The curves for one link, given the top left corner of both boxes.
 *
 * Links normally run from one side of a box to the facing side of the next. When services need
 * each other, one link has to run backwards. It uses the facing sides too, moved over a little
 * so that it doesn't cover the link going the other way.
 */
export function linkCurves(from: Point, to: Point, stops: Point[], vertical: boolean) {
  const backwards = vertical ? to.y < from.y : to.x < from.x
  const side = (box: Point, far: boolean): Point =>
    vertical
      ? { x: box.x + NODE_WIDTH / 2 + (backwards ? RETURN_OFFSET : 0), y: box.y + (far ? NODE_HEIGHT : 0) }
      : { x: box.x + (far ? NODE_WIDTH : 0), y: box.y + NODE_HEIGHT / 2 + (backwards ? RETURN_OFFSET : 0) }
  return routeCurves(side(from, !backwards), stops, side(to, backwards), vertical)
}

/** Every curve's four Bézier points, going straight past each layer and bending only between them. */
function routeCurves(start: Point, stops: Point[], end: Point, vertical: boolean): [Point, Point, Point, Point][] {
  const half = (vertical ? NODE_HEIGHT : NODE_WIDTH) / 2
  const shift = (p: Point, by: number): Point => (vertical ? { x: p.x, y: p.y + by } : { x: p.x + by, y: p.y })
  const sign = Math.sign(vertical ? end.y - start.y : end.x - start.x) || 1
  const corners = [start, ...stops.flatMap((p) => [shift(p, -half * sign), shift(p, half * sign)]), end]

  return corners.slice(1).map((to, i) => {
    const from = corners[i]
    const reach = (vertical ? to.y - from.y : to.x - from.x) / 2
    return [from, shift(from, reach), shift(to, -reach), to]
  })
}
