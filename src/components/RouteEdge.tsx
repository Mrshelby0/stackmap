import { BaseEdge, type Edge, type EdgeProps } from '@xyflow/react'
import type { Point } from '../core/layout'

export type RouteEdgeType = Edge<{ curves: [Point, Point, Point, Point][] }, 'route'>

/** Draws a link along the curves that core/layout.ts worked out. */
export function RouteEdge({ data, markerEnd, style }: EdgeProps<RouteEdgeType>) {
  const curves = data?.curves
  if (!curves?.length) return null
  const [start] = curves[0]
  const path = curves.map(([, a, b, to]) => `C ${a.x} ${a.y} ${b.x} ${b.y} ${to.x} ${to.y}`).join(' ')
  return <BaseEdge path={`M ${start.x} ${start.y} ${path}`} markerEnd={markerEnd} style={style} />
}
