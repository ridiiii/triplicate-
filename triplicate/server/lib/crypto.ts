import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 5 }, (err, key) => (err ? reject(err) : resolve(key))),
  )

export const newId = () => randomUUID()
export const newToken = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
export const sha256Base64Url = (value: string) => createHash('sha256').update(value).digest('base64url')

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64url')}.${(await derive(password, salt)).toString('base64url')}`
}

export async function verifyPassword(password: string, stored: string) {
  const [salt = '', hash = ''] = stored.split('.')
  const actual = await derive(password, Buffer.from(salt, 'base64url'))
  const expected = Buffer.from(hash, 'base64url')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
