import { useState } from 'react'
import { CURRENCIES } from '../../../shared/money.js'
import { api, ApiError, messageOf } from '../lib/api.js'
import { useAccount, useAction } from '../lib/queries.js'
import { Field, useToast } from '../components/ui.js'

export function Settings() {
  const account = useAccount().data!
  const toast = useToast()
  const [form, setForm] = useState({ ...account, taxPercent: String(account.taxPercent), depositPercent: String(account.depositPercent), validDays: String(account.validDays) })
  const save = useAction(() => api('PUT', '/business', { ...form, taxPercent: Number(form.taxPercent), depositPercent: Number(form.depositPercent), validDays: Number(form.validDays) }))
  const errors = save.error instanceof ApiError ? save.error.fields : {}
  const bind = (key: 'businessName' | 'contactLine' | 'taxLabel' | 'taxPercent' | 'depositPercent' | 'validDays') => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) })
  return (
    <div className="narrow">
      <header className="page-head"><div><h1>Settings</h1><p className="lede">New quotes start from these. Quotes you already have don’t change, except for your business name and contact line.</p></div></header>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined, { onSuccess: () => toast('Settings saved.'), onError: (error) => toast(messageOf(error), 'error') }) }}>
        <Field label="Business name" error={errors.businessName}>{(p) => <input {...p} {...bind('businessName')} />}</Field>
        <Field label="Contact line" hint="Shown under your name on every quote: phone, email or address" error={errors.contactLine}>{(p) => <input {...p} {...bind('contactLine')} />}</Field>
        <div className="grid three">
          <Field label="Currency">{(p) => <select {...p} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as typeof form.currency })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>}</Field>
          <Field label="Tax name" error={errors.taxLabel}>{(p) => <input {...p} {...bind('taxLabel')} />}</Field>
          <Field label="Tax rate (%)" error={errors.taxPercent}>{(p) => <input {...p} {...bind('taxPercent')} type="number" min="0" max="100" step="any" />}</Field>
          <Field label="Due on signing (%)" error={errors.depositPercent}>{(p) => <input {...p} {...bind('depositPercent')} type="number" min="0" max="100" step="any" />}</Field>
          <Field label="Quotes stay open for (days)" error={errors.validDays}>{(p) => <input {...p} {...bind('validDays')} type="number" min="1" max="365" />}</Field>
        </div>
        <Field label="Usual terms" error={errors.terms}>{(p) => <textarea {...p} rows={5} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} />}</Field>
        <button className="button" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save settings'}</button>
      </form>
    </div>
  )
}
