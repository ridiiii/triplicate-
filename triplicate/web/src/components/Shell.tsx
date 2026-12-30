import { useQueryClient } from '@tanstack/react-query'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api, messageOf } from '../lib/api.js'
import { useAccount } from '../lib/queries.js'
import { Loading, Logo, Problem } from './ui.js'

export function Shell() {
  const me = useAccount()
  const location = useLocation()
  const navigate = useNavigate()
  const client = useQueryClient()
  if (me.isPending) return <Loading what="your workspace" />
  if (me.isError) return <Problem message={messageOf(me.error)} retry={() => me.refetch()} />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />

  const logOut = async () => {
    await api('POST', '/logout').catch(() => {})
    client.clear()
    navigate('/')
  }
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <nav className="nav" aria-label="Main">
        <NavLink to="/dashboard" className="nav-logo"><Logo /></NavLink>
        <div className="nav-links">
          <NavLink to="/dashboard">Overview</NavLink>
          <NavLink to="/quotes">Quotes</NavLink>
          <NavLink to="/rates">Rate card</NavLink>
          <NavLink to="/connect">Connect Claude</NavLink>
          <NavLink to="/settings">Settings</NavLink>
        </div>
        <div className="nav-foot">
          <p>{me.data.businessName}</p>
          <button className="link" onClick={logOut}>Log out</button>
        </div>
      </nav>
      <main id="main" className="main"><Outlet /></main>
    </div>
  )
}
