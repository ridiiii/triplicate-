import { useMemo } from 'react'
import { computeTotals, CURRENCIES, lineTotal } from '../../../shared/money.js'
import type { UpdateQuoteInput } from '../../../shared/schemas.js'
import type { Quote, Rate } from '../../../shared/types.js'
import { formatMoney } from '../lib/format.js'
import { Field } from './ui.js'

/** Numbers stay as typed text while editing, so "1." and "" are possible on the way to a value. */
export interface DraftLine { key: string; name: string; description: string; quantity: string; unit: string; unitPrice: string; optional: boolean; selected: boolean }
export interface DraftQuote {
  title: string; clientName: string; clientCompany: string; clientEmail: string; currency: string; intro: string; terms: string
  validUntil: string; discountPercent: string; taxLabel: string; taxPercent: string; depositPercent: string; items: DraftLine[]
}

let counter = 0
export const newLine = (from?: Partial<Rate>): DraftLine => ({
  key: `new-${++counter}`, name: from?.name ?? '', description: from?.description ?? '', quantity: '1', unit: from?.unit ?? '',
  unitPrice: from?.unitPrice?.toString() ?? '', optional: false, selected: false,
})

export const toDraft = (q: Quote): DraftQuote => ({
  title: q.title, clientName: q.clientName, clientCompany: q.clientCompany, clientEmail: q.clientEmail, currency: q.currency, intro: q.intro, terms: q.terms,
  validUntil: q.validUntil, discountPercent: String(q.discountPercent), taxLabel: q.taxLabel, taxPercent: String(q.taxPercent), depositPercent: String(q.depositPercent),
  items: q.items.map((i) => ({ key: i.id, name: i.name, description: i.description, quantity: String(i.quantity), unit: i.unit, unitPrice: String(i.unitPrice), optional: i.optional, selected: i.selected })),
})

const num = (text: string) => (text.trim() === '' || !Number.isFinite(Number(text)) ? 0 : Number(text))
export const toPatch = (d: DraftQuote) =>
  ({
    ...d,
    discountPercent: num(d.discountPercent), taxPercent: num(d.taxPercent), depositPercent: num(d.depositPercent),
    items: d.items.map(({ key: _key, ...i }) => ({ ...i, quantity: num(i.quantity), unitPrice: num(i.unitPrice) })),
  }) as UpdateQuoteInput

interface Props { quote: Quote; draft: DraftQuote; onChange: (draft: DraftQuote) => void; errors: Record<string, string>; rates: Rate[]; businessName: string }

