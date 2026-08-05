const BINARY_LITERAL = /^0[bB][01](?:_?[01])*(?![\d_])/
const HEXADECIMAL_LITERAL = /^0[xX][\dA-Fa-f](?:_?[\dA-Fa-f])*(?![\dA-Fa-f_])/

export function readBasedNumberLiteral(source: string): string | undefined {
  return source.match(BINARY_LITERAL)?.[0] ?? source.match(HEXADECIMAL_LITERAL)?.[0]
}

export function basedNumberKind(source: string): 'binary' | 'hexadecimal' | undefined {
  if (/^0[bB]/.test(source)) return 'binary'
  if (/^0[xX]/.test(source)) return 'hexadecimal'
  return undefined
}

export function parseNumberLiteral(source: string): number {
  return Number(source.replaceAll('_', ''))
}
