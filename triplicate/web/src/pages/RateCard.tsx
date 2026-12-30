import { useState } from 'react'
import type { Rate } from '../../../shared/types.js'
import { api, ApiError, messageOf } from '../lib/api.js'
import { formatMoney } from '../lib/format.js'
import { useAccount, useAction, useRates } from '../lib/queries.js'
import { Confirm, Field, Loading, Problem, useToast } from '../components/ui.js'

export function RateCard() {
  const query = useRates()
  const currency = useAccount().data!.currency
  const toast = useToast()
  const [editing, setEditing] = useState<Rate | 'new' | null>(null)
  const [removing, setRemoving] = useState<Rate | null>(null)
  const remove = useAction((id: string) => api('DELETE', `/rates/${id}`))
  return (
    <>
      <header className="page-head"><div><h1>Rate card</h1><p className="lede">Claude reads these prices before it writes a quote, so it charges what you charge.</p></div>{editing !== 'new' && <button className="button" onClick={() => setEditing('new')}>Add service</button>}</header>
      {editing === 'new' && <RateForm onDone={() => setEditing(null)} />}
      {query.isPending ? <Loading what="your rate card" /> : !query.data ? <Problem message={messageOf(query.error)} retry={() => query.refetch()} /> : query.data.length === 0 && editing !== 'new' ? (
        <div className="empty"><p>No services yet. Add what you sell most, or tell Claude “save my usual prices” and list them.</p></div>
      ) : (
        <ul className="rates">
          {query.data.map((rate) => editing !== null && editing !== 'new' && editing.id === rate.id ? <li key={rate.id}><RateForm rate={rate} onDone={() => setEditing(null)} /></li> : (
            <li key={rate.id} className="rate">
              <div><strong>{rate.name}</strong>{rate.description && <p className="muted">{rate.description}</p>}</div>
              <p className="rate-price">{formatMoney(rate.unitPrice, currency)}<span className="muted">{rate.unit ? ` per ${rate.unit}` : ' fixed'}</span></p>
              <div className="row"><button className="link" onClick={() => setEditing(rate)} aria-label={`Edit ${rate.name}`}>Edit</button><button className="link danger-text" onClick={() => setRemoving(rate)} aria-label={`Remove ${rate.name}`}>Remove</button></div>
            </li>
          ))}
        </ul>
      )}
      <Confirm open={removing !== null} danger title={`Remove ${removing?.name ?? 'service'}?`} body="Existing quotes keep their prices. Claude won’t see this service any more." action="Remove service" onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id, { onSuccess: () => toast('Removed.'), onError: (e) => toast(messageOf(e), 'error') })} />
    </>
  )
}

function RateForm({ rate, onDone }: { rate?: Rate; onDone: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: rate?.name ?? '', description: rate?.description ?? '', unit: rate?.unit ?? '', unitPrice: rate ? String(rate.unitPrice) : '' })
  const save = useAction((body: unknown) => (rate ? api('PUT', `/rates/${rate.id}`, body) : api('POST', '/rates', body)))
  const errors = save.error instanceof ApiError ? save.error.fields : {}
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) })
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...form, unitPrice: form.unitPrice === '' ? undefined : Number(form.unitPrice) }, { onSuccess: () => { toast('Saved.'); onDone() } }) }}>
      <div className="grid rate-grid">
        <Field label="Service" error={errors.name}>{(p) => <input {...p} {...bind('name')} autoFocus placeholder="Page design" />}</Field>
        <Field label="Price" error={errors.unitPrice && 'Enter a price of 0 or more'}>{(p) => <input {...p} {...bind('unitPrice')} type="number" min="0" step="any" />}</Field>
        <Field label="Per" hint="Leave empty for a fixed price">{(p) => <input {...p} {...bind('unit')} placeholder="page, hour" />}</Field>
      </div>
      <Field label="What’s included">{(p) => <input {...p} {...bind('description')} />}</Field>
      {save.isError && Object.keys(errors).length === 0 && <p className="note error" role="alert">{messageOf(save.error)}</p>}
      <div className="row"><button className="button" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save service'}</button><button type="button" className="button quiet" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
