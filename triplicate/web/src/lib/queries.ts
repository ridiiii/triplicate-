import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Account, Connection, Dashboard, Quote, QuoteSummary, Rate } from '../../../shared/types.js'
import { api } from './api.js'

/** Claude writes to the same database from another window, so open pages look for changes every few seconds. */
const LIVE = 4000

export const useAccount = () => useQuery({ queryKey: ['me'], queryFn: () => api<Account | null>('GET', '/me'), staleTime: 60_000 })
export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('GET', '/dashboard'), refetchInterval: LIVE })
export const useQuotes = (status: string, search: string) =>
  useQuery({
    queryKey: ['quotes', status, search],
    queryFn: () => {
      const params = new URLSearchParams()
      if (status) params.set('status', status)
      if (search) params.set('search', search)
      return api<QuoteSummary[]>('GET', `/quotes?${params}`)
    },
    refetchInterval: LIVE,
    placeholderData: (previous) => previous,
  })
export const useQuote = (id: string) => useQuery({ queryKey: ['quote', id], queryFn: () => api<Quote>('GET', `/quotes/${id}`), refetchInterval: LIVE })
export const useRates = () => useQuery({ queryKey: ['rates'], queryFn: () => api<Rate[]>('GET', '/rates'), refetchInterval: LIVE })
export const useConnections = () => useQuery({ queryKey: ['connections'], queryFn: () => api<Connection[]>('GET', '/connections'), refetchInterval: LIVE })

/** A write followed by a refresh of everything on screen. */
export function useAction<A, R>(work: (args: A) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: work, onSuccess: () => client.invalidateQueries() })
}
