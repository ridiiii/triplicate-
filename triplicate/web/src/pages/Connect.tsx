import { api, messageOf } from '../lib/api.js'
import { timeAgo } from '../lib/format.js'
import { useAction, useConnections } from '../lib/queries.js'
import { CopyButton, Problem, useToast } from '../components/ui.js'

const PROMPTS = [
  'Save my usual prices in Triplicate: page design 12,000 per page, logo design 25,000 fixed, copywriting 3,500 per page.',
  'Quote Leena Varghese at Meridian Dental for a five-page website with online booking. Offer copywriting and a yearly care plan as options.',
  'Which quotes are waiting on clients, and has anyone asked a question?',
  'Give Q-0001 a 10% discount and publish it.',
]

export function Connect() {
  const url = `${window.location.origin}/mcp`
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const connections = useConnections()
  const toast = useToast()
  const remove = useAction((id: string) => api('DELETE', `/connections/${id}`))
  return (
    <div className="narrow">
      <header className="page-head"><div><h1>Connect Claude</h1><p className="lede">Claude writes the quotes using your own Claude plan. Triplicate keeps them, and has no AI of its own.</p></div></header>
      <section>
        <h2>Your connector address</h2>
        <div className="address"><code>{url}</code><CopyButton text={url} label="Copy address" className="button" /></div>
        {local && <p className="note">This address only works on this computer, so claude.ai can’t reach it. Claude Code can.</p>}
      </section>
      <section>
        <h2>In Claude on the web or desktop</h2>
        <ol className="steps">
          <li>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">your connectors in Claude</a>.</li>
          <li>Choose Add, then Add custom connector.</li>
          <li>Paste the address above and choose Continue. Leave the sign-in settings as they are, then choose Add.</li>
          <li>Choose Connect. Triplicate opens here and asks you to allow it.</li>
        </ol>
      </section>
      <section>
        <h2>In Claude Code</h2>
        <div className="address"><code>claude mcp add --transport http triplicate {url}</code><CopyButton text={`claude mcp add --transport http triplicate ${url}`} label="Copy command" /></div>
        <p className="note">Then type /mcp in Claude Code, pick triplicate and sign in.</p>
      </section>
      <section>
        <h2>Things to ask</h2>
        <ul className="prompts">{PROMPTS.map((p) => <li key={p}><p>{p}</p><CopyButton text={p} label="Copy" className="link" /></li>)}</ul>
      </section>
      <section>
        <h2>Connected apps</h2>
        {connections.isError ? <Problem message={messageOf(connections.error)} retry={() => connections.refetch()} /> : !connections.data?.length ? <p className="muted">Nothing is connected yet.</p> : (
          <ul className="rates">{connections.data.map((c) => (
            <li key={c.id} className="rate">
              <div><strong>{c.clientName}</strong><p className="muted">Connected {timeAgo(c.createdAt)}. {c.lastUsedAt ? `Last used ${timeAgo(c.lastUsedAt)}.` : 'Not used yet.'}</p></div>
              <button className="link danger-text" disabled={remove.isPending} onClick={() => remove.mutate(c.id, { onSuccess: () => toast(`${c.clientName} is disconnected.`), onError: (e) => toast(messageOf(e), 'error') })}>Disconnect</button>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  )
}
