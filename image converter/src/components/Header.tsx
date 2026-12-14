import { BookOpen, Download, Plus } from 'lucide-react';
import { useTheme, type ThemePreference } from '../utils/theme';

export type ActiveTab = 'converter' | 'guide' | 'formats' | 'offline' | 'tools';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isOfflineFileProtocol: boolean;
  onAddFilesClick: () => void;
  onOpenGuide: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  isOfflineFileProtocol,
  onAddFilesClick,
  onOpenGuide,
}: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'converter', label: 'Convert & Resize' },
    { id: 'tools', label: 'All Tools' },
    { id: 'formats', label: 'Format Support' },
    { id: 'offline', label: 'Offline Guide' },
  ];

  const guide = (placement: string) => (
    <button type="button" aria-current={activeTab === 'guide' ? 'page' : undefined} onClick={onOpenGuide}
      className={`${placement} items-center gap-1 whitespace-nowrap rounded-md min-h-11 px-2 py-1 text-xs font-medium text-red-800 hover:bg-red-50 focus-visible:outline-red-700`}>
      <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="font-bangla-header" lang="bn">বাংলা গাইড</span>
    </button>
  );

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-2 min-[390px]:px-4 sm:px-6 h-16 flex items-center justify-between gap-1 sm:gap-5">
        <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onTabChange('converter')}
          className="inline-flex min-h-11 items-center text-lg sm:text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 rounded"
        >
          LocalConvert<span aria-hidden="true" className="ml-1 hidden 2xl:inline">Toolbox</span>
        </button>
        {guide('hidden lg:inline-flex')}
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-3 xl:gap-7"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
                className={`relative inline-flex min-h-11 items-center py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 rounded ${
                  isActive
                    ? 'text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-0.5 bg-red-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <select
            aria-label="Color theme"
            title="Color theme"
            value={theme}
            onChange={(event) => setTheme(event.currentTarget.value as ThemePreference)}
            className="min-h-11 max-w-[4.75rem] sm:max-w-[5.4rem] rounded-lg border border-slate-300 bg-white px-1 text-xs font-semibold text-slate-900 sm:px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
          {isOfflineFileProtocol ? (
            <button
              type="button"
              onClick={onAddFilesClick}
              className="inline-flex min-h-11 items-center gap-1.5 px-2 sm:gap-2 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Images</span>
            </button>
          ) : (
            <a
              href="./LocalConvert-Offline-Standalone.zip"
              download="LocalConvert-Offline-Standalone.zip"
              className="inline-flex min-h-11 items-center gap-1.5 px-2 sm:gap-2 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span><span className="hidden lg:inline">Download </span>Offline ZIP</span>
            </a>
          )}
        </div>
      </div>

      {/* Mobile compact nav row */}
      <nav className="lg:hidden flex flex-wrap items-center gap-x-2 border-t border-slate-100 px-2 sm:px-4" aria-label="Primary navigation">
        {guide('inline-flex')}
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
              className={`min-h-11 px-1 text-xs font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? 'border-red-700 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
