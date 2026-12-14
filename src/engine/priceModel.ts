// Runs the gradient-boosted model exported by scripts/train_model.py.
import type { BuildingType, DealType, PropertyType } from './types'

export interface PriceTree {
  feature: number[]
  threshold: number[]
  left: number[]
  right: number[]
  value: number[]
}

export interface PriceModel {
  features: string[]
  base: number
  learningRate: number
  trees: PriceTree[]
}

/** Keyed by "deal:type". */
export type ModelCoverage = Record<
  string,
  { rows: number; minArea: number; maxArea: number; places: number[][] } | undefined
>

const minRows = 30
const maxDistanceKm = 5

export interface PriceModelInput {
  deal: DealType
  type: PropertyType
  buildingType: BuildingType
  area: number
  lat: number
  lng: number
  rooms?: number
  finishing?: string
}

const finishingLevels: Record<string, number> = { unfinished: 0, semi: 1, finished: 2, superLuxury: 3 }

export function modelFeatures(model: PriceModel, input: PriceModelInput): number[] {
  return model.features.map((name) => {
    if (name === 'isRent') return input.deal === 'rent' ? 1 : 0
    if (name.startsWith('type:')) return name === `type:${input.type}` ? 1 : 0
    if (name.startsWith('building:')) return name === `building:${input.buildingType}` ? 1 : 0
    if (name === 'logArea') return Math.log(input.area)
    if (name === 'rooms') return input.rooms ?? -1
    if (name === 'lat') return input.lat
    if (name === 'lng') return input.lng
    if (name === 'finishing') return finishingLevels[input.finishing ?? ''] ?? -1
    throw new Error(`Unknown model feature: ${name}`)
  })
}

/** Natural log of the price per m2. */
export function predictLog(model: PriceModel, features: number[]): number {
  return model.trees.reduce((total, tree) => {
    let node = 0
    while (tree.left[node] !== -1) {
      // The trainer compares 32-bit floats; fround keeps the same branch here.
      node = Math.fround(features[tree.feature[node]!]!) <= tree.threshold[node]! ? tree.left[node]! : tree.right[node]!
    }
    return total + model.learningRate * tree.value[node]!
  }, model.base)
}

/** Sale: total price. Rent: monthly rent. */
export function predictPrice(model: PriceModel, input: PriceModelInput): number {
  return Math.exp(predictLog(model, modelFeatures(model, input))) * input.area
}

/** False where the model has too little data to be worth showing. */
export function isCovered(coverage: ModelCoverage, input: PriceModelInput): boolean {
  const seen = coverage[`${input.deal}:${input.type}`]
  if (!seen || seen.rows < minRows) return false
  if (input.area < seen.minArea || input.area > seen.maxArea) return false
  return seen.places.some(([lat, lng]) => {
    const north = (lat! - input.lat) * 111
    const east = (lng! - input.lng) * 111 * Math.cos((input.lat * Math.PI) / 180)
    return Math.hypot(north, east) <= maxDistanceKm
  })
}
