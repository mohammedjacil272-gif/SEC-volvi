import { History, ListOrdered } from 'lucide-react'

export type SchemeDetailTab = 'timeline' | 'history'

interface SchemeDetailTabsProps {
  activeTab: SchemeDetailTab
  onChange: (tab: SchemeDetailTab) => void
  stageCount: number
  historyCount: number
}

export function SchemeDetailTabs({
  activeTab,
  onChange,
  stageCount,
  historyCount,
}: SchemeDetailTabsProps) {
  return (
    <div className="border-b border-light-outline-variant flex items-center gap-gutter-xl">
      <nav aria-label="Scheme Detail Tabs" className="flex items-center gap-gutter-lg">
        <button
          type="button"
          onClick={() => onChange('timeline')}
          aria-current={activeTab === 'timeline' ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 py-gutter-sm px-1 border-b-2 font-body text-label-md transition-colors duration-micro ${
            activeTab === 'timeline'
              ? 'border-brand-blue text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <ListOrdered className="w-4 h-4" aria-hidden="true" />
          <span>Stage Timeline ({stageCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onChange('history')}
          aria-current={activeTab === 'history' ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 py-gutter-sm px-1 border-b-2 font-body text-label-md transition-colors duration-micro ${
            activeTab === 'history'
              ? 'border-brand-blue text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <History className="w-4 h-4" aria-hidden="true" />
          <span>History ({historyCount})</span>
        </button>
      </nav>
    </div>
  )
}
