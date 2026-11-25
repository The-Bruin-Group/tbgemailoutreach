import 'server-only'
import { db } from './supabase/admin'

/**
 * The TBG portfolio PDF that Send emails attaches. It lives in the private `attachments`
 * storage bucket so admins can replace it from the Team page without a redeploy.
 */
export const PORTFOLIO_PATH = 'portfolio.pdf'
export const PORTFOLIO_FILENAME = 'The Bruin Group - Portfolio.pdf'
const BUCKET = 'attachments'

/** Above this, warn: big attachments from a new sender tend to land in spam or bounce. */
export const PORTFOLIO_WARN_BYTES = 8 * 1024 * 1024
/** Gmail's limit is 25 MB per message after base64 (+~37%), so cap the file well under it. */
export const PORTFOLIO_MAX_BYTES = 17 * 1024 * 1024

export interface PortfolioInfo {
  filename: string
  size: number
  updated_at: string
}

export async function portfolioInfo(): Promise<PortfolioInfo | null> {
  const { data, error } = await db().storage.from(BUCKET).list('', { search: PORTFOLIO_PATH, limit: 10 })
  if (error) throw new Error(`storage list failed: ${error.message}`)
  const file = data?.find((f) => f.name === PORTFOLIO_PATH)
  if (!file) return null
  return {
    filename: PORTFOLIO_FILENAME,
    size: Number((file.metadata as { size?: number } | null)?.size ?? 0),
    updated_at: file.updated_at ?? file.created_at ?? '',
  }
}

// A batch sends up to dozens of emails back to back; keep the bytes in memory between them.
// Re-checked every few minutes so a replaced portfolio is picked up without a redeploy.
const TTL_MS = 5 * 60 * 1000
let cache: { bytes: Buffer; version: string; checkedAt: number } | null = null

export async function getPortfolio(): Promise<{ filename: string; bytes: Buffer } | null> {
  if (cache && Date.now() - cache.checkedAt < TTL_MS) return { filename: PORTFOLIO_FILENAME, bytes: cache.bytes }
  const info = await portfolioInfo()
  if (!info) {
    cache = null
    return null
  }
  if (cache && cache.version === info.updated_at) {
    cache.checkedAt = Date.now()
    return { filename: PORTFOLIO_FILENAME, bytes: cache.bytes }
  }
  const { data, error } = await db().storage.from(BUCKET).download(PORTFOLIO_PATH)
  if (error || !data) throw new Error(`storage download failed: ${error?.message ?? 'no data'}`)
  const bytes = Buffer.from(await data.arrayBuffer())
  cache = { bytes, version: info.updated_at, checkedAt: Date.now() }
  return { filename: PORTFOLIO_FILENAME, bytes }
}

/** A one-time URL the admin's browser uploads a replacement to directly (no size limit from our server). */
export async function portfolioUploadUrl() {
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(PORTFOLIO_PATH, { upsert: true })
  if (error || !data) throw new Error(`could not create upload URL: ${error?.message ?? 'no data'}`)
  cache = null
  return data.signedUrl
}
