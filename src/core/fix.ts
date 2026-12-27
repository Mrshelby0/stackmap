import { isMap, isScalar, isSeq, parseDocument, type Document } from 'yaml'
import { applyDefaults, readPort } from './parse'
import { isDataStore, isSecretInFile } from './rules'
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
  return [portEdits, privilegedEdits, secretEdits].flatMap((find) => find(doc, stack))
}

function portEdits(doc: Document, stack: Stack): TextEdit[] {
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

function privilegedEdits(doc: Document, stack: Stack): TextEdit[] {
  return stack.services.filter((service) => service.privileged).flatMap((service) => {
    const node = doc.getIn(['services', service.name, 'privileged'], true)
    if (!isScalar(node) || !node.range) return []
    return [{ start: node.range[0], end: node.range[1], text: 'false' }]
  })
}

function secretEdits(doc: Document, stack: Stack): TextEdit[] {
  return stack.services.flatMap((service) => {
    const environment = doc.getIn(['services', service.name, 'environment'], true)
    if (isMap(environment)) {
      return environment.items.flatMap(({ key, value }): TextEdit[] => {
        if (!isScalar(key) || !isScalar(value) || !value.range) return []
        const name = String(key.value ?? '')
        const text = value.value == null ? '' : String(value.value)
        if (text.includes('://') || !isSecretInFile(name, applyDefaults(text))) return []
        return [{ start: value.range[0], end: value.range[1], text: `"\${${name}}"` }]
      })
    }

    if (isSeq(environment)) {
      return environment.items.flatMap((node): TextEdit[] => {
        if (!isScalar(node) || !node.range) return []
        const entry = node.value == null ? '' : String(node.value)
        const separator = entry.indexOf('=')
        const name = separator === -1 ? entry : entry.slice(0, separator)
        const value = separator === -1 ? '' : entry.slice(separator + 1)
        if (value.includes('://') || !isSecretInFile(name, applyDefaults(value))) return []
        return [{ start: node.range[0], end: node.range[1], text: `"${name}=\${${name}}"` }]
      })
    }

    return []
  })
}
