import { useCallback, useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'
import { AlertCircle, CheckCircle2, Loader2, Pencil, Plus, RefreshCw, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { adminApi } from '../../lib/adminApi'
import type { StageMasterResponse } from '../../types/admin'

export default function StageMasterPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const [stages, setStages] = useState<StageMasterResponse[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [editing, setEditing] = useState<StageMasterResponse | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [defaultDays, setDefaultDays] = useState(5)
  const [defaultMandatory, setDefaultMandatory] = useState(true)
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')

  const loadStages = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await adminApi.listStages(signal)
      setStages(data)
    } catch (err) {
      if (axios.isCancel(err)) return
      setError('Failed to load Stage Master catalog.')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadStages(controller.signal)
    return () => controller.abort()
  }, [loadStages])

  function openCreate() {
    setEditing(null)
    setCode('')
    setName('')
    setDefaultDays(5)
    setDefaultMandatory(true)
    setCategory('')
    setDescription('')
    setFormError(null)
    setShowCreate(true)
  }

  function openEdit(stage: StageMasterResponse) {
    setEditing(stage)
    setCode(stage.code)
    setName(stage.name)
    setDefaultDays(stage.default_standard_days)
    setDefaultMandatory(stage.default_is_mandatory)
    setCategory(stage.category || '')
    setDescription(stage.description || '')
    setFormError(null)
    setShowCreate(true)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!isAdmin || isSubmitting) return
    setIsSubmitting(true)
    setFormError(null)
    try {
      if (editing) {
        await adminApi.updateStage(editing.id, {
          name: name.trim(),
          default_standard_days: Number(defaultDays),
          default_is_mandatory: defaultMandatory,
          category: category.trim() || null,
          description: description.trim() || null,
        })
        setToast(`Updated stage ${editing.code}.`)
      } else {
        const created = await adminApi.createStage({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          default_standard_days: Number(defaultDays),
          default_is_mandatory: defaultMandatory,
          category: category.trim() || null,
          description: description.trim() || null,
        })
        setToast(`Created stage ${created.code}.`)
      }
      setShowCreate(false)
      await loadStages()
    } catch (err) {
      if (axios.isAxiosError(err) && typeof err.response?.data?.detail === 'string') {
        setFormError(err.response.data.detail)
      } else {
        setFormError('Failed to save stage.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleToggleActive(stage: StageMasterResponse) {
    if (!isAdmin) return
    const nextActive = stage.is_active === false
    try {
      await adminApi.updateStage(stage.id, { is_active: nextActive })
      setToast(`Stage ${stage.code} ${nextActive ? 'activated' : 'deactivated'}.`)
      await loadStages()
    } catch {
      setError(`Failed to update stage ${stage.code} status.`)
    }
  }

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Stage Master
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Global stage catalog defining default durations and mandatory flags.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => void loadStages()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt font-body text-label-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Stage</span>
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className="animate-alert-enter px-gutter-lg py-gutter-sm rounded-xs border border-brand-green/40 bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-between text-body-sm"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {toast}
          </span>
          <button type="button" onClick={() => setToast(null)} className="font-mono text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="p-gutter-md rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center gap-gutter-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="border border-light-outline-variant rounded-xs bg-light-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Code</th>
                <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Name</th>
                <th className="px-gutter-md py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Category</th>
                <th className="px-gutter-md py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant text-right">Std Days</th>
                <th className="px-gutter-md py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Requirement</th>
                <th className="px-gutter-md py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Status</th>
                {isAdmin && (
                  <th className="px-gutter-lg py-2.5 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={isAdmin ? 7 : 6} className="px-gutter-lg py-3">
                      <div className="h-4 w-48 rounded-xs skeleton-shimmer" />
                    </td>
                  </tr>
                ))
              ) : stages.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="px-gutter-xl py-10 text-center text-body-sm text-light-on-surface-variant">
                    No stages configured in Stage Master.
                  </td>
                </tr>
              ) : (
                stages.map((s) => (
                  <tr key={s.id} className="hover:bg-light-surface-container-low/40">
                    <td dir="ltr" className="px-gutter-lg py-2 font-mono text-mono-sm text-light-primary font-semibold whitespace-nowrap">{s.code}</td>
                    <td dir="auto" className="px-gutter-lg py-2 font-body text-body-sm text-light-on-surface">{s.name}</td>
                    <td className="px-gutter-md py-2 font-mono text-[11px] text-light-on-surface-variant">{s.category || '—'}</td>
                    <td className="px-gutter-md py-2 text-right font-mono text-mono-sm tabular-nums">{s.default_standard_days}d</td>
                    <td className="px-gutter-md py-2">
                      <span className={`px-2 py-0.5 rounded-xs font-mono text-[10px] ${s.default_is_mandatory ? 'bg-light-error-container/60 text-req-mandatory' : 'bg-light-surface-container-low border border-light-outline-variant text-req-optional'}`}>
                        {s.default_is_mandatory ? 'MANDATORY' : 'OPTIONAL'}
                      </span>
                    </td>
                    <td className="px-gutter-md py-2">
                      <span className={`px-2 py-0.5 rounded-xs font-mono text-[10px] ${s.is_active === false ? 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant' : 'bg-light-tertiary-container text-light-on-tertiary-container'}`}>
                        {s.is_active === false ? 'INACTIVE' : 'ACTIVE'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-gutter-lg py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(s)}
                          className="mr-2 px-2 py-1 rounded-xs border border-light-outline-variant font-mono text-[10px] text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          {s.is_active === false ? 'Activate' : 'Deactivate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showCreate && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-gutter-lg bg-deep-slate/40" role="dialog" aria-modal="true">
          <div className="animate-modal-enter w-full max-w-md border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                {editing ? `Edit Stage ${editing.code}` : 'Create Master Stage'}
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-light-on-surface-variant hover:bg-light-surface-container-low rounded-xs">
                <X className="w-4 h-4" />
              </button>
            </header>

            {formError && (
              <div role="alert" className="p-gutter-sm rounded-xs bg-light-error-container text-light-on-error-container text-body-sm">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
              {!editing && (
                <label className="flex flex-col gap-1">
                  <span className="text-label-sm text-light-on-surface">Stage Code</span>
                  <input required maxLength={16} value={code} onChange={(e) => setCode(e.target.value)} className="h-9 rounded-xs border border-light-outline-variant px-gutter-sm font-mono text-mono-sm" />
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface">Name</span>
                <input required maxLength={128} value={name} onChange={(e) => setName(e.target.value)} className="h-9 rounded-xs border border-light-outline-variant px-gutter-sm text-body-sm" />
              </label>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="text-label-sm text-light-on-surface">Default Std Days</span>
                  <input type="number" min={1} required value={defaultDays} onChange={(e) => setDefaultDays(Number(e.target.value))} className="h-9 rounded-xs border border-light-outline-variant px-gutter-sm font-mono text-mono-sm" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-label-sm text-light-on-surface">Category</span>
                  <input value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-xs border border-light-outline-variant px-gutter-sm text-body-sm" />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface">Description (optional)</span>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-xs border border-light-outline-variant p-gutter-sm text-body-sm" />
              </label>
              <label className="inline-flex items-center gap-2 text-body-sm text-light-on-surface pt-1">
                <input type="checkbox" checked={defaultMandatory} onChange={(e) => setDefaultMandatory(e.target.checked)} className="rounded-xs border-light-outline-variant text-light-primary" />
                <span>Mandatory by default</span>
              </label>
              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button type="button" onClick={() => setShowCreate(false)} className="h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-label-sm">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-light-primary text-light-on-primary text-label-sm disabled:opacity-60">
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