export function SheetEditor({ quote, draft, onChange, errors, rates, businessName }: Props) {
  const set = <K extends keyof DraftQuote>(key: K, value: DraftQuote[K]) => onChange({ ...draft, [key]: value })
  const setLine = (index: number, change: Partial<DraftLine>) => set('items', draft.items.map((line, i) => (i === index ? { ...line, ...change } : line)))
  const move = (index: number, by: number) => {
    const items = [...draft.items]
    const [line] = items.splice(index, 1)
    items.splice(index + by, 0, line!)
    set('items', items)
  }
  const patch = useMemo(() => toPatch(draft), [draft])
  const totals = computeTotals(patch.items!, { discountPercent: patch.discountPercent!, taxPercent: patch.taxPercent!, depositPercent: patch.depositPercent! })
  const money = (amount: number) => formatMoney(amount, draft.currency)
  const text = (key: 'title' | 'clientName' | 'clientCompany' | 'clientEmail' | 'taxLabel') => ({ value: draft[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value) })
  const percent = (key: 'discountPercent' | 'taxPercent' | 'depositPercent', label: string) => (
    <span className="percent">
      <input aria-label={label} aria-invalid={errors[key] ? true : undefined} inputMode="decimal" type="number" min="0" max="100" step="any" value={draft[key]} onChange={(e) => set(key, e.target.value)} />%
    </span>
  )

  return (
    <article className={`sheet editing copy-${quote.status}`}>
      <header className="sheet-head">
        <p className="sheet-business">{businessName}</p>
        <p className="serial">{quote.number}</p>
      </header>

      <Field label="Quote title" error={errors.title}>{(p) => <input {...p} className="title-input" {...text('title')} />}</Field>
      <div className="grid three">
        <Field label="Client name" error={errors.clientName}>{(p) => <input {...p} {...text('clientName')} autoComplete="off" />}</Field>
        <Field label="Company" error={errors.clientCompany}>{(p) => <input {...p} {...text('clientCompany')} autoComplete="off" />}</Field>
        <Field label="Client email" error={errors.clientEmail}>{(p) => <input {...p} type="email" {...text('clientEmail')} autoComplete="off" />}</Field>
        <Field label="Valid until" error={errors.validUntil}>{(p) => <input {...p} type="date" value={draft.validUntil} onChange={(e) => set('validUntil', e.target.value)} />}</Field>
        <Field label="Currency">{(p) => <select {...p} value={draft.currency} onChange={(e) => set('currency', e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>}</Field>
      </div>
      <Field label="Opening note" error={errors.intro}>{(p) => <textarea {...p} rows={4} value={draft.intro} onChange={(e) => set('intro', e.target.value)} />}</Field>

      <section aria-label="Price lines">
        <h2 className="sheet-section">Price lines</h2>
        {errors.items && <p className="note error" role="alert">{errors.items}</p>}
        <ol className="edit-lines">
          {draft.items.map((line, i) => {
            const label = line.name || `line ${i + 1}`
            const error = Object.entries(errors).find(([key]) => key.startsWith(`items.${i}.`))
            return (
              <li key={line.key} className="edit-line">
                <div className="edit-line-main">
                  <input className="line-name-input" aria-label={`Name of line ${i + 1}`} placeholder="What you’ll do" value={line.name} aria-invalid={errors[`items.${i}.name`] ? true : undefined} onChange={(e) => setLine(i, { name: e.target.value })} />
                  <textarea aria-label={`Description of ${label}`} placeholder="What’s included" rows={2} value={line.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                </div>
                <div className="edit-line-numbers">
                  <label>Qty<input type="number" min="0.01" step="any" inputMode="decimal" value={line.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} /></label>
                  <label>Unit<input value={line.unit} placeholder="fixed" onChange={(e) => setLine(i, { unit: e.target.value })} /></label>
                  <label>Price each<input type="number" min="0" step="any" inputMode="decimal" value={line.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} /></label>
                  <output className="line-price" aria-label={`Total for ${label}`}>{money(lineTotal({ quantity: num(line.quantity), unitPrice: num(line.unitPrice) }))}</output>
                </div>
                <div className="edit-line-tools">
                  <label className="check"><input type="checkbox" checked={line.optional} onChange={(e) => setLine(i, { optional: e.target.checked, selected: false })} />Client can choose this</label>
                  {line.optional && <label className="check"><input type="checkbox" checked={line.selected} onChange={(e) => setLine(i, { selected: e.target.checked })} />Starts ticked</label>}
                  <span className="spacer" />
                  <button type="button" className="link" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} up`}>Up</button>
                  <button type="button" className="link" disabled={i === draft.items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} down`}>Down</button>
                  <button type="button" className="link danger-text" onClick={() => set('items', draft.items.filter((_, n) => n !== i))} aria-label={`Remove ${label}`}>Remove</button>
                </div>
                {error && <p className="note error" role="alert">{error[1]}</p>}
              </li>
            )
          })}
        </ol>
        <div className="row">
          <button type="button" className="button quiet" onClick={() => set('items', [...draft.items, newLine()])}>Add line</button>
          {rates.length > 0 && (
            <select aria-label="Add a line from the rate card" value="" onChange={(e) => { const rate = rates.find((r) => r.id === e.target.value); if (rate) set('items', [...draft.items, newLine(rate)]) }}>
              <option value="">Add from rate card</option>
              {rates.map((r) => <option key={r.id} value={r.id}>{r.name} ({money(r.unitPrice)}{r.unit && ` per ${r.unit}`})</option>)}
            </select>
          )}
        </div>
      </section>

      <dl className="totals">
        <div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
        <div><dt>Discount {percent('discountPercent', 'Discount percent')}</dt><dd>{totals.discount > 0 ? '−' : ''}{money(totals.discount)}</dd></div>
        <div><dt><input className="tax-label" aria-label="Tax name" placeholder="Tax" {...text('taxLabel')} /> {percent('taxPercent', 'Tax percent')}</dt><dd>{money(totals.tax)}</dd></div>
        <div className="grand"><dt>Total</dt><dd>{money(totals.total)}</dd></div>
        <div><dt>Due on signing {percent('depositPercent', 'Deposit percent')}</dt><dd>{money(totals.deposit)}</dd></div>
      </dl>
      <Field label="Terms" error={errors.terms}>{(p) => <textarea {...p} rows={4} value={draft.terms} onChange={(e) => set('terms', e.target.value)} />}</Field>
    </article>
  )
}
