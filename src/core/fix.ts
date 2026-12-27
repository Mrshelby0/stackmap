import { isScalar, isSeq, parseDocument } from 'yaml'
import { readPort } from './parse'
import { isDataStore } from './rules'
import type { Stack } from './types'

export interface TextEdit {
  start: number
  end: number
  text: string
}

export function applyEdits(source: string, edits: TextEdit[]): string {
  return [...edits]
    .sort((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source)
}

export function findEdits(source: string, stack: Stack): TextEdit[] {
  const doc = parseDocument(source, { merge: true })

  return stack.services.filter(isDataStore).flatMap((service) => {
    const ports = doc.getIn(['services', service.name, 'ports'], true)
    if (!isSeq(ports)) return []

    return ports.items.flatMap((node): TextEdit[] => {
      if (!isScalar(node) || !node.range) return []
      const port = readPort(node.value)
      if (!port?.host || port.hostIp) return []

      const start = node.range[0] + (node.type === 'QUOTE_DOUBLE' || node.type === 'QUOTE_SINGLE' ? 1 : 0)
      return [{ start, end: start, text: '127.0.0.1:' }]
    })
  })
}
