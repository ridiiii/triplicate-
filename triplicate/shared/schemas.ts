import { z } from 'zod'
import { CURRENCIES } from './money.js'

/** One set of rules for the web app, the REST API and the MCP tools. */

const money = z.number().min(0).max(100_000_000)
const percent = z.number().min(0).max(100)
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-31')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
  }, 'That date does not exist')
const emailOrEmpty = z.union([z.literal(''), z.email('Enter a valid email address')])

export const itemInput = z.object({
  name: z.string().trim().min(1, 'Name this line').max(200).describe('Short name of the work or product, as the client should read it'),
  description: z.string().trim().max(2000).default('').describe('One or two plain sentences on what is included'),
  quantity: z.number().min(0.01).max(100_000).default(1).describe('How many units, up to two decimals'),
  unit: z.string().trim().max(30).default('').describe('Unit label such as hour, page, sq ft. Leave empty for a fixed price'),
  unitPrice: money.describe('Price of ONE unit in the quote currency, before tax. 1500 means 1,500 rupees or dollars, not paise or cents'),
  optional: z.boolean().default(false).describe('True if the client may choose whether to include this line when signing'),
  selected: z.boolean().default(false).describe('Only for optional lines: whether it starts ticked. Leave false unless the user asked'),
})
export type ItemInput = z.infer<typeof itemInput>

export const quoteFields = z.object({
  title: z.string().trim().min(1, 'Give the quote a title').max(200).describe('What the job is, e.g. "Website redesign for Meridian Dental"'),
  clientName: z.string().trim().max(120).describe('Person who will read and sign the quote'),
  clientCompany: z.string().trim().max(120).describe("Client's company, if any"),
  clientEmail: emailOrEmpty.describe("Client's email address, or empty if unknown. Never guess it"),
  currency: z.enum(CURRENCIES),
  intro: z.string().trim().max(5000).describe('Opening note to the client: what they asked for and how this quote answers it. Plain text, short paragraphs'),
  terms: z.string().trim().max(5000).describe('Payment and scope terms in plain text'),
  validUntil: isoDate.describe('Last day the client can sign, YYYY-MM-DD'),
  discountPercent: percent.describe('Discount on the subtotal, in percent'),
  taxLabel: z.string().trim().max(30).describe('Tax name shown to the client, such as GST or VAT'),
  taxPercent: percent.describe('Tax rate in percent, applied after discount'),
  depositPercent: percent.describe('Share of the total due on signing, in percent'),
  items: z.array(itemInput).max(50).describe('The priced lines, in the order the client should read them'),
})

export const createQuoteInput = quoteFields.partial().required({ title: true, items: true })
export type CreateQuoteInput = z.infer<typeof createQuoteInput>

export const updateQuoteInput = quoteFields.partial()
export type UpdateQuoteInput = z.infer<typeof updateQuoteInput>

export const QUOTE_STATUSES = ['draft', 'sent', 'expired', 'signed', 'declined'] as const
export type QuoteStatus = (typeof QUOTE_STATUSES)[number]

export const listQuotesInput = z.object({
  status: z.enum(QUOTE_STATUSES).optional().describe('draft = not shared yet, sent = live link waiting for the client, expired = sent but past its valid-until date'),
  search: z.string().trim().max(100).optional().describe('Matches quote number, title, client name or company'),
})
export type ListQuotesInput = z.infer<typeof listQuotesInput>

export const rateInput = z.object({
  name: z.string().trim().min(1, 'Name this service').max(200),
  description: z.string().trim().max(2000).default(''),
  unit: z.string().trim().max(30).default('').describe('Unit label such as hour, page, sq ft. Empty for a fixed price'),
  unitPrice: money.describe('Usual price for one unit, before tax, in the business currency'),
})
export type RateInput = z.infer<typeof rateInput>

export const businessInput = z.object({
  businessName: z.string().trim().min(1, 'Enter your business name').max(120),
  contactLine: z.string().trim().max(300),
  currency: z.enum(CURRENCIES),
  taxLabel: z.string().trim().max(30),
  taxPercent: percent,
  depositPercent: percent,
  validDays: z.number().int().min(1).max(365),
  terms: z.string().trim().max(5000),
})
export type BusinessInput = z.infer<typeof businessInput>

export const signupInput = z.object({
  businessName: z.string().trim().min(1, 'Enter your business name').max(120),
  email: z.email('Enter a valid email address').max(200),
  password: z.string().min(8, 'Use at least 8 characters').max(200),
})
export const loginInput = z.object({ email: z.string().max(200), password: z.string().max(200) })

export const messageInput = z.object({ body: z.string().trim().min(1, 'Write a message first').max(2000) })
export const signInput = z.object({
  name: z.string().trim().min(2, 'Type your full name to sign').max(120),
  agree: z.literal(true, 'Tick the box to accept the quote'),
  selectedItemIds: z.array(z.string()).max(50),
  version: z.number().int(),
})
export const declineInput = z.object({ reason: z.string().trim().max(1000).default('') })
