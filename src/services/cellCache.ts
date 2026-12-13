const databaseName = 'mizan-cell-cache'
const storeName = 'cells'
const cacheDurationMs = 24 * 60 * 60 * 1000

interface CacheEnvelope<T> {
  key: string
  value: T
  expiresAt: number
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>()

function indexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) {
        request.result.createObjectStore(storeName, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open cell cache.'))
  })
}

async function readPersistent<T>(key: string, now: number): Promise<T | null> {
  if (!indexedDbAvailable()) return null
  try {
    const database = await openDatabase()
    return await new Promise<T | null>((resolve, reject) => {
      const request = database.transaction(storeName, 'readonly').objectStore(storeName).get(key)
      request.onsuccess = () => {
        const envelope = request.result as CacheEnvelope<T> | undefined
        if (!envelope || envelope.expiresAt <= now) {
          resolve(null)
          return
        }
        resolve(envelope.value)
      }
      request.onerror = () => reject(request.error ?? new Error('Could not read cell cache.'))
    })
  } catch {
    return null
  }
}

async function writePersistent<T>(envelope: CacheEnvelope<T>): Promise<void> {
  if (!indexedDbAvailable()) return
  try {
    const database = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const request = database
        .transaction(storeName, 'readwrite')
        .objectStore(storeName)
        .put(envelope)
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error ?? new Error('Could not write cell cache.'))
    })
  } catch {
    // IndexedDB is an optimization. Memory caching and the network query remain available.
  }
}

export async function getOrLoadCell<T>(
  key: string,
  loader: () => Promise<T>,
  now = Date.now(),
): Promise<{ value: T; fromCache: boolean }> {
  const memoryEntry = memoryCache.get(key) as CacheEnvelope<T> | undefined
  if (memoryEntry && memoryEntry.expiresAt > now) {
    return { value: memoryEntry.value, fromCache: true }
  }
  memoryCache.delete(key)

  const persistentValue = await readPersistent<T>(key, now)
  if (persistentValue !== null) {
    memoryCache.set(key, { key, value: persistentValue, expiresAt: now + cacheDurationMs })
    return { value: persistentValue, fromCache: true }
  }

  const value = await loader()
  const envelope: CacheEnvelope<T> = { key, value, expiresAt: now + cacheDurationMs }
  memoryCache.set(key, envelope)
  await writePersistent(envelope)
  return { value, fromCache: false }
}

export function clearCellCache(): void {
  memoryCache.clear()
}

export const cellCacheTtlMs = cacheDurationMs
