import { useState } from 'react'
import { Link } from 'react-router'
import type { PublicQuote, QuoteItem } from '../../../shared/types.js'
import { QuoteSheet } from '../components/QuoteSheet.js'
import { Logo } from '../components/ui.js'
import { useAccount } from '../lib/queries.js'

const line = (id: string, name: string, description: string, quantity: number, unit: string, unitPrice: number, optional = false): QuoteItem => ({ id, name, description, quantity, unit, unitPrice, optional, selected: false, lineTotal: quantity * unitPrice })
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const EXAMPLE: Omit<PublicQuote, 'messages' | 'version' | 'totals'> = {
  number: 'Q-0042', title: 'Kitchen rewiring', clientName: 'Farah Sheikh', clientCompany: '', status: 'sent', currency: 'INR', validUntil: day(14), sentAt: null,
  intro: 'New circuits for the kitchen, tested and certified. Two days on site.', terms: '', discountPercent: 0, taxLabel: 'GST', taxPercent: 18, depositPercent: 40,
  items: [
    line('a', 'Rewire kitchen circuits', 'Cable, conduit and a new distribution board.', 1, '', 38000),
    line('b', 'Socket points', '', 8, 'point', 950),
    line('c', 'Under-cabinet lighting', 'Dimmable, three runs.', 1, '', 9500, true),
  ],
  business: { name: 'Bright Spark Electrical', contactLine: 'An example quote. Try the option' }, signature: null,
}

export function Landing() {
  const [quote, setQuote] = useState(EXAMPLE)
  const me = useAccount().data
  return (
    <div className="landing">
      <header className="landing-head">
        <Logo />
        <nav aria-label="Account">{me ? <Link className="button" to="/dashboard">Open your quotes</Link> : <><Link to="/login">Log in</Link><Link className="button" to="/signup">Create account</Link></>}</nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Tell Claude about the job. Get back a quote your client can sign.</h1>
            <p>Claude writes the scope and prices from your rate card. You check it here and send a link. Your client picks the options they want and signs on their phone.</p>
            <div className="row"><Link className="button big" to={me ? '/dashboard' : '/signup'}>{me ? 'Open your quotes' : 'Create account'}</Link></div>
            <p className="muted">Works with the Claude plan you already have.</p>
          </div>
          <div className="fan">
            <QuoteSheet quote={quote} onToggle={(item) => setQuote({ ...quote, items: quote.items.map((i) => (i.id === item.id ? { ...i, selected: !i.selected } : i)) })} />
          </div>
        </section>
        <section className="three" aria-label="How it works">
          <div className="copy copy-draft"><h2>White copy: yours</h2><p>Claude’s draft lands here. Fix a price, reword a line, add an option. Nobody else can see it.</p></div>
          <div className="copy copy-sent"><h2>Yellow copy: your client’s</h2><p>A live page with your prices. You see when it’s opened, and questions come straight back to you.</p></div>
          <div className="copy copy-signed"><h2>Pink copy: signed</h2><p>Name, time and the exact version they agreed to, locked so neither side can change it.</p></div>
        </section>
      </main>
    </div>
  )
}
