import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { Service, ServiceKind } from '../core/types'

export type Status = 'up' | 'risk' | 'down'

export type ServiceNodeType = Node<
  {
    service: Service
    status: Status
    chosen: boolean
    problemCount: number
    vertical: boolean
    onSelect: (name: string) => void
    onToggle: (name: string) => void
  },
  'service'
>

const KIND_LABEL: Record<ServiceKind, string> = {
  app: 'App',
  worker: 'Background worker',
  database: 'Database',
  cache: 'Cache',
  queue: 'Message queue',
  proxy: 'Web server',
}

export function ServiceNode({ data }: NodeProps<ServiceNodeType>) {
  const { service, status, chosen, problemCount, vertical, onSelect, onToggle } = data
  const note =
    status === 'down' ? 'Down'
    : status === 'risk' ? 'Could fail'
    : problemCount > 0 ? `${problemCount} ${problemCount === 1 ? 'problem' : 'problems'}`
    : ''

  return (
    <div className="container-box" data-kind={service.kind} data-status={status} data-selected={chosen}>
      <Handle type="target" position={vertical ? Position.Top : Position.Left} />
      <button
        type="button"
        onClick={() => onSelect(service.name)}
        className="nodrag absolute inset-0 flex flex-col items-start px-3 pt-2 text-left"
      >
        <span className="w-full truncate font-stencil text-2xl leading-7 font-semibold">{service.name}</span>
        <span className="text-sm text-white/90">{KIND_LABEL[service.kind]}</span>
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/35 pl-3">
        <span className={`text-sm font-medium ${status === 'down' ? 'text-signal' : status === 'risk' ? 'text-caution' : ''}`}>{note}</span>
        <button
          type="button"
          onClick={() => onToggle(service.name)}
          aria-label={`${status === 'down' ? 'Restart' : 'Kill'} ${service.name}`}
          className="nodrag pointer-events-auto h-8 px-3 text-sm font-semibold hover:bg-black/40"
        >
          {status === 'down' ? 'Restart' : 'Kill'}
        </button>
      </div>
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} />
    </div>
  )
}
