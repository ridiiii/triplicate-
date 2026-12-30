/**
 * All quote arithmetic lives here and is shared by the server and the browser.
 * Inputs and outputs are in major units (rupees, dollars); the maths is done in integer minor units
 * so totals never drift.
 */
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AUD', 'CAD', 'AED'] as const
export type Currency = (typeof CURRENCIES)[number]

export interface PricedItem {
  quantity: number
  unitPrice: number
  optional: boolean
  selected: boolean
}

export interface PricingRules {
  discountPercent: number
  taxPercent: number
  depositPercent: number
}

export interface Totals {
  subtotal: number
  discount: number
  tax: number
  total: number
  deposit: number
}

export const toMinor = (major: number) => Math.round(Number((major * 100).toPrecision(15)))
export const toMajor = (minor: number) => minor / 100

const lineMinor = (item: Pick<PricedItem, 'quantity' | 'unitPrice'>) =>
  Math.round((toMinor(item.quantity) * toMinor(item.unitPrice)) / 100)

/** percent has at most two decimals, so percent * 100 is an integer number of basis points */
const percentOf = (minor: number, percent: number) => Math.round((minor * toMinor(percent)) / 10_000)

export const lineTotal = (item: Pick<PricedItem, 'quantity' | 'unitPrice'>) => toMajor(lineMinor(item))

export const isIncluded = (item: Pick<PricedItem, 'optional' | 'selected'>) => !item.optional || item.selected

export function computeTotals(items: PricedItem[], rules: PricingRules): Totals {
  const subtotal = items.filter(isIncluded).reduce((sum, item) => sum + lineMinor(item), 0)
  const discount = percentOf(subtotal, rules.discountPercent)
  const tax = percentOf(subtotal - discount, rules.taxPercent)
  const total = subtotal - discount + tax
  return {
    subtotal: toMajor(subtotal),
    discount: toMajor(discount),
    tax: toMajor(tax),
    total: toMajor(total),
    deposit: toMajor(percentOf(total, rules.depositPercent)),
  }
}

export function formatMoney(amount: number, currency: string, opts: { compact?: boolean } = {}) {
  const locale = currency === 'INR' ? 'en-IN' : currency === 'EUR' ? 'en-IE' : currency === 'GBP' ? 'en-GB' : 'en-US'
  const whole = Number.isInteger(amount)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...(opts.compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }),
  }).format(amount)
}
