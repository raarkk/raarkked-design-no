import { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Cpu,
  Moon,
  Sun,
} from 'lucide-react';
import { getUiCopy, type AppLanguage } from '../lib/i18n';
import type { ServerComponentDTO, WeddingSettingsDTO } from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';

interface ServerStatusPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
  isAdmin?: boolean;
  adminToken?: string | null;
}

export function ServerStatusPage({
  settings,
  isDark,
  language,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
  isAdmin,
  adminToken,
}: ServerStatusPageProps) {
  const copy = getUiCopy(language);
  const srv = copy.server;
  const [components, setComponents] = useState<ServerComponentDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [updatingSlug, setUpdatingSlug] = useState<string | null>(null);

  const fetchStatus = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/server/status');
      const data = await res.json();
      if (res.ok && Array.isArray(data.components)) {
        setComponents(data.components);
      }
    } catch {
      // Ignore network errors on background poll
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
  }, []);

  const handleToggleWorking = async (slug: string, currentWorking: boolean) => {
    if (!isAdmin || !adminToken) return;
    try {
      setUpdatingSlug(slug);
      const res = await fetch(`/api/admin/server/status/${slug}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ workingProperly: !currentWorking }),
      });
      if (res.ok) {
        void fetchStatus();
      }
    } catch {
      // ignore
    } finally {
      setUpdatingSlug(null);
    }
  };

  const allOperational =
    components.length > 0 && components.every((c) => c.workingProperly && c.status === 'operational');

  return (
    <div className="min-h-screen bg-[#FFFFFF] px-4 pt-8 pb-28 text-[#2A080C] dark:bg-[#110709] dark:text-[#FAF2F2]">
      <div className="mx-auto max-w-4xl">
        <div className="jm-topbar mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              activeRoute="server"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <span className="font-serif text-lg font-medium tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
              {srv.heading}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? copy.common.lightModeAria : copy.common.darkModeAria}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/60 bg-white px-3 text-xs font-medium text-[#2A080C] transition-colors hover:bg-[#FCE7E5]/65 dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-[#C49243]" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-[#6B0F1A]" />
              )}
            </button>
          </div>
        </div>

        <div className="mb-8 rounded-2xl border border-[#E5C28E]/55 bg-white p-6 shadow-sm dark:border-[#3B1E23] dark:bg-[#1C0D11]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                <Cpu className="h-4 w-4 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                {srv.runtimeEyebrow}
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
                {srv.heading}
              </h1>
              <p className="mt-1 text-sm text-[#6D3840] dark:text-[#CBB0B4]">
                {srv.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchStatus()}
              disabled={loading}
              className="inline-flex items-center gap-2 self-start rounded-xl border border-[#E5C28E]/60 bg-[#FFF5F5] px-4 py-2.5 text-xs font-semibold text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {srv.refreshBtn}
            </button>
          </div>

          <div className="mt-6 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/25 dark:text-emerald-200">
            {allOperational ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <span className="font-bold">{srv.statusLabel} </span>
              {allOperational ? srv.allNormal : srv.someDegraded}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-lg font-bold text-[#2A080C] dark:text-[#FAF2F2]">
            {srv.directoryHeading} ({components.length})
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {components.map((c) => (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E5C28E]/55 bg-white p-5 shadow-xs dark:border-[#3B1E23] dark:bg-[#1C0D11]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#FFF5F5] px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-[#6B0F1A] dark:bg-[#261116] dark:text-[#F3B6BE]">
                      {c.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        c.workingProperly && c.status === 'operational'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          c.workingProperly && c.status === 'operational' ? 'bg-emerald-600' : 'bg-amber-600'
                        }`}
                      />
                      {c.workingProperly ? srv.runningNormally : srv.degradedStatus}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-[#2A080C] dark:text-[#FAF2F2]">
                    {c.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                    {srv.slugLabel} <code className="rounded bg-[#FFF5F5] px-1 py-0.5 dark:bg-[#261116]">{c.slug}</code>
                  </p>
                  {c.note && (
                    <p className="mt-2.5 text-xs font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                      {c.note}
                    </p>
                  )}
                </div>

                {isAdmin && (
                  <div className="mt-4 flex items-center justify-between border-t border-[#E5C28E]/45 pt-3 dark:border-[#3B1E23]">
                    <span className="text-xs text-[#6D3840] dark:text-[#CBB0B4]">{srv.adminControl}</span>
                    <button
                      type="button"
                      disabled={updatingSlug === c.slug}
                      onClick={() => void handleToggleWorking(c.slug, c.workingProperly)}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        c.workingProperly
                          ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                      }`}
                    >
                      {updatingSlug === c.slug
                        ? srv.updating
                        : c.workingProperly
                          ? srv.markDegraded
                          : srv.markNormal}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
