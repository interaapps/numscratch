import {
  EvaluationError,
  evaluateExpression,
  isBuiltinName,
  isReservedName,
  type EvaluationContext,
  type EvaluatorOptions,
} from './evaluator.ts'
import { formatValue } from './format.ts'
import { parseLine } from './parser.ts'
import { createDimension, getUnit, isCurrencyCode } from './units.ts'
import type {
  DocumentDefinition,
  DocumentSnapshot,
  LineResult,
  ParsedLine,
  RuntimeValue,
} from './types.ts'

interface DocumentNode {
  id: number
  source: string
  parsed?: ParsedLine
  parseError?: string
  structureError?: string
  objectOwnerId?: number
  propertyName?: string
  dependencyNodeIds: Set<number>
  previousNodeId?: number
  evaluated: boolean
  value?: RuntimeValue
  evaluationError?: string
}

function chartType(name: string): LineResult['chart'] {
  const type = name.toLowerCase()
  return type === 'pie' || type === 'bar' || type === 'line' ? type : undefined
}

function usesClock(node: DocumentNode, names: readonly string[]): boolean {
  for (const name of node.parsed?.dependencies ?? []) if (names.includes(name.toLowerCase())) return true
  return false
}

function setsEqual(left: Set<number>, right: Set<number>): boolean {
  if (left.size !== right.size) return false
  for (const value of left) if (!right.has(value)) return false
  return true
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isDefinition(node: DocumentNode): boolean {
  if (node.objectOwnerId !== undefined) return false
  return (
    node.parsed?.statement.kind === 'assignment' ||
    node.parsed?.statement.kind === 'function' ||
    node.parsed?.statement.kind === 'object-start'
  )
}

function definitionName(node: DocumentNode): string | undefined {
  const statement = node.parsed?.statement
  return statement?.kind === 'assignment' ||
    statement?.kind === 'function' ||
    statement?.kind === 'object-start'
    ? statement.name
    : undefined
}

export class MathDocument {
  private nodes: DocumentNode[] = []
  private baseUnits = new Map<string, RuntimeValue>()
  private definitions = new Map<string, DocumentNode>()
  private objectProperties = new Map<number, Map<string, DocumentNode>>()
  private reverseDependencies = new Map<number, Set<number>>()
  private nextNodeId = 1
  private evaluatorOptions: EvaluatorOptions
  private functionEvaluator?: (name: string, args: RuntimeValue[]) => RuntimeValue
  private snapshot: DocumentSnapshot = {
    lines: [],
    stats: { parsedLines: 0, recalculatedLines: 0, cachedLines: 0 },
  }

  constructor(source = '', evaluatorOptions: EvaluatorOptions = {}) {
    this.evaluatorOptions = { ...evaluatorOptions }
    this.update(source)
  }

  update(source: string): DocumentSnapshot {
    const previousTimePrecision = this.evaluatorOptions.dateTimePrecision ?? 'second'
    const lines = source.replace(/\r\n?/g, '\n').split('\n')
    const oldNodes = this.nodes
    let prefixLength = 0
    while (
      prefixLength < oldNodes.length &&
      prefixLength < lines.length &&
      oldNodes[prefixLength]!.source === lines[prefixLength]
    ) {
      prefixLength += 1
    }

    let suffixLength = 0
    while (
      suffixLength < oldNodes.length - prefixLength &&
      suffixLength < lines.length - prefixLength &&
      oldNodes[oldNodes.length - 1 - suffixLength]!.source === lines[lines.length - 1 - suffixLength]
    ) {
      suffixLength += 1
    }

    const nextNodes: DocumentNode[] = oldNodes.slice(0, prefixLength)
    const changedNodeIds = new Set<number>()
    let parsedLines = 0

    for (let index = prefixLength; index < lines.length - suffixLength; index += 1) {
      const node = this.createNode(lines[index] ?? '')
      nextNodes.push(node)
      changedNodeIds.add(node.id)
      parsedLines += 1
    }

    if (suffixLength > 0) nextNodes.push(...oldNodes.slice(oldNodes.length - suffixLength))
    this.nodes = nextNodes

    this.objectProperties = new Map()
    const oldObjectStates = new Map(
      this.nodes.map((node) => [
        node.id,
        {
          ownerId: node.objectOwnerId,
          propertyName: node.propertyName,
          structureError: node.structureError,
        },
      ]),
    )
    let activeObject: DocumentNode | undefined
    for (const node of this.nodes) {
      node.objectOwnerId = undefined
      node.propertyName = undefined
      node.structureError = undefined

      const statement = node.parsed?.statement
      if (activeObject) {
        if (statement?.kind === 'object-end') {
          activeObject = undefined
        } else if (statement?.kind === 'assignment') {
          node.objectOwnerId = activeObject.id
          node.propertyName = statement.name
          const properties = this.objectProperties.get(activeObject.id) ?? new Map()
          properties.set(statement.name, node)
          this.objectProperties.set(activeObject.id, properties)
        } else if (statement && statement.kind !== 'empty') {
          node.structureError = 'Object blocks can only contain property assignments'
        }
      } else if (statement?.kind === 'object-start') {
        if (isReservedName(statement.name)) {
          node.structureError = `"${statement.name}" is a reserved name`
        }
        activeObject = node
        this.objectProperties.set(node.id, new Map())
      } else if (statement?.kind === 'object-end') {
        node.structureError = 'Unexpected closing brace'
      } else if (statement?.kind === 'assignment' && statement.unit && getUnit(statement.name)) {
        node.structureError = 'Cannot redefine a built-in unit'
      } else if (statement?.kind === 'assignment' && isReservedName(statement.name)) {
        node.structureError = `"${statement.name}" is a reserved name`
      }

    }
    if (activeObject) {
      activeObject.structureError = 'Missing closing brace'
    }
    for (const node of this.nodes) {
      const previousState = oldObjectStates.get(node.id)
      if (
        previousState?.ownerId !== node.objectOwnerId ||
        previousState?.propertyName !== node.propertyName ||
        previousState?.structureError !== node.structureError
      ) {
        changedNodeIds.add(node.id)
      }
    }

    this.definitions = new Map()
    for (const node of this.nodes) {
      if (node.parseError || node.structureError) continue
      const name = definitionName(node)
      if (name && isDefinition(node)) this.definitions.set(name, node)
    }

    const oldBases = this.baseUnits
    this.baseUnits = new Map()
    for (const node of this.definitions.values()) {
      const statement = node.parsed?.statement
      if (statement?.kind !== 'assignment' || !statement.unit) continue
      const expr = statement.expression
      if (expr.type !== 'binary' || !expr.implicit || expr.right.type !== 'identifier') continue
      const base = expr.right.name
      if (!getUnit(base) && !isReservedName(base) && !this.definitions.has(base)) {
        this.baseUnits.set(base, {
          kind: 'quantity', value: 1, isUnitLiteral: true,
          dimension: { ...createDimension(), ['custom:' + base]: 1 },
          displayUnit: { symbol: base, factor: 1 },
        })
      }
    }

    let previousCandidate: DocumentNode | undefined
    for (const node of this.nodes) {
      const oldDependencies = node.dependencyNodeIds
      const oldPrevious = node.previousNodeId
      const dependencyNodeIds = new Set<number>()

      if (node.parsed?.statement.kind === 'object-start') {
        for (const property of this.objectProperties.get(node.id)?.values() ?? []) {
          dependencyNodeIds.add(property.id)
        }
      }

      for (const dependency of node.parsed?.dependencies ?? []) {
        if (oldBases.has(dependency) !== this.baseUnits.has(dependency)) changedNodeIds.add(node.id)
        if (isBuiltinName(dependency)) continue
        const siblingProperty = node.objectOwnerId
          ? this.objectProperties.get(node.objectOwnerId)?.get(dependency)
          : undefined
        const definition = siblingProperty ?? this.definitions.get(dependency)
        if (definition) dependencyNodeIds.add(definition.id)
        else if (getUnit(dependency) || isCurrencyCode(dependency) || isReservedName(dependency)) continue
      }

      node.previousNodeId = node.parsed?.usesPrevious ? previousCandidate?.id : undefined
      if (node.previousNodeId !== undefined) dependencyNodeIds.add(node.previousNodeId)
      node.dependencyNodeIds = dependencyNodeIds

      if (!setsEqual(oldDependencies, dependencyNodeIds) || oldPrevious !== node.previousNodeId) {
        changedNodeIds.add(node.id)
      }

      if (
        node.source.trim() &&
        node.parsed?.statement.kind !== 'empty' &&
        node.parsed?.statement.kind !== 'object-end'
      ) {
        previousCandidate = node
      }
    }

    const reverseDependencies = new Map<number, Set<number>>()
    for (const node of this.nodes) {
      for (const dependencyId of node.dependencyNodeIds) {
        const dependents = reverseDependencies.get(dependencyId) ?? new Set<number>()
        dependents.add(node.id)
        reverseDependencies.set(dependencyId, dependents)
      }
    }
    this.reverseDependencies = reverseDependencies

    const nextTimePrecision = this.usesMillisecondUnit() ? 'millisecond' : 'second'
    this.evaluatorOptions = { ...this.evaluatorOptions, dateTimePrecision: nextTimePrecision }
    if (nextTimePrecision !== previousTimePrecision) {
      for (const node of this.nodes) {
        if (usesClock(node, ['now'])) changedNodeIds.add(node.id)
      }
    }

    const dirtyIds = new Set(changedNodeIds)
    const queue = [...changedNodeIds]
    while (queue.length > 0) {
      const changedId = queue.shift()!
      for (const dependentId of reverseDependencies.get(changedId) ?? []) {
        if (dirtyIds.has(dependentId)) continue
        dirtyIds.add(dependentId)
        queue.push(dependentId)
      }
    }

    for (const node of this.nodes) {
      if (!dirtyIds.has(node.id)) continue
      node.evaluated = false
      node.value = undefined
      node.evaluationError = undefined
    }

    this.snapshot = this.evaluateDocument(parsedLines)
    return this.snapshot
  }

  getSnapshot(): DocumentSnapshot {
    return this.snapshot
  }

  /** Returns the live refresh cadence needed by this document, or undefined for static documents. */
  getTimeRefreshInterval(): number | undefined {
    const usesNow = this.nodes.some((node) => usesClock(node, ['now']))
    if (!usesNow) return this.nodes.some(node => usesClock(node, ['today', 'tomorrow', 'yesterday'])) ? 60_000 : undefined
    return this.usesMillisecondUnit() ? 50 : 1_000
  }

  /** Update clock and calendar expressions and their dependents. */
  refreshTime(): DocumentSnapshot {
    const dirtyIds = new Set(
      this.nodes
        .filter((node) => usesClock(node, ['now', 'today', 'tomorrow', 'yesterday']))
        .map((node) => node.id),
    )
    const queue = [...dirtyIds]
    while (queue.length > 0) {
      const changedId = queue.shift()!
      for (const dependentId of this.reverseDependencies.get(changedId) ?? []) {
        if (dirtyIds.has(dependentId)) continue
        dirtyIds.add(dependentId)
        queue.push(dependentId)
      }
    }

    if (dirtyIds.size === 0) return this.snapshot
    for (const node of this.nodes) {
      if (!dirtyIds.has(node.id)) continue
      node.evaluated = false
      node.value = undefined
      node.evaluationError = undefined
    }
    this.snapshot = this.evaluateDocument(0)
    return this.snapshot
  }

  evaluateFunction(name: string, args: readonly number[]): RuntimeValue {
    if (!this.functionEvaluator) throw new EvaluationError('The document is not ready')
    return this.functionEvaluator(
      name,
      args.map((value) => ({
        kind: 'quantity',
        value,
        dimension: createDimension(),
      })),
    )
  }

  setCurrencyRates(currencyRates: Readonly<Record<string, number>>): DocumentSnapshot {
    if (this.evaluatorOptions.currencyRates === currencyRates) return this.snapshot
    this.evaluatorOptions = { ...this.evaluatorOptions, currencyRates }

    const dirtyIds = new Set(
      this.nodes
        .filter((node) =>
          [...(node.parsed?.dependencies ?? [])].some((dependency) => isCurrencyCode(dependency)),
        )
        .map((node) => node.id),
    )
    const queue = [...dirtyIds]
    while (queue.length > 0) {
      const changedId = queue.shift()!
      for (const dependentId of this.reverseDependencies.get(changedId) ?? []) {
        if (dirtyIds.has(dependentId)) continue
        dirtyIds.add(dependentId)
        queue.push(dependentId)
      }
    }

    for (const node of this.nodes) {
      if (!dirtyIds.has(node.id)) continue
      node.evaluated = false
      node.value = undefined
      node.evaluationError = undefined
    }

    this.snapshot = this.evaluateDocument(0)
    return this.snapshot
  }

  getDefinitionsBefore(lineIndex: number): DocumentDefinition[] {
    const definitions = new Map<string, DocumentDefinition>()
    for (const node of this.nodes.slice(0, Math.max(0, lineIndex))) {
      if (node.parseError || node.structureError) continue
      const statement = node.parsed?.statement
      if (statement?.kind === 'assignment' && node.objectOwnerId === undefined) {
        definitions.set(statement.name, { name: statement.name, kind: 'variable' })
      } else if (statement?.kind === 'function') {
        definitions.set(statement.name, {
          name: statement.name,
          kind: 'function',
          parameters: [...statement.parameters],
        })
      } else if (statement?.kind === 'object-start') {
        definitions.set(statement.name, {
          name: statement.name,
          kind: 'object',
          properties: [...(this.objectProperties.get(node.id)?.keys() ?? [])],
        })
      }
    }
    return [...definitions.values()]
  }

  private createNode(source: string): DocumentNode {
    const node: DocumentNode = {
      id: this.nextNodeId++,
      source,
      dependencyNodeIds: new Set(),
      evaluated: false,
    }
    try {
      node.parsed = parseLine(source)
      const statement = node.parsed.statement
      if (
        statement.kind === 'function' &&
        isReservedName(statement.name)
      ) {
        throw new EvaluationError(`"${statement.name}" is a reserved name`)
      }
      if (
        statement.kind === 'function' &&
        statement.parameters.some((parameter) => isReservedName(parameter))
      ) {
        throw new EvaluationError('Function parameters cannot use reserved names')
      }
    } catch (error) {
      node.parseError = errorMessage(error)
    }
    return node
  }

  private usesMillisecondUnit(): boolean {
    return this.nodes.some((node) =>
      [...(node.parsed?.unitNames ?? [])].some((name) => getUnit(name)?.symbol === 'ms'),
    )
  }

  private evaluateDocument(parsedLines: number): DocumentSnapshot {
    const recalculatedIds = new Set<number>()
    const cachedIds = new Set<number>()
    const nodesById = new Map(this.nodes.map((node) => [node.id, node]))
    const evaluatingIds = new Set<number>()
    const activeFunctionCalls = new Set<string>()

    const evaluateNode = (node: DocumentNode): RuntimeValue | undefined => {
      if (node.parseError) throw new EvaluationError(node.parseError)
      if (node.structureError) throw new EvaluationError(node.structureError)
      if (
        node.parsed?.statement.kind === 'empty' ||
        node.parsed?.statement.kind === 'object-end'
      ) {
        return undefined
      }
      if (node.evaluated) {
        if (!recalculatedIds.has(node.id)) cachedIds.add(node.id)
        if (node.evaluationError) throw new EvaluationError(node.evaluationError)
        return node.value
      }
      if (evaluatingIds.has(node.id)) throw new EvaluationError('Circular dependency detected')

      evaluatingIds.add(node.id)
      recalculatedIds.add(node.id)
      try {
        const statement = node.parsed!.statement
        if (statement.kind === 'function') {
          node.value = { kind: 'function', name: statement.name, parameters: statement.parameters }
        } else if (statement.kind === 'object-start') {
          const entries: Record<string, RuntimeValue> = Object.create(null)
          for (const [name, property] of this.objectProperties.get(node.id) ?? []) {
            const value = evaluateNode(property)
            if (value) entries[name] = value
          }
          node.value = { kind: 'object', entries }
        } else {
          const expression = statement.expression
          node.value = evaluateExpression(
            expression,
            createContext(node, new Map()),
            this.evaluatorOptions,
          )
          if (statement.kind === 'assignment' && statement.unit) {
            const unit = node.value
            if (unit.kind !== 'quantity' || unit.displayUnit?.offset || !Number.isFinite(unit.value) || unit.value <= 0) {
              throw new EvaluationError('A custom unit requires a positive linear quantity')
            }
            node.value = { ...unit, displayUnit: { symbol: statement.name, factor: unit.value }, isUnitLiteral: true }
          }
        }
      } catch (error) {
        node.evaluationError = errorMessage(error)
        node.value = undefined
      } finally {
        node.evaluated = true
        evaluatingIds.delete(node.id)
      }

      if (node.evaluationError) throw new EvaluationError(node.evaluationError)
      return node.value
    }

    const createContext = (
      currentNode: DocumentNode,
      locals: ReadonlyMap<string, RuntimeValue>,
    ): EvaluationContext => ({
      resolve: (name) => {
        const local = locals.get(name)
        if (local) return local
        const siblingProperty = currentNode.objectOwnerId
          ? this.objectProperties.get(currentNode.objectOwnerId)?.get(name)
          : undefined
        const definition = siblingProperty ?? this.definitions.get(name)
        return definition ? evaluateNode(definition) : this.baseUnits.get(name)
      },
      previous: () => {
        const previous = currentNode.previousNodeId
          ? nodesById.get(currentNode.previousNodeId)
          : undefined
        return previous ? evaluateNode(previous) : undefined
      },
      call: (name, args) => {
        const definition = this.definitions.get(name)
        const statement = definition?.parsed?.statement
        if (!definition || statement?.kind !== 'function') return undefined
        if (args.length !== statement.parameters.length) {
          throw new EvaluationError(
            `${name} expects ${statement.parameters.length} argument${statement.parameters.length === 1 ? '' : 's'}`,
          )
        }
        if (activeFunctionCalls.has(name)) {
          throw new EvaluationError(`Recursive function call detected: ${name}`)
        }

        evaluateNode(definition)
        const functionLocals = new Map<string, RuntimeValue>()
        statement.parameters.forEach((parameter, index) => functionLocals.set(parameter, args[index]!))
        activeFunctionCalls.add(name)
        try {
          return evaluateExpression(
            statement.expression,
            createContext(definition, functionLocals),
            this.evaluatorOptions,
          )
        } finally {
          activeFunctionCalls.delete(name)
        }
      },
    })

    this.functionEvaluator = (name, args) => {
      const definition = this.definitions.get(name)
      if (!definition || definition.parsed?.statement.kind !== 'function') {
        throw new EvaluationError(`Unknown function: ${name}`)
      }
      const result = createContext(definition, new Map()).call(name, args)
      if (!result) throw new EvaluationError(`Unknown function: ${name}`)
      return result
    }

    const lines: LineResult[] = this.nodes.map((node) => {
      const statement = node.parsed?.statement
      const owner = node.objectOwnerId ? nodesById.get(node.objectOwnerId) : undefined
      const ownerName = owner ? definitionName(owner) : undefined
      const definition = node.propertyName && ownerName
        ? `${ownerName}.${node.propertyName}`
        : isDefinition(node)
          ? definitionName(node)
          : undefined
      const staticError = node.parseError ?? node.structureError
      if (staticError) {
        return { id: node.id, source: node.source, formatted: '', error: staticError, definition }
      }
      if (!statement || statement.kind === 'empty' || statement.kind === 'object-end') {
        return { id: node.id, source: node.source, formatted: '' }
      }

      try {
        const value = evaluateNode(node)
        return {
          id: node.id,
          source: node.source,
          value,
          formatted: value ? formatValue(value) : '',
          dependencies: [...node.dependencyNodeIds],
          chart: 'expression' in statement && statement.expression.type === 'call'
            ? chartType(statement.expression.name) : undefined,
          definition,
        }
      } catch (error) {
        return {
          id: node.id,
          source: node.source,
          formatted: '',
          error: errorMessage(error),
          definition,
        }
      }
    })

    return {
      lines,
      stats: {
        parsedLines,
        recalculatedLines: recalculatedIds.size,
        cachedLines: cachedIds.size,
      },
    }
  }
}
