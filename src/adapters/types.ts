import type { CollectionMethod, ComparableListing, SourceType } from '../engine/types'

export interface AdapterDescriptor {
  id: string
  nameAr: string
  nameEn: string
  sourceType: SourceType
  collectionMethod: CollectionMethod
  isSimulation: boolean
  schemaFields: readonly string[]
  notesAr: string
  notesEn: string
}

export interface DataSourceAdapter<TRecord = Record<string, unknown>> {
  id: string
  describe(): AdapterDescriptor
  fetch(): Promise<TRecord[]>
  toListings(records: TRecord[]): ComparableListing[]
}
