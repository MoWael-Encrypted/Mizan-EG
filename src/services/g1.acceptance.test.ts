import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estimateValuationReads } from './usage'

describe('Addendum 3 G1 acceptance checks', () => {
  it('keeps 100 one-cell valuations under 30,000 estimated reads', () => {
    const estimatedReads = Array.from({ length: 100 }, () => estimateValuationReads(1, 120))
      .reduce((total, reads) => total + reads, 0)
    expect(estimatedReads).toBeLessThan(30_000)
  })

  it('does not use realtime listeners for list or listing services', () => {
    const sourceFiles = [
      'src/services/valuation.ts',
      'src/services/committee.ts',
      'src/services/government.ts',
      'src/services/importListings.ts',
    ]
    for (const sourceFile of sourceFiles) {
      expect(readFileSync(sourceFile, 'utf8')).not.toContain('onSnapshot')
    }
  })
})
