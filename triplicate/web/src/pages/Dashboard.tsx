import { Link, useNavigate } from 'react-router'
import type { Dashboard as DashboardData, Quote } from '../../../shared/types.js'
import { api, messageOf } from '../lib/api.js'
import { describeEvent, formatDate, formatMoney, plural, timeAgo } from '../lib/format.js'
import { useAction, useConnections, useDashboard } from '../lib/queries.js'
import { Loading, Problem, useToast } from '../components/ui.js'

const REASON = {
  question: 'Client asked a question', expiring: 'Expires soon, not signed yet', check: 'Claude wrote this. Check it before you publish', expired: 'Expired without an answer',
}

export function NewQuoteButton({ className = 'button' }: { className?: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const create = useAction(() => api<Quote>('POST', '/quotes', { title: 'Untitled quote', items: [] }))
  return <button className={className} disabled={create.isPending} onClick={() => create.mutate(undefined, { onSuccess: (q) => navigate(`/quotes/${q.id}`), onError: (e) => toast(messageOf(e), 'error') })}>New quote</button>
}

export function Dashboard() {
  const query = useDashboard()
  if (query.isPending) return <Loading what="your overview" />
  if (!query.data) return <Problem message={messageOf(query.error)} retry={() => query.refetch()} />
  const { pipeline, needsYou, activity } = query.data
  const empty = (['draft', 'sent', 'signed', 'expired', 'declined'] as const).every((s) => pipeline[s].count === 0) && pipeline.otherCurrencies.length === 0
  return (
    <>
      <header className="page-head"><h1>Overview</h1><NewQuoteButton /></header>
      {empty ? <Start /> : (
        <>
          <Copies pipeline={pipeline} />
          {pipeline.sampleCount > 0 && <SampleNote count={pipeline.sampleCount} />}
          {pipeline.otherCurrencies.map((o) => <p key={o.currency} className="note">Also in {o.currency}: {formatMoney(o.waiting, o.currency)} with clients, {formatMoney(o.signed, o.currency)} signed.</p>)}
          <div className="overview">
            <section>
              <h2>Needs you</h2>
              {needsYou.length === 0 ? <p className="muted">Nothing is waiting on you.</p> : (
                <ul className="todo">
                  {needsYou.map(({ quote, reason }) => (
                    <li key={quote.id}>
                      <Link to={`/quotes/${quote.id}`} className={`todo-link copy-${quote.status}`}>
                        <span><strong>{quote.title}</strong><span className="muted">{quote.clientCompany || quote.clientName || 'No client yet'}</span></span>
                        <span className="todo-reason">{REASON[reason]}{reason === 'expiring' && ` (${formatDate(quote.validUntil)})`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <h2>Latest activity</h2>
              <ul className="activity">
                {activity.map((e) => (
                  <li key={e.id}><Link to={`/quotes/${e.quoteId}`}><span className="serial small">{e.quoteNumber}</span><span>{describeEvent(e)}<span className="muted"> for {e.clientLabel}</span></span><time className="muted">{timeAgo(e.createdAt)}</time></Link></li>
                ))}
              </ul>
            </section>
            <Signed pipeline={pipeline} />
          </div>
        </>
      )}
    </>
  )
}

/** The three copies of a quote book: yours, the client's, the signed one. */
function Copies({ pipeline }: { pipeline: DashboardData['pipeline'] }) {
  const copies = [
    { status: 'draft', label: 'Drafts', note: 'only you can see' },
    { status: 'sent', label: 'With clients', note: 'waiting for a signature' },
    { status: 'signed', label: 'Signed', note: 'agreed and locked' },
  ] as const
  return (
    <div className="copies">
      {copies.map(({ status, label, note }) => (
        <Link key={status} to={`/quotes?status=${status}`} className={`copy copy-${status}`}>
          <span className="copy-label">{label}</span>
          <span className="copy-value">{formatMoney(pipeline[status].value, pipeline.currency)}</span>
          <span className="copy-note">{plural(pipeline[status].count, 'quote')} {note}</span>
        </Link>
      ))}
    </div>
  )
}

function Signed({ pipeline }: { pipeline: DashboardData['pipeline'] }) {
  const max = Math.max(...pipeline.signedByMonth.map((m) => m.value), 1)
  const name = (month: string) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))
  return (
    <section>
      <h2>Signed by month</h2>
      <ol className="bars">
        {pipeline.signedByMonth.map((m) => (
          <li key={m.month}>
            <span className="bar-month">{name(m.month)}</span>
            <span className="bar-track"><span className="bar" style={{ width: `${(m.value / max) * 100}%` }} /></span>
            <span className="bar-value">{m.value ? formatMoney(m.value, pipeline.currency, { compact: true }) : 'None'}</span>
          </li>
        ))}
      </ol>
      <dl className="facts">
        <div><dt>Win rate</dt><dd>{pipeline.winRatePercent === null ? 'No answers yet' : `${pipeline.winRatePercent}% of closed quotes`}</dd></div>
        <div><dt>Typical time to sign</dt><dd>{pipeline.medianDaysToSign === null ? 'No signatures yet' : pipeline.medianDaysToSign < 1 ? 'Same day' : plural(pipeline.medianDaysToSign, 'day')}</dd></div>
      </dl>
    </section>
  )
}

function SampleNote({ count }: { count: number }) {
  const toast = useToast()
  const remove = useAction(() => api('DELETE', '/samples'))
  return (
    <p className="sample-note">
      These numbers include {plural(count, 'sample quote')}.{' '}
      <button className="link" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => toast('Samples removed.'), onError: (e) => toast(messageOf(e), 'error') })}>Remove samples</button>
    </p>
  )
}

function Start() {
  const toast = useToast()
  const connected = (useConnections().data?.length ?? 0) > 0
  const load = useAction(() => api('POST', '/samples'))
  return (
    <section className="start">
      <h2>{connected ? 'Claude is connected. Ask for your first quote' : 'Connect Claude to write your first quote'}</h2>
      <p>{connected ? 'Describe a job in Claude, for example: “Quote Meridian Dental for a five-page website at 12,000 a page, with copywriting as an option.” It appears here within seconds.' : 'Add Triplicate to Claude once. After that, describe a job in a chat and the quote appears here, ready to edit.'}</p>
      <div className="row">
        {!connected && <Link className="button" to="/connect">Connect Claude</Link>}
        <button className="button quiet" disabled={load.isPending} onClick={() => load.mutate(undefined, { onError: (e) => toast(messageOf(e), 'error') })}>Load sample quotes</button>
      </div>
    </section>
  )
}
