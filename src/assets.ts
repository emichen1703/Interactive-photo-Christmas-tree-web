const assetBase = new URL(import.meta.env.BASE_URL, document.baseURI)

export function assetUrl(path: string) {
  return new URL(path.replace(/^\//, ''), assetBase).href
}
