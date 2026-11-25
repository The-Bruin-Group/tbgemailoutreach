import { NextResponse } from 'next/server'
import { HttpError, route } from '@/lib/http'
import { getPortfolio, PORTFOLIO_MAX_BYTES, PORTFOLIO_WARN_BYTES, portfolioInfo } from '@/lib/attachments'

/**
 * GET /api/attachments/portfolio — what Send emails will attach (name, size, last updated).
 * GET /api/attachments/portfolio?download=1 — the PDF itself, to preview it.
 */
export const GET = route(async ({ req }) => {
  if (new URL(req.url).searchParams.get('download')) {
    const file = await getPortfolio()
    if (!file) throw new HttpError(404, 'no portfolio uploaded yet')
    return new NextResponse(new Uint8Array(file.bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${file.filename}"`,
        'Cache-Control': 'private, no-store',
      },
    })
  }
  return { portfolio: await portfolioInfo(), warn_bytes: PORTFOLIO_WARN_BYTES, max_bytes: PORTFOLIO_MAX_BYTES }
})
