import type { Expression, LineResult } from './types.ts'
import { isReservedName } from './evaluator.ts'
import { parseLine } from './parser.ts'
import { getUnit } from './units.ts'

export function renameVariable(lines: LineResult[], from: string, to: string): string {
  if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(to) || isReservedName(to) || ['to', 'of', 'is', 'unit'].includes(to.toLowerCase())) {
    throw new Error('Choose a valid, non-reserved name')
  }
  if (lines.some(line => line.definition === to)) throw new Error('This name is already in use')
  const definition = lines.find(line => line.definition === from)
  if (!definition || from.includes('.') || /^\s*unit\s/.test(definition.source)) throw new Error('Choose a document variable')
  const properties = new Map<string, Set<string>>()
  for (const { definition: name } of lines) {
    if (!name?.includes('.')) continue
    const [object, key] = name.split('.')
    if (!properties.has(object!)) properties.set(object!, new Set())
    properties.get(object!)!.add(key!)
  }

  return lines.map(line => {
    const { source } = line
    let statement
    try { statement = parseLine(source).statement } catch {
      if (source.split('#')[0]!.includes(from)) throw new Error('Fix syntax errors before renaming')
      return source
    }
    const positions: number[] = []
    const bound = new Set(statement.kind === 'function' ? statement.parameters : [])
    if (line.definition?.includes('.')) {
      for (const key of properties.get(line.definition.split('.')[0]!) ?? []) bound.add(key)
    }
    if (line.definition === from) positions.push(source.search(/\S/))
    const visit = (expr: Expression, locals: Set<string>): void => {
      switch (expr.type) {
        case 'call':
        case 'identifier':
          if (expr.type === 'identifier' && expr.unitLiteral) return
          if (expr.position !== undefined && !locals.has(expr.name)) {
            if (expr.name === to) throw new Error('This name already has a meaning here')
            if (expr.name === from) {
              if (locals.has(to)) throw new Error('A local name would hide this variable')
              positions.push(expr.position)
            }
          }
          if (expr.type === 'call') expr.arguments.forEach(arg => visit(arg, locals))
          return
        case 'lambda': visit(expr.body, new Set([...locals, expr.parameter])); return
        case 'binary':
          if (expr.implicit && getUnit(to) && expr.right.type === 'identifier' && expr.right.name === from) {
            throw new Error('The new name would be interpreted as a unit')
          }
          visit(expr.left, locals)
          visit(expr.right, locals)
          return
        case 'unary':
        case 'factorial': visit(expr.argument, locals); return
        case 'member': visit(expr.object, locals); return
        case 'list': expr.items.forEach(item => visit(item, locals)); return
        case 'conversion': visit(expr.value, locals); return
      }
    }
    if ('expression' in statement) visit(statement.expression, bound)
    return positions.sort((a, b) => b - a).reduce((text, pos) =>
      text.slice(0, pos) + to + text.slice(pos + from.length), source)
  }).join('\n')
}
