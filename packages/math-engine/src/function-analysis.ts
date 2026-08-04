export type FunctionFeatureKind =
  | 'root'
  | 'local-minimum'
  | 'local-maximum'
  | 'inflection'
  | 'y-intercept'

export interface FunctionGraphSample {
  x: number
  y: number | null
}

export interface FunctionGraphFeature {
  x: number
  y: number
  kinds: FunctionFeatureKind[]
}

export interface FunctionGraphAnalysis {
  samples: FunctionGraphSample[]
  features: FunctionGraphFeature[]
}

function finiteValue(evaluate: (x: number) => number, x: number): number | null {
  try {
    const value = evaluate(x)
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

function refineRoot(
  evaluate: (x: number) => number,
  leftX: number,
  leftY: number,
  rightX: number,
  rightY: number,
): [number, number] {
  let lowX = leftX
  let lowY = leftY
  let highX = rightX
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const middleX = (lowX + highX) / 2
    const middleY = finiteValue(evaluate, middleX)
    if (middleY === null) break
    if (Math.abs(middleY) < 1e-12) return [middleX, middleY]
    if (Math.sign(lowY) === Math.sign(middleY)) {
      lowX = middleX
      lowY = middleY
    } else {
      highX = middleX
    }
  }
  const x = (lowX + highX) / 2
  return [x, finiteValue(evaluate, x) ?? 0]
}

function parabolicVertex(
  evaluate: (x: number) => number,
  left: FunctionGraphSample,
  middle: FunctionGraphSample,
  right: FunctionGraphSample,
): [number, number] | null {
  if (left.y === null || middle.y === null || right.y === null) return null
  const denominator = left.y - 2 * middle.y + right.y
  if (Math.abs(denominator) < 1e-15) return [middle.x, middle.y]
  const x = middle.x + (0.5 * (left.y - right.y) * (middle.x - left.x)) / denominator
  if (x < left.x || x > right.x) return [middle.x, middle.y]
  const y = finiteValue(evaluate, x)
  return y === null ? [middle.x, middle.y] : [x, y]
}

export function analyzeFunctionGraph(
  evaluate: (x: number) => number,
  minimum: number,
  maximum: number,
  steps = 240,
): FunctionGraphAnalysis {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum >= maximum) {
    throw new Error('The minimum must be smaller than the maximum')
  }
  const safeSteps = Math.max(40, Math.min(2_000, Math.floor(steps)))
  const samples: FunctionGraphSample[] = Array.from({ length: safeSteps + 1 }, (_, index) => {
    const x = minimum + ((maximum - minimum) * index) / safeSteps
    return { x, y: finiteValue(evaluate, x) }
  })
  const values = samples.flatMap((sample) => (sample.y === null ? [] : [sample.y]))
  if (values.length === 0) return { samples, features: [] }

  const yMinimum = Math.min(...values)
  const yMaximum = Math.max(...values)
  const yRange = Math.max(1, yMaximum - yMinimum)
  const xStep = (maximum - minimum) / safeSteps
  const rootTolerance = Math.max(1e-9, yRange * 1e-7)
  const slopeTolerance = Math.max(1e-10, (yRange / (maximum - minimum)) * 1e-6)
  const curvatureTolerance = Math.max(1e-12, yRange * 1e-7)
  const candidates: Array<{ x: number; y: number; kind: FunctionFeatureKind }> = []

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index]!
    if (sample.y === null) continue
    if (Math.abs(sample.y) <= rootTolerance) {
      candidates.push({ x: sample.x, y: sample.y, kind: 'root' })
    }
    const next = samples[index + 1]
    if (next?.y !== null && next?.y !== undefined && sample.y * next.y < 0) {
      const [x, y] = refineRoot(evaluate, sample.x, sample.y, next.x, next.y)
      candidates.push({ x, y, kind: 'root' })
    }
  }

  const curvatures = new Map<number, number>()
  for (let index = 1; index < samples.length - 1; index += 1) {
    const left = samples[index - 1]!
    const middle = samples[index]!
    const right = samples[index + 1]!
    if (left.y === null || middle.y === null || right.y === null) continue
    const leftSlope = (middle.y - left.y) / (middle.x - left.x)
    const rightSlope = (right.y - middle.y) / (right.x - middle.x)
    const prominence = Math.min(Math.abs(middle.y - left.y), Math.abs(middle.y - right.y))
    if (prominence > yRange * 1e-8) {
      const kind =
        leftSlope > slopeTolerance && rightSlope < -slopeTolerance
          ? 'local-maximum'
          : leftSlope < -slopeTolerance && rightSlope > slopeTolerance
            ? 'local-minimum'
            : undefined
      if (kind) {
        const vertex = parabolicVertex(evaluate, left, middle, right)
        if (vertex) candidates.push({ x: vertex[0], y: vertex[1], kind })
      }
    }
    curvatures.set(index, left.y - 2 * middle.y + right.y)
  }

  for (let index = 2; index < samples.length - 2; index += 1) {
    const previous = curvatures.get(index - 1)
    const current = curvatures.get(index)
    const next = curvatures.get(index + 1)
    if (previous === undefined || current === undefined || next === undefined) continue
    const crossesAtSample =
      Math.abs(current) <= curvatureTolerance && Math.sign(previous) !== Math.sign(next)
    const crossesBetween = previous * current < 0
    if (!crossesAtSample && !crossesBetween) continue
    const x = crossesAtSample
      ? samples[index]!.x
      : samples[index - 1]!.x +
        ((samples[index]!.x - samples[index - 1]!.x) * Math.abs(previous)) /
          (Math.abs(previous) + Math.abs(current))
    const y = finiteValue(evaluate, x)
    if (y !== null) candidates.push({ x, y, kind: 'inflection' })
  }

  if (minimum <= 0 && maximum >= 0) {
    const y = finiteValue(evaluate, 0)
    if (y !== null) candidates.push({ x: 0, y, kind: 'y-intercept' })
  }

  for (const extremum of candidates.filter((candidate) =>
    candidate.kind === 'local-minimum' || candidate.kind === 'local-maximum')) {
    if (Math.abs(extremum.y) <= rootTolerance) {
      candidates.push({ ...extremum, kind: 'root' })
    }
  }

  const features: FunctionGraphFeature[] = []
  for (const candidate of candidates.sort((left, right) => left.x - right.x)) {
    const existing = features.find(
      (feature) =>
        Math.abs(feature.x - candidate.x) <= xStep * 0.55 &&
        Math.abs(feature.y - candidate.y) <= yRange * 1e-5,
    )
    if (existing) {
      if (!existing.kinds.includes(candidate.kind)) existing.kinds.push(candidate.kind)
      if (Math.abs(candidate.y) < Math.abs(existing.y)) {
        existing.x = candidate.x
        existing.y = candidate.y
      }
    } else {
      features.push({ x: candidate.x, y: candidate.y, kinds: [candidate.kind] })
    }
  }

  const limited: FunctionGraphFeature[] = []
  const counts = new Map<FunctionFeatureKind, number>()
  for (const feature of features) {
    const primary = feature.kinds[0]!
    const count = counts.get(primary) ?? 0
    if (count >= 12 || limited.length >= 40) continue
    counts.set(primary, count + 1)
    limited.push(feature)
  }
  return { samples, features: limited }
}
