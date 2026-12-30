/** An error whose message is safe and useful to show to the person (or to Claude). */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = 'error',
    readonly fields?: Record<string, string>,
  ) {
    super(message)
  }
}

export const notFound = (what: string) => new AppError(404, `${what} was not found.`, 'not_found')
export const conflict = (message: string, code = 'conflict') => new AppError(409, message, code)
export const invalid = (message: string, fields?: Record<string, string>) => new AppError(400, message, 'invalid', fields)
