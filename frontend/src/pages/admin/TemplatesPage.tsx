import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { AlertCircle, CheckCircle2, Loader2, Plus, RefreshCw, Save, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { adminApi } from '../../lib/adminApi'
import type { SchemeTypeResponse, StageMasterResponse, TemplateStageItemInput } from '../../types/admin'

export default function TemplatesPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const [schemeTypes, setSchemeTypes] = useState<SchemeTypeResponse[]>([])
  const [stagesCatalog, setStagesCatalog] = useState<StageMasterResponse[]>([])
  const [selectedTypeId, setSelectedTypeId] = useState('')
  const [draftRows, setDraftRows] = useState<TemplateStageItemInput[]>([])

  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setError(null)
    try {
      const [types, stages] = await Promise.all([
        adminApi.listSchemeTypes(signal),
        adminApi.listStages(signal),
      ])
      setSchemeTypes(types)
      setStagesCatalog(stages)
      if (types.length > 0 && !selectedTypeId) {
        const first = types[0]
        setSelectedTypeId(first.id)
        setDraftRows(
          first.template_stages.map((ts) => ({
            stage_code: ts.stage_code,
            sequence_order: ts.sequence_order,
            parallel_group: ts.parallel_group,
            standard_days: ts.standard_days,
            is_mandatory: ts.is_mandatory,
          })),
        )
      }
    } catch (err) {
      if (axios.isCancel(err)) return
      setError('Failed to load scheme type templates.')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [selectedTypeId])

  useEffect(() => {
    const controller = new AbortController()
    void loadData(controller.signal)
    return () => controller.abort()
  }, [loadData])

  function handleSelectType(typeId: string) {
    setSelectedTypeId(typeId)
    setToast(null)
    setError(null)
    const found = schemeTypes.find((t) => t.id === typeId)
    setDraftRows(
      found
        ? found.template_stages.map((ts) => ({
            stage_code: ts.stage_code,
            sequence_order: ts.sequence_order,
            parallel_group: ts.parallel_group,
            standard_days: ts.standard_days,
            is_mandatory: ts.is_mandatory,
          }))
        : [],
    )
  }

  function addRow() {
    const nextOrder = draftRows.reduce((m, r) => Math.max(m, r.sequence_order), 0) + 1
    setDraftRows((prev) => [
      ...prev,
      {
        stage_code: stagesCatalog[0]?.code ?? '',
        sequence_order: nextOrder,
        parallel_group: null,
        standard_days: null,
        is_mandatory: true,
      },
    ])
  }

  function updateRow(idx: number, patch: Partial<TemplateStageItemInput>) {
    setDraftRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }

  function removeRow(idx: number) {
    setDraftRows((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleSave() {
    if (!isAdmin || !selectedTypeId || isSaving) return
    setIsSaving(true)
    setError(null)
    setToast(null)
    try {
      const updated = await adminApi.replaceTemplateStages(selectedTypeId, draftRows)
      setSchemeTypes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
      setToast(`Saved template for Scheme Type ${updated.code}.`)
    } catch (err) {
      if (axios.isAxiosError(err) && typeof err.response?.data?.detail === 'string') {
        setError(err.response.data.detail)
      } else {
        setError('Failed to save template stages.')
      }
    } finally {
      setIsSaving(false)
    }
  }

  const selectedType = schemeTypes.find((t) => t.id === selectedTypeId) ?? null

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Templates
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Configure ordered and parallel stage sequences per scheme type (PUT replaces the full template).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </header>

      {toast && (
        <div role="status" className="animate-alert-enter px-gutter-lg py-gutter-sm rounded-xs border border-brand-green/40 bg-light-tertiary-container text-light-on-tertiary-container flex items-center gap-1.5 text-body-sm">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-gutter-md rounded-xs bg-light-error-container text-light-on-error-container text-body-sm flex items-center gap-gutter-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <label className="flex flex-col gap-1 min-w-[260px]">
            <span className="font-body text-label-sm text-light-on-surface">Scheme Type</span>
            <select
              value={selectedTypeId}
              onChange={(e) => handleSelectType(e.target.value)}
              className="h-9 rounded-xs border border-light-outline-variant bg-light-surface px-gutter-sm font-body text-body-sm"
            >
              {schemeTypes.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code} — {st.name} ({st.template_stages.length} stages)
                </option>
              ))}
            </select>
          </label>

          {isAdmin && selectedType && (
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 h-9 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-body text-label-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stage Row</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 h-9 px-gutter-md rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt font-body text-label-sm disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Template</span>
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto border border-light-outline-variant rounded-xs">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Seq Order</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Stage Code</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Parallel Group</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Std Days</th>
                <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant">Mandatory</th>
                {isAdmin && (
                  <th className="px-gutter-md py-2 font-mono text-[11px] uppercase tracking-wider text-light-on-surface-variant text-right">Remove</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {isLoading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="p-gutter-lg">
                    <div className="h-24 rounded-xs skeleton-shimmer" />
                  </td>
                </tr>
              ) : draftRows.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="p-gutter-xl text-center text-body-sm text-light-on-surface-variant">
                    No template stages configured for this scheme type.
                  </td>
                </tr>
              ) : (
                draftRows.map((row, idx) => (
                  <tr key={`${idx}-${row.stage_code}`} className="hover:bg-light-surface-container-low/40">
                    <td className="px-gutter-md py-2">
                      <input
                        type="number"
                        min={1}
                        disabled={!isAdmin}
                        value={row.sequence_order}
                        onChange={(e) => updateRow(idx, { sequence_order: Number(e.target.value) })}
                        className="w-20 h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm disabled:bg-light-surface-container-low"
                      />
                    </td>
                    <td className="px-gutter-md py-2">
                      <select
                        disabled={!isAdmin}
                        value={row.stage_code}
                        onChange={(e) => updateRow(idx, { stage_code: e.target.value })}
                        className="h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm disabled:bg-light-surface-container-low"
                      >
                        {stagesCatalog.map((s) => (
                          <option key={s.id} value={s.code}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-gutter-md py-2">
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={row.parallel_group ?? ''}
                        placeholder="Sequential"
                        onChange={(e) => updateRow(idx, { parallel_group: e.target.value.trim() || null })}
                        className="w-32 h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm disabled:bg-light-surface-container-low"
                      />
                    </td>
                    <td className="px-gutter-md py-2">
                      <input
                        type="number"
                        min={1}
                        disabled={!isAdmin}
                        value={row.standard_days ?? ''}
                        placeholder="Default"
                        onChange={(e) => updateRow(idx, { standard_days: e.target.value ? Number(e.target.value) : null })}
                        className="w-24 h-8 rounded-xs border border-light-outline-variant px-2 font-mono text-mono-sm disabled:bg-light-surface-container-low"
                      />
                    </td>
                    <td className="px-gutter-md py-2">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={row.is_mandatory ?? true}
                        onChange={(e) => updateRow(idx, { is_mandatory: e.target.checked })}
                        className="rounded-xs border-light-outline-variant text-light-primary"
                      />
                    </td>
                    {isAdmin && (
                      <td className="px-gutter-md py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          aria-label="Remove stage row"
                          className="p-1.5 rounded-xs text-light-error hover:bg-light-error-container/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  )
}
