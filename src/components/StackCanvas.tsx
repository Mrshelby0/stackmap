import { useEffect, useMemo } from 'react'
import {
  Background, BackgroundVariant, Controls, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore,
} from '@xyflow/react'
import { NODE_HEIGHT, NODE_WIDTH, layoutStack, linkCurves, linkId } from '../core/layout'
import type { Problem, Stack } from '../core/types'
import { RouteEdge, type RouteEdgeType } from './RouteEdge'
import { ServiceNode, type ServiceNodeType } from './ServiceNode'

// Defined outside the component: a new object on every render would make React Flow rebuild every node.
const nodeTypes = { service: ServiceNode }
const edgeTypes = { route: RouteEdge }
const FIT = { padding: '28px', maxZoom: 1.15 } as const

interface Props {
  stack: Stack
  problems: Problem[]
  selected: string | null
  down: ReadonlySet<string>
  impact: Map<string, string[]>
  vertical: boolean
  onSelect: (name: string) => void
  onToggle: (name: string) => void
}

export function StackCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}

function Canvas({ stack, problems, selected, down, impact, vertical, onSelect, onToggle }: Props) {
  // Layout is the slow part, so it only runs again when the file changes, not on every click.
  const { positions, routes } = useMemo(() => layoutStack(stack, vertical ? 'TB' : 'LR'), [stack, vertical])

  const nodes: ServiceNodeType[] = stack.services.map((service) => ({
    id: service.name,
    type: 'service',
    position: positions.get(service.name)!,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    data: {
      service,
      status: down.has(service.name) ? 'down' : impact.has(service.name) ? 'risk' : 'up',
      chosen: selected === service.name,
      problemCount: problems.filter((p) => p.services.includes(service.name)).length,
      vertical,
      onSelect,
      onToggle,
    },
  }))

  const edges: RouteEdgeType[] = stack.links.map(({ from, to, source }) => {
    const broken = down.has(to) || (impact.has(to) && !down.has(from))
    const touching = selected === from || selected === to
    const color = broken ? 'var(--color-caution)' : touching ? 'var(--color-foam)' : '#6b8f9e'
    return {
      id: linkId({ from, to }),
      type: 'route',
      data: { curves: linkCurves(positions.get(from)!, positions.get(to)!, routes.get(linkId({ from, to })) ?? [], vertical) },
      source: from,
      target: to,
      animated: broken,
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
      style: { stroke: color, strokeWidth: broken || touching ? 2.5 : 1.75, strokeDasharray: source === 'detected' && !broken ? '3 5' : undefined },
    }
  })

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      minZoom={0.2}
      fitView
      fitViewOptions={FIT}
      style={{ background: 'transparent' }}
    >
      <Background variant={BackgroundVariant.Lines} gap={52} color="#1a323d" />
      <Controls showInteractive={false} fitViewOptions={FIT} />
      <RefitOnChange signal={positions} />
    </ReactFlow>
  )
}

/** Fits the map to the screen again after a new file or a window resize. */
function RefitOnChange({ signal }: { signal: unknown }) {
  const { fitView } = useReactFlow()
  const width = useViewportStore((s) => s.width)
  const height = useViewportStore((s) => s.height)
  useEffect(() => {
    const frame = requestAnimationFrame(() => void fitView(FIT))
    return () => cancelAnimationFrame(frame)
  }, [signal, width, height, fitView])
  return null
}
