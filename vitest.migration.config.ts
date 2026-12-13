import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['scripts/migrate-data.emulator.test.ts'], testTimeout: 15_000 },
})
