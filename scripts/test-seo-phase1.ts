import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { test } from 'node:test'
import { normalizeProviderWebsite } from '../lib/providerWebsite'

test('provider links normalize real domain names and reject unsafe or relative input', () => {
  for (const host of [
    'carecollectsmobile.com', 'idahoblooddraws.com', 'truecollection.org', 'venxpress.com',
    'www.alphaparamedical.com', 'www.atrulyuniquetouch.com', 'www.nam-medical.com',
    'www.nealpremierdrugtesting.com', 'www.noblemedlab.com', 'www.trustedcarelabs.com',
  ]) {
    assert.equal(normalizeProviderWebsite(host), `https://${host}/`)
  }
  assert.equal(normalizeProviderWebsite(' HTTP://Example.org:8080/book?a=1#visit '), 'http://example.org:8080/book?a=1#visit')
  assert.equal(normalizeProviderWebsite('example.org/book'), 'https://example.org/book')
  for (const value of [
    undefined, '', '/provider/test', '//example.org', 'javascript:alert(1)', 'data:text/html,test',
    'ftp://example.org', 'https:example.org', 'https:///example.org', 'https://user:pass@example.org',
    'https://example.org\\@bad.org', 'https://exam\nple.org', 'https://localhost', 'https://127.0.0.1',
  ]) {
    assert.equal(normalizeProviderWebsite(value), undefined, value)
  }
})

test('a provider read failure rejects, keeps the last successful Next cache entry, and differs from an empty query', async (t) => {
  // Next's server bootstrap normally installs this before loading App Router modules.
  globalThis.AsyncLocalStorage ??= AsyncLocalStorage
  const { unstable_cache } = await import('next/cache')
  const { staticGenerationAsyncStorage } = await import('next/dist/client/components/static-generation-async-storage.external')
  const runtime = globalThis as typeof globalThis & { prisma?: unknown }
  const failure = Object.assign(new Error('synthetic pool timeout'), { code: 'P2024' })
  let results: object[] | Error = [{ id: 'p1', slug: 'example', name: 'Example' }]
  runtime.prisma = {
    provider: {
      findMany: async () => {
        if (results instanceof Error) throw results
        return results
      },
      findFirst: async () => {
        if (results instanceof Error) throw results
        return results[0] ?? null
      },
    },
  }
  t.after(() => { delete runtime.prisma })
  const log = t.mock.method(console, 'error', () => {})
  const { getAllProviders, getProviderBySlug, ProviderDirectoryUnavailable } = await import('../lib/providers-db')
  const { GET } = await import('../app/api/providers/route')
  const { NextRequest } = await import('next/server')
  const apiRequest = new NextRequest('https://www.mobilephlebotomy.org/api/providers')
  const entries = new Map<string, unknown>()
  let stale = false
  const fakeCache = {
    fetchCacheKey: async (key: string) => key,
    get: async (key: string) => entries.has(key) ? { isStale: stale, value: entries.get(key) } : null,
    set: async (key: string, value: unknown) => { entries.set(key, value) },
  }
  const store = {
    urlPathname: '/us/test',
    incrementalCache: fakeCache as unknown as NonNullable<NonNullable<ReturnType<typeof staticGenerationAsyncStorage.getStore>>['incrementalCache']>,
    isStaticGeneration: false,
    pendingRevalidates: {},
  }
  const cached = unstable_cache(getAllProviders, ['provider-directory-test'], { revalidate: 300 })
  await staticGenerationAsyncStorage.run(store, async () => {
    assert.equal((await cached())[0].slug, 'example')
    assert.equal(entries.size, 1)
    const saved = [...entries.values()][0]

    results = failure
    stale = true
    assert.equal((await cached())[0].slug, 'example')
    await Promise.all(Object.values(store.pendingRevalidates))
    assert.equal([...entries.values()][0], saved)
    assert.ok(log.mock.calls.some(call => call.arguments[0] === '[provider-directory] read_failed'))

    entries.clear()
    await assert.rejects(cached(), ProviderDirectoryUnavailable)
    assert.equal(entries.size, 0)
    await assert.rejects(getProviderBySlug('example'), ProviderDirectoryUnavailable)
    assert.equal((await GET(apiRequest)).status, 503)

    results = []
    stale = false
    assert.deepEqual(await cached(), [])
    assert.equal(entries.size, 1)
    assert.equal(await getProviderBySlug('missing'), null)
    const emptyResponse = await GET(apiRequest)
    assert.equal(emptyResponse.status, 200)
    assert.deepEqual(await emptyResponse.json(), [])
  })
})
