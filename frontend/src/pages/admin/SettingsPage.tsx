import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Save } from 'lucide-react'
import { adminApi } from '../../lib/adminApi'
import type { SystemSettingResponse } from '../../types/admin'

export default function SettingsPage() {
  const [settings, setSettings] = useState<SystemSettingResponse[]>([])
  const [draftJson, setDraftJson] = useState<Record<string, string>>({})
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const loadSettings = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await adminApi.listSettings(signal)
      setSettings(data)
      const map: Record<string, string> = {}
      for (const s of data) {
        map[s.key] = JSON.stringify(s.value, null, 2)
      }
      setDraftJson(map)
    } catch (err) {
      if (axios.isCancel(err)) return
      setError('Failed to load system settings.')
    } finally {
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadSettings(controller.signal)
    return () => controller.abort()
  }, [loadSettings])

  async function handleSave(setting: SystemSettingResponse) {
    const raw = draftJson[setting.key] ?? '{}'
    const reason = (reasons[setting.key] ?? '').trim()
    if (!reason) {
      setError(`Reason is required to override "${setting.key}".`)
      return
    }
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>
    } catch {
      setError(`Invalid JSON value for "${setting.key}".`)
      return
    }

    setSavingKey(setting.key)
    setError(null)
    setToast(null)
    try {
      const updated = await adminApi.overrideSetting(setting.key, {
        value: parsed,
        description: setting.description,
        reason,
      })
      setSettings((prev) => prev.map((s) => (s.key === updated.key ? updated : s)))
      setDraftJson((prev) => ({ ...prev, [updated.key]: JSON.stringify(updated.value, null, 2) }))
      setReasons((prev) => ({ ...prev, [updated.key]: '' }))
      setToast(`Saved setting "${updated.key}".`)
    } catch (err) {
      if (axios.isAxiosError(err) && typeof err.response?.data?.detail === 'string') {
        setError(err.response.data.detail)
      } else {
        setError(`Failed to update setting "${setting.key}".`)
      }
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div className="animate-reveal flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-lg text-light-on-surface">
            Settings
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Audited global system settings (mandatory reason recorded in audit log).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSettings()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs border border-light-outline-variant bg-light-surface text-label-sm"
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

      {isLoading ? (
        <div className="h-48 rounded-xs skeleton-shimmer" />
      ) : settings.length === 0 ? (
        <div className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-xl text-center text-body-sm text-light-on-surface-variant">
          No system settings found.
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {settings.map((s) => (
            <section key={s.id} className="border border-light-outline-variant rounded-xs bg-light-surface p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h3 className="font-mono text-mono-md text-light-primary font-semibold">{s.key}</h3>
                  {s.description && (
                    <p className="text-body-sm text-light-on-surface-variant">{s.description}</p>
                  )}
                </div>
                <span dir="ltr" className="font-mono text-[11px] text-light-on-surface-variant">
                  Updated: {s.updated_at_riyadh || s.updated_at}
                </span>
              </div>

              <textarea
                rows={4}
                value={draftJson[s.key] ?? ''}
                onChange={(e) => setDraftJson((prev) => ({ ...prev, [s.key]: e.target.value }))}
                className="w-full rounded-xs border border-light-outline-variant bg-light-surface-container-low/40 p-gutter-sm font-mono text-mono-sm"
              />

              <div className="flex flex-wrap items-center gap-gutter-sm">
                <input
                  type="text"
                  value={reasons[s.key] ?? ''}
                  onChange={(e) => setReasons((prev) => ({ ...prev, [s.key]: e.target.value }))}
                  placeholder="Mandatory audit reason for override"
                  className="flex-1 min-w-[220px] h-8 rounded-xs border border-light-outline-variant px-2.5 text-body-sm"
                />
                <button
                  type="button"
                  disabled={savingKey === s.key}
                  onClick={() => void handleSave(s)}
                  className="inline-flex items-center gap-1.5 h-8 px-gutter-md rounded-xs bg-brand-blue text-light-on-primary hover:bg-brand-cobalt text-label-sm disabled:opacity-60"
                >
                  {savingKey === s.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
