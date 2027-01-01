import { MathDocument } from './document.ts'
import type { EvaluatorOptions } from './evaluator.ts'
import type { LineResult, RuntimeValue } from './types.ts'
import { getUnit, isCurrencyCode } from './units.ts'

export interface Parameter {
  kind: 'input' | 'slider' | 'literal'
  value: number
  min?: number
  max?: number
  step?: number
  start: number
  end: number
}

// Only the numeric token can be edited. Preserve units, comments and spacing.
const number = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`
const scalar = new RegExp('^(' + number + ')(?:\\s*([\\p{L}°€£¥$%]+))?$', 'iu')
const slider = new RegExp('^slider\\(\\s*(' + number + ')\\s*,\\s*(' + number + ')\\s*,\\s*(' + number + ')(?:\\s*,\\s*(' + number + '))?\\s*\\)$', 'i')

export function parameterOf(line: LineResult): Parameter | undefined {
  if (line.error || line.value?.kind === 'function' || !line.definition || line.definition.includes('.') || /^\s*unit\s/.test(line.source)) return
  const rhs = line.source.split('#')[0]!.slice(line.source.indexOf('=') + 1).trim()
  const offset = line.source.indexOf(rhs, line.source.indexOf('=') + 1)
  const range = rhs.match(slider)
  if (range) {
    const start = offset + rhs.indexOf(range[3]!, rhs.indexOf(',', rhs.indexOf(',') + 1) + 1)
    return { kind: 'slider', value: Number(range[3]), min: Number(range[1]), max: Number(range[2]),
      step: range[4] ? Number(range[4]) : undefined, start, end: start + range[3]!.length }
  }
  const input = rhs.match(/^input\(\s*(.*?)\s*\)$/i)
  const match = (input?.[1] ?? rhs).match(scalar)
  if (!match || !Number.isFinite(Number(match[1]))) return
  const unit = match[2]
  if (unit && !getUnit(unit) && !isCurrencyCode(unit) && !/^[€£¥$%]$/.test(unit)) return
  const start = offset + rhs.indexOf(match[1]!)
  return { kind: input ? 'input' : 'literal', value: Number(match[1]), start, end: start + match[1]!.length }
}

export function changeParameter(line: LineResult, value: number): string {
  const param = parameterOf(line)
  if (!param || !Number.isFinite(value) || value < (param.min ?? -Infinity) || value > (param.max ?? Infinity)) {
    throw new Error('Value outside the allowed range')
  }
  return line.source.slice(0, param.start) + value + line.source.slice(param.end)
}

// Only carry over values a visitor actually edited. A changed definition
// (including a unit or slider boundary change) belongs to the new revision.
export function mergePreview(previous: string, preview: LineResult[], incoming: string, options?: EvaluatorOptions): string {
  const prior = previous.split(/\r?\n/)
  const edits = new Map<string, { original: string, value: number }>()
  preview.forEach((line, i) => {
    const original = prior[i]
    if (!original || original === line.source || !line.definition) return
    const param = parameterOf(line)
    if (param && param.kind !== 'literal') edits.set(line.definition, { original, value: param.value })
  })
  if (!edits.size) return incoming
  const lines = new MathDocument(incoming, options).getSnapshot().lines
  return lines.map(line => {
    const edit = line.definition && edits.get(line.definition)
    return edit && edit.original === line.source && parameterOf(line) ? changeParameter(line, edit.value) : line.source
  }).join('\n')
}

export function displayedNumber(value?: RuntimeValue): number {
  if (value?.kind === 'currency') return value.amount
  if (value?.kind === 'quantity') return (value.value - (value.displayUnit?.offset ?? 0)) / (value.displayUnit?.factor ?? 1)
  throw new Error('Choose a numeric result')
}

// Damped Newton iteration on an isolated document. Always verify the actual result.
export function seekGoal(lines: LineResult[], variable: number, output: number, target: number, options?: EvaluatorOptions): number {
  const line = lines[variable]
  const param = line && parameterOf(line)
  if (!param || !line || !Number.isFinite(target)) throw new Error('Choose a variable and a finite target')
  const sources = lines.map(l => l.source)
  const probe = new MathDocument(sources.join('\n'), options)
  const clamp = (x: number) => Math.min(param.max ?? Infinity, Math.max(param.min ?? -Infinity, x))
  const error = (x: number) => {
    sources[variable] = changeParameter(line, x)
    const result = probe.update(sources.join('\n')).lines[output]
    if (result?.error) throw new Error(result.error)
    return displayedNumber(result?.value) - target
  }
  let x = param.value
  let residual = error(x)
  const tolerance = 1e-9 * Math.max(1, Math.abs(target))
  for (let iteration = 0; iteration < 40; iteration++) {
    if (Math.abs(residual) <= tolerance) {
      const snapped = param.step ? param.min! + Math.round((x - param.min!) / param.step) * param.step : x
      const rounded = Number(clamp(snapped).toPrecision(10))
      if (rounded === clamp(rounded) && Math.abs(error(rounded)) <= tolerance) return rounded
      const result = clamp(snapped)
      if (Math.abs(error(result)) <= tolerance) return result
      break
    }
    const step = Math.max(1, Math.abs(x)) * 1e-5
    const neighbor = clamp(x + step) === x ? clamp(x - step) : clamp(x + step)
    const slope = (error(neighbor) - residual) / (neighbor - x)
    if (!slope || !Number.isFinite(slope)) break
    let next = clamp(x - residual / slope)
    let nextResidual = error(next)
    for (let i = 0; i < 16 && Math.abs(nextResidual) >= Math.abs(residual); i++) {
      next = (x + next) / 2
      nextResidual = error(next)
    }
    if (Math.abs(nextResidual) >= Math.abs(residual)) break
    x = next
    residual = nextResidual
  }
  throw new Error('No matching value found. Try another starting value or variable.')
}
