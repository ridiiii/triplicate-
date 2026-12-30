import { useEffect, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import type { Quote } from '../../../shared/types.js'
import { api, ApiError, messageOf } from '../lib/api.js'
import { describeEvent, formatDateTime, plural, timeAgo } from '../lib/format.js'
import { useAccount, useQuote, useRates } from '../lib/queries.js'
import { QuoteSheet } from '../components/QuoteSheet.js'
import { SheetEditor, toDraft, toPatch, type DraftQuote } from '../components/SheetEditor.js'
import { Confirm, CopyButton, Loading, Problem, StatusTab, useToast } from '../components/ui.js'

export function QuotePage() {
  const { id = '' } = useParams()
  const query = useQuote(id)
  if (query.isPending) return <Loading what="the quote" />
  if (!query.data) return <Problem message={messageOf(query.error)} retry={() => query.refetch()} />
  return <QuoteWorkspace key={id} quote={query.data} />
}

function QuoteWorkspace({ quote }: { quote: Quote }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const account = useAccount().data!
  const rates = useRates().data ?? []
  const [base, setBase] = useState(quote)
  const [draft, setDraft] = useState<DraftQuote>(() => toDraft(quote))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<'delete' | 'withdraw' | null>(null)

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(base))
  const locked = quote.status === 'signed'
  const movedOn = quote.version > base.version

  // Claude may change the quote while it is open here. Follow along, unless that would overwrite typing.
  useEffect(() => {
    if (movedOn && !dirty) { setBase(quote); setDraft(toDraft(quote)) }
  }, [quote, movedOn, dirty])

  const blocker = useBlocker(dirty && !busy)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const accept = (next: Quote) => {
    setBase(next)
    setDraft(toDraft(next))
    client.setQueryData(['quote', next.id], next)
    void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'quote' })
  }
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setErrors({})
    try {
      await work()
    } catch (error) {
      if (error instanceof ApiError) setErrors(error.fields)
      if (error instanceof ApiError && error.code === 'stale') void client.invalidateQueries({ queryKey: ['quote', quote.id] })
      toast(messageOf(error), 'error')
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    const saved = await api<Quote>('PATCH', `/quotes/${quote.id}`, { ...toPatch(draft), version: base.version })
    accept(saved)
    return saved
  }
  const act = (path: string) => api<Quote>('POST', `/quotes/${quote.id}/${path}`)
  const publish = () => attempt(async () => {
    if (dirty) await save()
    accept(await act('publish'))
    toast('Published. The client link is live.')
  })

  const shown = locked ? quote : base
  return (
    <div className="workspace">
      <header className="workspace-head">
        <Link to="/quotes" className="back">All quotes</Link>
        <div className="row">
          <StatusTab status={quote.status} />
          {quote.isSample && <span className="sample">Sample</span>}
          <span className="muted">{quote.createdBy === 'claude' ? 'Written by Claude' : 'Written by you'} {timeAgo(quote.createdAt)}</span>
          <span className="spacer" />
          {!locked && dirty && <button className="button quiet" disabled={busy} onClick={() => { setDraft(toDraft(base)); setErrors({}) }}>Discard changes</button>}
          {!locked && <button className={quote.status === 'draft' ? 'button quiet' : 'button'} disabled={!dirty || busy || movedOn} onClick={() => attempt(async () => { await save(); toast('Saved.') })}>{busy ? 'Working…' : 'Save changes'}</button>}
          {(quote.status === 'draft' || quote.status === 'declined') && <button className="button" disabled={busy || movedOn} onClick={publish}>{dirty ? 'Save and publish' : 'Publish'}</button>}
        </div>
      </header>

      {movedOn && dirty && (
        <div className="banner" role="alert">
          <p>This quote was changed somewhere else, probably by Claude, while you were typing.</p>
          <button className="button quiet" onClick={() => { setBase(quote); setDraft(toDraft(quote)) }}>Load the new version</button>
          <button className="button quiet" onClick={() => setBase({ ...quote })}>Keep mine</button>
        </div>
      )}

      <div className="workspace-body">
        <div className="stack">
          {locked
            ? <QuoteSheet quote={{ ...shown, business: { name: account.businessName, contactLine: account.contactLine } }} />
            : <SheetEditor quote={quote} draft={draft} onChange={setDraft} errors={errors} rates={rates} businessName={account.businessName} />}
        </div>

        <aside className="rail">
          <section>
            <h2>Client link</h2>
            {quote.clientLink ? (
              <>
                <p className="muted">{quote.viewCount === 0 ? 'Not opened yet.' : `Opened ${plural(quote.viewCount, 'time')}, last ${timeAgo(quote.lastViewedAt!)}.`}</p>
                <div className="link-box">{quote.clientLink}</div>
                <div className="row">
                  <CopyButton text={quote.clientLink} label="Copy link" className="button" />
                  <a className="button quiet" href={quote.clientLink} target="_blank" rel="noreferrer">Open as client</a>
                </div>
                {quote.clientEmail && !locked && (
                  <a className="link" href={`mailto:${encodeURIComponent(quote.clientEmail)}?subject=${encodeURIComponent(`${quote.number}: ${quote.title}`)}&body=${encodeURIComponent(`Hi ${quote.clientName},\n\nHere is your quote. You can choose options, ask questions and sign it on the page:\n${quote.clientLink}\n\n${account.businessName}`)}`}>Write an email to {quote.clientName}</a>
                )}
              </>
            ) : (
              <p className="muted">Only you can see this draft. Publish it to get a link your client can open and sign.</p>
            )}
            {quote.status === 'declined' && <p className="note">Declined{quote.declineReason ? `: “${quote.declineReason}”` : ' without a reason.'} You can edit it and publish again.</p>}
            {quote.status === 'expired' && <p className="note">The client can no longer sign. Set a later valid-until date to reopen it.</p>}
          </section>

          {(quote.messages.length > 0 || quote.status === 'sent') && <Messages quote={quote} onSent={accept} dirty={dirty} />}

          <section>
            <h2>History</h2>
            <ol className="history">
              {quote.events.map((e) => (
                <li key={e.id}>
                  <span className={`who ${e.actor}`}>{describeEvent(e)}</span>
                  <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>{timeAgo(e.createdAt)}</time>
                  {e.detail && <p>{e.detail}</p>}
                </li>
              ))}
            </ol>
          </section>

          <section className="rail-actions">
            <button className="link" disabled={busy || dirty} onClick={() => attempt(async () => { const copy = await act('duplicate'); await client.invalidateQueries(); navigate(`/quotes/${copy.id}`); toast(`Copied to ${copy.number}.`) })}>Duplicate</button>
            {!locked && quote.status !== 'draft' && <button className="link" disabled={busy} onClick={() => setAsk('withdraw')}>Take link offline</button>}
            {locked && <button className="link" onClick={() => window.print()}>Print or save as PDF</button>}
            {(!locked || quote.isSample) && <button className="link danger-text" disabled={busy} onClick={() => setAsk('delete')}>Delete quote</button>}
          </section>
        </aside>
      </div>

      <Confirm open={ask === 'delete'} danger title={`Delete ${quote.number}?`} body="The quote, its messages and its client link are removed for good." action="Delete quote" onClose={() => setAsk(null)}
        onConfirm={() => attempt(async () => { setDraft(toDraft(base)); await api('DELETE', `/quotes/${quote.id}`); client.removeQueries({ queryKey: ['quote', quote.id] }); void client.invalidateQueries({ queryKey: ['quotes'] }); navigate('/quotes'); toast(`Deleted ${quote.number}.`) })} />
      <Confirm open={ask === 'withdraw'} title="Take the link offline?" body="Your client will see that the quote isn’t available. Publishing again brings back the same link." action="Take offline" onClose={() => setAsk(null)}
        onConfirm={() => attempt(async () => { accept(await act('withdraw')); toast('The link is offline.') })} />
      <Confirm open={blocker.state === 'blocked'} danger title="Leave without saving?" body="Your changes to this quote will be lost." action="Leave without saving" onClose={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
    </div>
  )
}

