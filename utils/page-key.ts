/** Two URLs with the same key show the same page, so they share pins. */
export function pageKey(url: string): string {
  const { origin, pathname, search, hash } = new URL(url)
  const isHashRoute = hash.startsWith('#/') || hash.startsWith('#!')
  return origin + pathname + search + (isHashRoute ? hash : '')
}
