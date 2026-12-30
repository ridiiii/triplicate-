import type { Account } from '../../shared/types.js'
import { hashPassword, newId, newToken, sha256, verifyPassword } from '../lib/crypto.js'
import { AppError, conflict } from '../lib/errors.js'
import * as accounts from '../models/accounts.js'

export const SESSION_DAYS = 30
const DEFAULT_TERMS =
  'The deposit is due when you sign. The balance is due within 15 days of delivery. Work outside this quote is priced separately before it starts.'

async function startSession(accountId: string) {
  const token = newToken()
  await accounts.insertSession(sha256(token), accountId, new Date(Date.now() + SESSION_DAYS * 86_400_000))
  return token
}

export async function signUp(input: { businessName: string; email: string; password: string }) {
  const account = await accounts.insertAccount({
    id: newId(),
    email: input.email.toLowerCase(),
    passwordHash: await hashPassword(input.password),
    businessName: input.businessName,
    terms: DEFAULT_TERMS,
  })
  if (!account) throw conflict('An account with this email already exists. Log in instead.', 'email_taken')
  return { account, token: await startSession(account.id) }
}

export async function logIn(input: { email: string; password: string }) {
  const found = await accounts.findCredentials(input.email.trim().toLowerCase())
  // Hash something either way, so response time does not reveal which emails exist.
  const ok = found ? await verifyPassword(input.password, found.passwordHash) : (await hashPassword(input.password), false)
  if (!found || !ok) throw new AppError(401, 'That email and password don’t match.', 'bad_credentials')
  return { account: (await accounts.findAccount(found.id)) as Account, token: await startSession(found.id) }
}

export const accountForSession = (token: string) => accounts.findSessionAccount(sha256(token))
export const logOut = (token: string) => accounts.deleteSession(sha256(token))
