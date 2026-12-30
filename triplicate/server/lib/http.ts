import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { z } from 'zod'
import type { Account } from '../../shared/types.js'
import { config } from '../config.js'
import { hit } from '../models/rateLimits.js'
import { accountForSession, SESSION_DAYS } from '../services/auth.js'
import { AppError, invalid } from './errors.js'

const COOKIE = 'triplicate_session'

export function sessionToken(req: Request) {
  const pair = req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`))
  return pair?.slice(COOKIE.length + 1) || null
}

export const setSessionCookie = (res: Response, token: string) =>
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', maxAge: SESSION_DAYS * 86_400_000 })
export const clearSessionCookie = (res: Response) =>
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/' })

export async function currentAccount(req: Request) {
  const token = sessionToken(req)
  return token ? accountForSession(token) : null
}

export const requireAccount: RequestHandler = async (req, res, next) => {
  const account = await currentAccount(req)
  if (!account) throw new AppError(401, 'Log in to continue.', 'logged_out')
  res.locals.account = account
  next()
}
export const accountOf = (res: Response) => res.locals.account as Account

/** Cookies are SameSite=Lax; this also refuses writes that a browser says came from another site. */
export const sameOriginWrites: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin
  if (req.method !== 'GET' && req.method !== 'HEAD' && origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) {
    throw new AppError(403, 'This request came from another site.', 'cross_origin')
  }
  next()
}

export const rateLimit = (name: string, max: number, windowSeconds: number): RequestHandler => async (req, _res, next) => {
  if ((await hit(`${name}:${req.ip}`, windowSeconds)) > max) throw new AppError(429, 'Too many attempts. Wait a few minutes and try again.', 'rate_limited')
  next()
}

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {})
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) fields[issue.path.join('.')] ??= issue.message
  throw invalid(Object.values(fields)[0] ?? 'Check the form and try again.', fields)
}

export const param = (req: Request, name: string) => String(req.params[name] ?? '')

export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error)
  if (error instanceof AppError) {
    return void res.status(error.status).json({ error: { message: error.message, code: error.code, fields: error.fields } })
  }
  const status = (error as { status?: number }).status
  if (status && status >= 400 && status < 500) {
    return void res.status(status).json({ error: { message: status === 413 ? 'That is too much data for one request.' : 'The request could not be read.', code: 'bad_request' } })
  }
  console.error(error)
  res.status(500).json({ error: { message: 'Something went wrong on our side. Nothing was changed. Try again.', code: 'server_error' } })
}
