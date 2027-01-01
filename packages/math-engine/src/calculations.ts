import type { ColorValue } from './types.ts'

export function formatColor({ channels, format }: ColorValue): string {
  if (format === 'hex') return '#' + channels.map(n => n.toString(16).padStart(2, '0')).join('')
  if (format === 'rgb') return 'rgb(' + channels.join(', ') + ')'
  const [r, g, b] = channels.map(n => n / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const light = (max + min) / 2
  const saturation = delta ? delta / (1 - Math.abs(2 * light - 1)) : 0
  const hue = !delta ? 0 : max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return 'hsl(' + (Math.round(hue * 60 + 360) % 360) + ', ' + Math.round(100 * saturation) + '%, ' + Math.round(100 * light) + '%)'
}

export function regression(x: number[], y: number[]) {
  if (x.length < 2 || x.length !== y.length || !x.every(Number.isFinite) || !y.every(Number.isFinite)) {
    throw new Error('Provide two equally sized lists with at least two finite observations')
  }
  const average = (a: number[]) => a.reduce((sum, n) => sum + n, 0) / a.length
  const meanX = average(x)
  const meanY = average(y)
  let xx = 0, yy = 0, xy = 0
  x.forEach((value, i) => {
    const dx = value - meanX
    const dy = y[i]! - meanY
    xx += dx * dx
    yy += dy * dy
    xy += dx * dy
  })
  if (!xx) throw new Error('Regression requires different x values')
  const slope = xy / xx
  return { slope, intercept: meanY - slope * meanX, r2: yy ? Math.min(1, xy * xy / (xx * yy)) : 1 }
}

export function financeFactor(name: string, rate: number, years: number, frequency: number): number {
  const periods = years * frequency
  const interest = rate / frequency
  if (!Number.isFinite(rate) || interest <= -1 || !Number.isFinite(periods) || years < 0) {
    throw new Error('Invalid rate or duration')
  }
  const growth = periods * Math.log1p(interest)
  if (name === 'compoundinterest') return Math.exp(growth)
  if (name === 'presentvalue') return Math.exp(-growth)
  if (name === 'simpleinterest') return 1 + years * rate
  if (!Number.isInteger(periods) || !periods) throw new Error('Expected a positive whole number of payments')
  return interest === 0 ? 1 / periods : -interest / Math.expm1(-growth)
}
