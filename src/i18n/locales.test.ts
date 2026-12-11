import { describe, expect, it } from 'vitest'
import arabic from './ar.json'
import english from './en.json'

function getLeafPaths(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return typeof child === 'object' && child !== null
      ? getLeafPaths(child, path)
      : [path]
  })
}

describe('translation resources', () => {
  it('provide the same translation keys in Arabic and English', () => {
    expect(getLeafPaths(arabic).sort()).toEqual(getLeafPaths(english).sort())
  })
})
