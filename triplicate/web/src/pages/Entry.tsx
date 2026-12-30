import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { Account } from '../../../shared/types.js'
import { api, ApiError, messageOf } from '../lib/api.js'
import { useAccount } from '../lib/queries.js'
import { Field, Loading, Logo, Problem } from '../components/ui.js'

/** Only paths inside this app, so a crafted link cannot send people elsewhere after login. */
const safeNext = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : '/dashboard')

export function Entry({ mode }: { mode: 'login' | 'signup' }) {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const navigate = useNavigate()
  const client = useQueryClient()
  const me = useAccount()
  const [form, setForm] = useState({ businessName: '', email: '', password: '' })
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const errors = error instanceof ApiError ? error.fields : {}
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }) })
  if (me.data) return <Navigate to={next} replace />
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      client.setQueryData(['me'], await api<Account>('POST', `/${mode}`, form))
      navigate(next, { replace: true })
    } catch (problem) {
      setError(problem)
      setBusy(false)
    }
  }
  const other = mode === 'login' ? 'signup' : 'login'
  return (
    <main className="entry">
      <Link to="/"><Logo /></Link>
      <form className="sheet copy-draft" onSubmit={submit}>
        <h1>{mode === 'login' ? 'Log in' : 'Create your account'}</h1>
        {mode === 'signup' && <Field label="Business name" hint="Clients see this on your quotes" error={errors.businessName}>{(p) => <input {...p} {...bind('businessName')} autoComplete="organization" autoFocus />}</Field>}
        <Field label="Email" hint={mode === 'signup' ? 'Also shown on your quotes. You can change that in Settings' : undefined} error={errors.email}>{(p) => <input {...p} {...bind('email')} type="email" autoComplete="email" autoFocus={mode === 'login'} />}</Field>
        <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters' : undefined} error={errors.password}>{(p) => <input {...p} {...bind('password')} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}</Field>
        {error !== null && Object.keys(errors).length === 0 && <p className="note error" role="alert">{messageOf(error)}</p>}
        <button className="button" disabled={busy}>{busy ? 'One moment…' : mode === 'login' ? 'Log in' : 'Create account'}</button>
        <p className="muted">{mode === 'login' ? 'New here?' : 'Already have an account?'} <Link to={`/${other}?${params}`}>{mode === 'login' ? 'Create an account' : 'Log in'}</Link></p>
      </form>
    </main>
  )
}

/** Where Claude sends people to allow the connection. */
export function Approve() {
  const { search } = useLocation()
  const me = useAccount()
  const request = useQuery({ queryKey: ['approve', search], queryFn: () => api<{ clientName: string; returnsTo: string; isLocal: boolean }>('GET', `/oauth/request${search}`), retry: false })
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  if (me.isPending || request.isPending) return <Loading what="the request" />
  if (me.isError) return <Problem message={messageOf(me.error)} retry={() => me.refetch()} />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(`/approve${search}`)}`} replace />
  if (!request.data) return <main className="entry"><Logo /><div className="sheet copy-draft"><h1>This request can’t be used</h1><p>{messageOf(request.error)}</p></div></main>
  const decide = async (allow: boolean) => {
    setBusy(true)
    try {
      const { redirectTo } = await api<{ redirectTo: string }>('POST', '/oauth/decision', { ...Object.fromEntries(new URLSearchParams(search)), allow })
      window.location.assign(redirectTo)
    } catch (problem) {
      setError(problem)
      setBusy(false)
    }
  }
  return (
    <main className="entry">
      <Logo />
      <div className="sheet copy-draft">
        <h1>Let {request.data.clientName} work with your quotes?</h1>
        <p>It will be able to:</p>
        <ul className="plain">
          <li>read and write quotes and your rate card</li>
          <li>publish client links and post replies when you ask</li>
          <li>see your pipeline totals</li>
        </ul>
        <p>Signed quotes stay locked. You can disconnect at any time under Connect Claude.</p>
        <p className="note">Signed in as {me.data.email} for {me.data.businessName}. You’ll return to <strong>{request.data.returnsTo}</strong>.{request.data.isLocal && ' That is an app on this computer. Continue only if you started this yourself.'}</p>
        {error !== null && <p className="note error" role="alert">{messageOf(error)}</p>}
        <div className="row"><button className="button" disabled={busy} onClick={() => decide(true)}>{busy ? 'One moment…' : 'Allow'}</button><button className="button quiet" disabled={busy} onClick={() => decide(false)}>Don’t allow</button></div>
      </div>
    </main>
  )
}
