import { route } from '@/lib/http'
import { portfolioUploadUrl } from '@/lib/attachments'

/**
 * POST /api/admin/portfolio — a one-time URL for the admin's browser to upload a replacement
 * portfolio straight to storage (bypassing the function body size limit). The bucket itself
 * only accepts PDFs up to 20 MB; the page enforces the tighter email-friendly limit.
 */
export const POST = route(async () => ({ upload_url: await portfolioUploadUrl() }), { admin: true })
