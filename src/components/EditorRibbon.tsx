import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Language } from '../types/desk';

export interface EditorRibbonTab {
  id: string;
  labelId: string;
  labelEn: string;
  content: ReactNode;
}

export interface EditorRibbonProps {
  lang: Language;
  tabs: EditorRibbonTab[];
  defaultTabId?: string;
  rightSlot?: ReactNode;
  testIdPrefix?: string;
  /** Optional status hint shown next to collapse toggle when collapsed */
  collapsedHintId?: string;
  collapsedHintEn?: string;
}

/**
 * Unified grouped tabbed Ribbon bar for VZ Desk editors.
 * - Starts auto-collapsed on mobile (< 768px) to preserve canvas space.
 * - Clicking the currently active tab toggles the ribbon panel closed/open.
 * - Always keeps a pinned Collapse/Expand toggle button on the right edge
 *   (outside horizontal scroll) so mobile users can close & reopen freely.
 */
export function EditorRibbon({
  lang,
  tabs,
  defaultTabId,
  rightSlot,
  testIdPrefix = 'editor-ribbon',
  collapsedHintId = 'Ketuk tab untuk membuka toolbar',
  collapsedHintEn = 'Tap a tab to open toolbar',
}: EditorRibbonProps) {
  const isId = lang === 'id';
  const [activeTabId, setActiveTabId] = useState<string>(defaultTabId || tabs[0]?.id || '');
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Keep activeTabId valid if tabs list changes
  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTabId) && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [tabs, activeTabId]);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const handleTabClick = (tabId: string) => {
    if (!collapsed && activeTabId === tabId) {
      // Re-clicking active tab toggles the ribbon closed!
      setCollapsed(true);
      return;
    }
    setActiveTabId(tabId);
    setCollapsed(false);
  };

  return (
    <div
      data-testid={testIdPrefix}
      data-ribbon-collapsed={collapsed ? 'true' : 'false'}
      className="no-print border-b border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] shrink-0"
    >
      {/* Tab Bar + Always-Pinned Right Collapse Toggle */}
      <div className="px-2 sm:px-3 pt-1.5 pb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-slate-100 dark:border-[#1E222D]">
        <div
          role="tablist"
          aria-label={isId ? 'Grup toolbar editor' : 'Editor toolbar groups'}
          className="flex items-center gap-0.5 overflow-x-auto no-scrollbar max-w-full shrink-0"
        >
          {tabs.map((tab) => {
            const isActive = !collapsed && activeTab?.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-expanded={isActive}
                data-testid={`${testIdPrefix}-tab-${tab.id}`}
                onClick={() => handleTabClick(tab.id)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-500/10 font-semibold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#191E2A]'
                }`}
              >
                {isId ? tab.labelId : tab.labelEn}
              </button>
            );
          })}
        </div>

        {/* Always-visible pinned controls on right (auto-wraps to second line when sidebar narrows viewport) */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 ml-auto max-w-full shrink-0">
          {rightSlot && (
            <div className="hidden sm:flex flex-wrap items-center gap-1.5 max-w-full">
              {rightSlot}
            </div>
          )}
          <button
            type="button"
            data-testid={`${testIdPrefix}-collapse-toggle`}
            aria-expanded={!collapsed}
            aria-label={
              collapsed
                ? isId
                  ? 'Buka Ribbon Toolbar'
                  : 'Expand Ribbon Toolbar'
                : isId
                ? 'Tutup Ribbon Toolbar'
                : 'Collapse Ribbon Toolbar'
            }
            title={
              collapsed
                ? isId
                  ? collapsedHintId
                  : collapsedHintEn
                : isId
                ? 'Sembunyikan Ribbon (atau klik ulang tab aktif)'
                : 'Collapse Ribbon (or click active tab again)'
            }
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#262B38] bg-slate-50 dark:bg-[#181C26] hover:bg-slate-100 dark:hover:bg-[#222836] text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            {collapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>{isId ? 'Buka' : 'Show'}</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>{isId ? 'Tutup' : 'Hide'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Active Ribbon Tab Body */}
      {!collapsed && activeTab && (
        <div
          role="tabpanel"
          data-testid={`${testIdPrefix}-panel-${activeTab.id}`}
          className="px-3 py-2 bg-[#FAFAFA] dark:bg-[#10131A] flex flex-wrap items-center gap-2 text-xs"
        >
          {activeTab.content}
        </div>
      )}
    </div>
  );
}
