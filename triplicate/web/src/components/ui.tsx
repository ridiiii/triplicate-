import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { QuoteStatus } from '../../../shared/schemas.js'

export const STATUS_LABEL: Record<QuoteStatus, string> = { draft: 'Draft', sent: 'With client', signed: 'Signed', declined: 'Declined', expired: 'Expired' }
export const StatusTab = ({ status }: { status: QuoteStatus }) => <span className={`status copy-${status}`}>{STATUS_LABEL[status]}</span>

export function Logo() {
  return (
    <span className="logo">
      <img src="/icon.svg" alt="" width="26" height="26" />
      Triplicate
    </span>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId()
  const note = error ?? hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': note ? `${id}-note` : undefined, 'aria-invalid': error ? true : undefined })}
      {note && <p id={`${id}-note`} className={error ? 'note error' : 'note'}>{note}</p>}
    </div>
  )
}

export const Loading = ({ what }: { what: string }) => <p className="loading" role="status">Loading {what}…</p>

export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="problem" role="alert">
      <p>{message}</p>
      {retry && <button className="button quiet" onClick={retry}>Try again</button>}
    </div>
  )
}

/* Toasts */
const ToastContext = createContext<(message: string, kind?: 'ok' | 'error') => void>(() => {})
export const useToast = () => useContext(ToastContext)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error'; key: number } | null>(null)
  const show = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => setToast({ message, kind, key: Date.now() }), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])
  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toast && <p key={toast.key} className={`toast ${toast.kind}`}>{toast.message}</p>}
      </div>
    </ToastContext>
  )
}

export function CopyButton({ text, label, done = 'Copied', className = 'button quiet' }: { text: string; label: string; done?: string; className?: string }) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      className={className}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => toast('Your browser blocked copying. Select the text and copy it yourself.', 'error'))}
    >
      {copied ? done : label}
    </button>
  )
}

export function Confirm({ open, title, body, action, danger, onConfirm, onClose }: { open: boolean; title: string; body: string; action: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal()
    if (!open) ref.current?.close()
  }, [open])
  return (
    <dialog ref={ref} className="confirm" onClose={onClose}>
      <h2>{title}</h2>
      <p>{body}</p>
      <div className="row end">
        <button className="button quiet" onClick={onClose}>Cancel</button>
        <button className={danger ? 'button danger' : 'button'} onClick={() => { onClose(); onConfirm() }}>{action}</button>
      </div>
    </dialog>
  )
}
