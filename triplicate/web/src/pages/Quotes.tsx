import { useDeferredValue } from 'react'
import { Link, useSearchParams } from 'react-router'
import { QUOTE_STATUSES } from '../../../shared/schemas.js'
import { messageOf } from '../lib/api.js'
import { formatDate, formatMoney, timeAgo } from '../lib/format.js'
import { useQuotes } from '../lib/queries.js'
import { Loading, Problem, STATUS_LABEL, StatusTab } from '../components/ui.js'
import { NewQuoteButton } from './Dashboard.js'

export function Quotes() {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const search = params.get('search') ?? ''
  const query = useQuotes(status, useDeferredValue(search))
  const set = (key: string, value: string) => setParams((p) => { value ? p.set(key, value) : p.delete(key); return p }, { replace: true })
  return (
    <>
      <header className="page-head"><h1>Quotes</h1><NewQuoteButton /></header>
      <div className="filters">
        <input type="search" aria-label="Search quotes" placeholder="Search by client, title or number" value={search} onChange={(e) => set('search', e.target.value)} />
        <div className="tabs" role="group" aria-label="Filter by status">
          <button aria-pressed={!status} onClick={() => set('status', '')}>All</button>
          {QUOTE_STATUSES.map((s) => <button key={s} aria-pressed={status === s} onClick={() => set('status', s)}>{STATUS_LABEL[s]}</button>)}
        </div>
      </div>
      {query.isPending ? <Loading what="quotes" /> : !query.data ? <Problem message={messageOf(query.error)} retry={() => query.refetch()} /> : query.data.length === 0 ? (
        <div className="empty">
          <p>{search || status ? 'No quotes match these filters.' : 'No quotes yet. Ask Claude for one, or start one yourself.'}</p>
          {(search || status) && <button className="button quiet" onClick={() => setParams({}, { replace: true })}>Clear filters</button>}
        </div>
      ) : (
        <table className="ledger">
          <thead><tr><th>Number</th><th>Quote</th><th>Status</th><th>Client activity</th><th>Valid until</th><th className="num">Total</th></tr></thead>
          <tbody>
            {query.data.map((q) => (
              <tr key={q.id} className={`copy-${q.status}`}>
                <td className="serial small">{q.number}</td>
                <td className="ledger-main"><Link to={`/quotes/${q.id}`}>{q.title}</Link><span className="muted">{q.clientCompany || q.clientName || 'No client yet'}{q.isSample && <span className="sample">Sample</span>}</span></td>
                <td><StatusTab status={q.status} /></td>
                <td className="muted">{q.unansweredMessage && q.status !== 'draft' ? <strong className="attention">Question waiting</strong> : q.viewCount > 0 ? `Opened ${timeAgo(q.lastViewedAt!)}` : q.status === 'draft' ? 'Not shared' : 'Not opened yet'}</td>
                <td className="muted">{formatDate(q.validUntil)}</td>
                <td className="num">{formatMoney(q.total, q.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
