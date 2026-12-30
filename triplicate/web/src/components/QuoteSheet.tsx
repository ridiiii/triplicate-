import type { ReactNode } from 'react'
import { computeTotals, isIncluded, lineTotal } from '../../../shared/money.js'
import type { PublicQuote, QuoteItem } from '../../../shared/types.js'
import { formatDate, formatDateTime, formatMoney } from '../lib/format.js'

type SheetQuote = Omit<PublicQuote, 'messages' | 'version' | 'totals'>

/** The finished document, as the client reads it. `onToggle` makes optional lines tickable. */
export function QuoteSheet({ quote, onToggle, children }: { quote: SheetQuote; onToggle?: (item: QuoteItem) => void; children?: ReactNode }) {
  const totals = computeTotals(quote.items, quote)
  const money = (amount: number) => formatMoney(amount, quote.currency)
  return (
    <article className={`sheet copy-${quote.status}`}>
      <header className="sheet-head">
        <div>
          <p className="sheet-business">{quote.business.name}</p>
          <p className="sheet-contact">{quote.business.contactLine}</p>
        </div>
        <p className="serial">{quote.number}</p>
      </header>
      <dl className="sheet-facts">
        <div><dt>For</dt><dd>{quote.clientName || 'Client name'}{quote.clientCompany && <><br />{quote.clientCompany}</>}</dd></div>
        <div><dt>Date</dt><dd>{formatDate(quote.sentAt ?? new Date().toISOString())}</dd></div>
        <div><dt>Valid until</dt><dd>{formatDate(quote.validUntil)}</dd></div>
      </dl>
      <h1 className="sheet-title">{quote.title}</h1>
      {quote.intro && <p className="prose">{quote.intro}</p>}
      <ul className="lines">
        {quote.items.map((item) => {
          const on = isIncluded(item)
          const body = (
            <>
              <span className="line-main">
                <span className="line-name">{item.name}{item.optional && <em className="optional">Optional</em>}</span>
                {item.description && <span className="line-text">{item.description}</span>}
                {(item.quantity !== 1 || item.unit) && <span className="line-text">{item.quantity} {item.unit && `${item.unit}${item.quantity === 1 ? '' : 's'}`} at {money(item.unitPrice)} each</span>}
              </span>
              <span className="line-price">{money(lineTotal(item))}</span>
            </>
          )
          return (
            <li key={item.id} className={on ? 'line' : 'line off'}>
              {item.optional && onToggle ? (
                <label className="line-row"><input type="checkbox" checked={item.selected} onChange={() => onToggle(item)} />{body}</label>
              ) : (
                <div className="line-row">{item.optional && <span className="tick" aria-label={on ? 'Included' : 'Not included'}>{on ? '✓' : ''}</span>}{body}</div>
              )}
            </li>
          )
        })}
      </ul>
      <dl className="totals" aria-live={onToggle ? 'polite' : undefined}>
        <div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div><dt>Discount {quote.discountPercent}%</dt><dd>−{money(totals.discount)}</dd></div>}
        {quote.taxPercent > 0 && <div><dt>{quote.taxLabel || 'Tax'} {quote.taxPercent}%</dt><dd>{money(totals.tax)}</dd></div>}
        <div className="grand"><dt>Total</dt><dd>{money(totals.total)}</dd></div>
        {quote.depositPercent > 0 && <div><dt>Due on signing ({quote.depositPercent}%)</dt><dd>{money(totals.deposit)}</dd></div>}
      </dl>
      {quote.terms && <section className="terms"><h2>Terms</h2><p className="prose">{quote.terms}</p></section>}
      {quote.signature && (
        <section className="signed">
          <p className="signature">{quote.signature.name}</p>
          <p>Signed by {quote.signature.name} on {formatDateTime(quote.signature.signedAt)}</p>
          <p className="fingerprint">Document fingerprint {quote.signature.documentHash}</p>
        </section>
      )}
      {children}
    </article>
  )
}