function Messages({ quote, onSent, dirty }: { quote: Quote; onSent: (q: Quote) => void; dirty: boolean }) {
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const toast = useToast()
  const client = useQueryClient()
  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    setSending(true)
    try {
      const next = await api<Quote>('POST', `/quotes/${quote.id}/messages`, { body })
      setBody('')
      if (dirty) client.setQueryData(['quote', quote.id], next)
      else onSent(next)
      toast('Reply posted on the client’s page.')
    } catch (error) {
      toast(messageOf(error), 'error')
    } finally {
      setSending(false)
    }
  }
  return (
    <section>
      <h2>Questions</h2>
      {quote.messages.length === 0 && <p className="muted">Questions your client asks on the quote page show up here.</p>}
      <ul className="messages">{quote.messages.map((m) => <li key={m.id} className={m.author}><p>{m.body}</p><span>{m.author === 'client' ? quote.clientName : 'You'}, {timeAgo(m.createdAt)}</span></li>)}</ul>
      {quote.messages.length > 0 && (
        <form onSubmit={send} className="reply">
          <textarea aria-label="Reply to client" rows={2} placeholder="Write a reply" value={body} onChange={(e) => setBody(e.target.value)} />
          <button className="button quiet" disabled={sending || !body.trim()}>{sending ? 'Posting…' : 'Post reply'}</button>
        </form>
      )}
    </section>
  )
}
