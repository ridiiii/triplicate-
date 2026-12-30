import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { computeTotals } from '../../../shared/money.js'
import type { PublicQuote } from '../../../shared/types.js'
import { api, ApiError, messageOf } from '../lib/api.js'
import { formatDate, formatMoney, timeAgo } from '../lib/format.js'
import { QuoteSheet } from '../components/QuoteSheet.js'
import { Loading, Problem, useToast } from '../components/ui.js'

export function ClientQuote() {
  const { token = '' } = useParams()
  const key = ['public', token]
  const client = useQueryClient()
  const toast = useToast()
  const query = useQuery({ queryKey: key, queryFn: () => api<PublicQuote>('GET', `/public/quotes/${token}`), refetchInterval: 15_000, retry: 1 })
  const [choices, setChoices] = useState<Record<string, boolean>>({})
  const [name, setName] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [question, setQuestion] = useState('')
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState('')
  const [problem, setProblem] = useState('')
  const signBox = useRef<HTMLElement>(null)

  const viewed = useRef(false)
  const loaded = Boolean(query.data)
  useEffect(() => {
    if (!loaded || viewed.current) return
    viewed.current = true
    api('POST', `/public/quotes/${token}/view`).catch(() => {}) // a missed view count should never bother the client
  }, [loaded, token])
  const title = query.data && `${query.data.title}, ${query.data.business.name}`
  useEffect(() => { if (title) document.title = title }, [title])

  if (query.isPending) return <Loading what="your quote" />
  if (!query.data) return <main className="client-page"><Problem message={messageOf(query.error)} retry={() => query.refetch()} /></main>

  const open = query.data.status === 'sent'
  const quote = open ? { ...query.data, items: query.data.items.map((i) => ({ ...i, selected: choices[i.id] ?? i.selected })) } : query.data
  const total = formatMoney(computeTotals(quote.items, quote).total, quote.currency)

  const send = async (path: string, body: unknown, done?: string) => {
    setBusy(true)
    setProblem('')
    try {
      client.setQueryData(key, await api<PublicQuote>('POST', `/public/quotes/${token}/${path}`, body))
      if (done) toast(done)
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setAgree(false); await query.refetch() }
      setProblem(messageOf(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  const sign = async (e: React.FormEvent) => {
    e.preventDefault()
    const ok = await send('sign', { name, agree, version: quote.version, selectedItemIds: quote.items.filter((i) => i.optional && i.selected).map((i) => i.id) })
    if (ok) requestAnimationFrame(() => document.querySelector('.signed')?.scrollIntoView({ block: 'center' }))
  }

  return (
    <main className="client-page">
      {quote.status === 'signed' && <p className="client-note" role="status">Signed. {quote.business.name} can see your signature. <button className="link" onClick={() => window.print()}>Print or save as PDF</button></p>}
      {quote.status === 'expired' && <p className="client-note">This quote expired on {formatDate(quote.validUntil)}. Ask below for an updated one.</p>}
      {quote.status === 'declined' && <p className="client-note">You declined this quote. If you change your mind, send a message below.</p>}
      <QuoteSheet quote={quote} onToggle={open ? (item) => setChoices({ ...choices, [item.id]: !item.selected }) : undefined}>
        {open && (
          <section className="sign" ref={signBox} aria-labelledby="sign-title">
            <h2 id="sign-title">Accept and sign</h2>
            <form onSubmit={sign}>
              <label htmlFor="signer">Type your full name</label>
              <input id="signer" className="sign-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} maxLength={120} />
              <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />I accept this quote for {total} and its terms, and I’m signing electronically.</label>
              {problem && <p className="note error" role="alert">{problem}</p>}
              <div className="row"><button className="button big" disabled={busy}>{busy ? 'One moment…' : `Sign for ${total}`}</button><button type="button" className="link" onClick={() => setDeclining(!declining)}>Decline instead</button></div>
            </form>
            {declining && (
              <form className="decline" onSubmit={(e) => { e.preventDefault(); void send('decline', { reason }) }}>
                <label htmlFor="reason">Why not? This helps {quote.business.name}, and it’s optional.</label>
                <textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="button quiet" disabled={busy}>Decline quote</button>
              </form>
            )}
          </section>
        )}
      </QuoteSheet>

      <section className="client-questions" aria-labelledby="questions-title">
        <h2 id="questions-title">Questions</h2>
        <ul className="messages">{quote.messages.map((m) => <li key={m.id} className={m.author === 'client' ? 'owner' : 'client'}><p>{m.body}</p><span>{m.author === 'client' ? 'You' : quote.business.name}, {timeAgo(m.createdAt)}</span></li>)}</ul>
        <form className="reply" onSubmit={async (e) => { e.preventDefault(); if (await send('messages', { body: question }, 'Question sent.')) setQuestion('') }}>
          <textarea aria-label={`Ask ${quote.business.name} a question`} rows={2} placeholder={`Ask ${quote.business.name} a question`} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button className="button quiet" disabled={busy || !question.trim()}>Send question</button>
        </form>
        {!open && problem && <p className="note error" role="alert">{problem}</p>}
      </section>
      {open && <div className="client-bar"><p><span>Total</span><strong>{total}</strong></p><button className="button" onClick={() => { signBox.current?.scrollIntoView({ block: 'center' }); document.getElementById('signer')?.focus({ preventScroll: true }) }}>Review and sign</button></div>}
    </main>
  )
}
