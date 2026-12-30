import '@fontsource-variable/besley/wght.css'
import '@fontsource-variable/libre-franklin/wght.css'
import '@fontsource/la-belle-aurore/latin-400.css'
import './styles/app.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Link, RouterProvider } from 'react-router'
import { Shell } from './components/Shell.js'
import { ToastProvider } from './components/ui.js'
import { ApiError } from './lib/api.js'
import { ClientQuote } from './pages/ClientQuote.js'
import { Connect } from './pages/Connect.js'
import { Dashboard } from './pages/Dashboard.js'
import { Approve, Entry } from './pages/Entry.js'
import { Landing } from './pages/Landing.js'
import { QuotePage } from './pages/QuotePage.js'
import { Quotes } from './pages/Quotes.js'
import { RateCard } from './pages/RateCard.js'
import { Settings } from './pages/Settings.js'

const client: QueryClient = new QueryClient({
  defaultOptions: { queries: { retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) } },
})
// A session that ended elsewhere sends the person back to the login page instead of showing errors.
client.getQueryCache().subscribe((event) => {
  const error = event.type === 'updated' && event.query.state.error
  if (error instanceof ApiError && error.code === 'logged_out' && client.getQueryData(['me'])) client.setQueryData(['me'], null)
})

const NotFound = () => <main className="entry"><h1>There’s no page here</h1><Link className="button" to="/">Go to the start</Link></main>

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/login', element: <Entry key="login" mode="login" /> },
  { path: '/signup', element: <Entry key="signup" mode="signup" /> },
  { path: '/approve', element: <Approve /> },
  { path: '/q/:token', element: <ClientQuote /> },
  {
    element: <Shell />,
    children: [
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/quotes', element: <Quotes /> },
      { path: '/quotes/:id', element: <QuotePage /> },
      { path: '/rates', element: <RateCard /> },
      { path: '/connect', element: <Connect /> },
      { path: '/settings', element: <Settings /> },
    ],
  },
  { path: '*', element: <NotFound /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
