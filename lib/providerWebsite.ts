/** Turn a provider-entered website into an absolute public web link. */
export function normalizeProviderWebsite(value?: string | null): string | undefined {
  const input = value?.trim()
  if (!input || /[\s\\\u0000-\u001f\u007f]/.test(input)) return

  const absolute = /^https?:\/\//i.test(input)
  // Accept a bare domain (optionally with port, path, query or fragment).
  // Require a host before the first slash to reject relative URLs and schemes.
  if (!absolute && !/^[^/:?#@]+\.[^/:?#@]+(?::\d+)?(?:[/?#]|$)/.test(input)) return
  if (absolute && !/^https?:\/\/[^/]/i.test(input)) return

  try {
    const url = new URL(absolute ? input : `https://${input}`)
    if (
      url.username || url.password ||
      !url.hostname.includes('.') || url.hostname.endsWith('.') ||
      !url.hostname.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) ||
      !/[a-z]/i.test(url.hostname.split('.').at(-1) ?? '')
    ) return
    return url.href
  } catch {
    return
  }
}
