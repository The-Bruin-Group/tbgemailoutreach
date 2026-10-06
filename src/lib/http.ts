import 'server-only'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getSession } from './auth'
import type { Member } from './types'

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message)
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg)
export const forbidden = (msg = 'forbidden') => new HttpError(403, msg)
export const notFound = (msg = 'not found') => new HttpError(404, msg)

type Handler<P> = (ctx: { req: Request; member: Member; params: P }) => Promise<unknown>

/**
 * Wrap a route handler: resolve the signed-in committee member (401/403 otherwise),
 * optionally require admin, and turn thrown HttpErrors into JSON responses.
 */
export function route<P = Record<string, never>>(handler: Handler<P>, opts: { admin?: boolean } = {}) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      const session = await getSession()
      if (session.status === 'signed_out') throw new HttpError(401, 'sign in required')
      if (session.status === 'no_access') throw forbidden('no committee access')
      if (opts.admin && session.member.role !== 'admin') throw forbidden('admins only')

      const params = (await ctx?.params) ?? ({} as P)
      const result = await handler({ req, member: session.member, params })
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true })
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status })
      }
      if (err instanceof z.ZodError) {
        return NextResponse.json({ error: 'invalid request', issues: err.issues }, { status: 400 })
      }
      console.error(err)
      return NextResponse.json({ error: 'internal error' }, { status: 500 })
    }
  }
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    throw badRequest('body must be JSON')
  }
  return schema.parse(raw)
}

/** Throw on a Supabase error; return data otherwise. */
export function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === '23505') throw new HttpError(409, 'already exists')
    throw new Error(res.error.message)
  }
  return res.data as T
}

export const MEMBER_SUMMARY = 'id, name, email, avatar_url'
