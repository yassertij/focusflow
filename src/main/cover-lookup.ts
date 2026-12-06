// Finds album art for a track when Spotify does not publish one to Windows.
// Sends only "artist title" to public, keyless catalogue APIs (iTunes Search,
// then Deezer) and returns the image as a data URL, so the renderer's CSP stays
// closed to these hosts. Documented in docs/NETWORK.md; can be disabled.

const MAX_BYTES = 1_500_000

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)|\[.*?\]|feat\..*$|ft\..*$/g, '')
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .trim()
}

/** Loose match: the candidate's artist and title must overlap with ours. */
export function plausible(want: { artist: string; title: string }, got: { artist: string; title: string }) {
  const wa = norm(want.artist.split(/,|&/)[0] ?? want.artist)
  const wt = norm(want.title)
  const ga = norm(got.artist)
  const gt = norm(got.title)
  if (!wa || !wt || !ga || !gt) return false
  const artistOk = ga.includes(wa) || wa.includes(ga) || wa.split(' ').some((w) => w.length > 2 && ga.includes(w))
  const titleOk = gt.includes(wt) || wt.includes(gt) || wt.split(' ').filter((w) => w.length > 2).some((w) => gt.includes(w))
  return artistOk && titleOk
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function toDataUrl(url: string): Promise<string | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) return null
  const type = res.headers.get('content-type') ?? 'image/jpeg'
  if (!type.startsWith('image/')) return null
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > MAX_BYTES) return null
  return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`
}

interface ItunesResult {
  results?: { artistName?: string; trackName?: string; artworkUrl100?: string }[]
}
interface DeezerResult {
  data?: { title?: string; artist?: { name?: string }; album?: { cover_medium?: string; cover_big?: string } }[]
}

export async function lookupCover(artist: string, title: string): Promise<string | null> {
  const want = { artist, title }
  const term = encodeURIComponent(`${artist.split(/,|&/)[0] ?? artist} ${title}`.slice(0, 120))
  try {
    const it = (await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=5&term=${term}`)) as ItunesResult
    const hit = it.results?.find((r) => r.artworkUrl100 && plausible(want, { artist: r.artistName ?? '', title: r.trackName ?? '' }))
    if (hit?.artworkUrl100) {
      const img = await toDataUrl(hit.artworkUrl100.replace('100x100bb', '300x300bb'))
      if (img) return img
    }
  } catch {
    /* try the next catalogue */
  }
  try {
    const dz = (await getJson(`https://api.deezer.com/search?limit=5&q=${term}`)) as DeezerResult
    const hit = dz.data?.find((r) => (r.album?.cover_medium || r.album?.cover_big) && plausible(want, { artist: r.artist?.name ?? '', title: r.title ?? '' }))
    const url = hit?.album?.cover_big ?? hit?.album?.cover_medium
    if (url) return await toDataUrl(url)
  } catch {
    /* no cover */
  }
  return null
}
