import { describe, expect, it, beforeEach } from 'vitest'
import { clearCellCache, getOrLoadCell } from './cellCache'

describe('geohash cell cache', () => {
  beforeEach(() => clearCellCache())

  it('does not call the loader for a memory cache hit', async () => {
    let loads = 0
    const loader = async () => {
      loads += 1
      return ['sale', 'rent']
    }

    await expect(getOrLoadCell('cell-a', loader, 1_000)).resolves.toEqual({
      value: ['sale', 'rent'],
      fromCache: false,
    })
    await expect(getOrLoadCell('cell-a', loader, 2_000)).resolves.toEqual({
      value: ['sale', 'rent'],
      fromCache: true,
    })
    expect(loads).toBe(1)
  })

  it('expires entries after 24 hours', async () => {
    let loads = 0
    const loader = async () => {
      loads += 1
      return loads
    }

    await getOrLoadCell('cell-b', loader, 1_000)
    await getOrLoadCell('cell-b', loader, 1_000 + 24 * 60 * 60 * 1000)
    expect(loads).toBe(2)
  })
})
