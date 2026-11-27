import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  Globe2,
  Laptop,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { fetchAnalyticsSummary } from '../services/analyticsService';
import { AnalyticsSummary, countryCodeToFlag } from '../types/analytics';

interface AnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onHideOwnerButton?: () => void;
}

const ADMIN_PASS_STORAGE_KEY = 'captioncraft_admin_pass_v1';

function formatRelativeVisitTime(ts: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 30) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export const AnalyticsModal: React.FC<AnalyticsModalProps> = ({
  isOpen,
  onClose,
  onHideOwnerButton,
}) => {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState(() => {
    try {
      return localStorage.getItem(ADMIN_PASS_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [authError, setAuthError] = useState(false);

  const loadStats = useCallback(async (pass?: string) => {
    setLoading(true);
    setAuthError(false);
    try {
      const summary = await fetchAnalyticsSummary(pass);
      setData(summary);
      setNeedsPassword(false);
      if (pass?.trim()) {
        try {
          localStorage.setItem(ADMIN_PASS_STORAGE_KEY, pass.trim());
        } catch {
          // Ignore
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setNeedsPassword(true);
        if (pass) setAuthError(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadStats(passwordInput);
    }
  }, [isOpen, loadStats, passwordInput]);

  if (!isOpen) return null;

  const maxDailyViews = Math.max(1, ...(data?.daily.map((d) => d.views) || [1]));
  const totalDeviceCount = Math.max(
    1,
    (data?.devices.mobile || 0) +
      (data?.devices.desktop || 0) +
      (data?.devices.tablet || 0)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Globe2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-zinc-100 truncate">
                  Site Traffic &amp; Country Geography
                </h2>
                {data?.mode === 'local-preview' ? (
                  <span className="hidden sm:inline-block rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    Local Preview
                  </span>
                ) : (
                  <span className="hidden sm:inline-block rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    Live First-Party Geo
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                100% First-Party Netlify Geo &amp; Blobs — Zero Third-Party Trackers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onHideOwnerButton && (
              <button
                onClick={onHideOwnerButton}
                title="Hide Traffic button on this browser"
                className="rounded-lg border border-zinc-700/80 bg-zinc-800/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 transition"
              >
                Hide Button
              </button>
            )}
            {!needsPassword && (
              <button
                onClick={() => loadStats(passwordInput)}
                disabled={loading}
                title="Refresh traffic stats"
                className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-violet-400' : ''}`} />
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {loading && !data ? (
            <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
              <Loader2 className="h-8 w-8 animate-spin text-violet-400 mb-3" />
              <p className="text-sm font-medium">Loading first-party traffic &amp; geography...</p>
            </div>
          ) : needsPassword ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadStats(passwordInput);
              }}
              className="max-w-sm mx-auto py-8 space-y-4 text-center"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100">Private Analytics Locked</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Enter the <code className="text-violet-300">ADMIN_PASSWORD</code> you configured in Netlify Environment Variables.
                </p>
              </div>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter Admin Password..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              />
              {authError && (
                <p className="text-xs text-red-400">Incorrect admin password. Please try again.</p>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-violet-600 py-2.5 text-sm font-bold text-white hover:bg-violet-500 transition"
              >
                Unlock Traffic Stats
              </button>
            </form>
          ) : data ? (
            <>
              {data.mode === 'local-preview' && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <strong>Localhost Preview Mode:</strong> You are viewing local dev visits. Once pushed &amp; live on <strong>Netlify</strong>, this dashboard automatically switches to Netlify&apos;s server-side Geo IP &amp; Netlify Blobs to record real visitor countries and cities worldwide!
                </div>
              )}

              {/* Top 4 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Total Views</span>
                    <BarChart3 className="h-4 w-4 text-violet-400" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold text-white">
                    {data.totalViews.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {data.last7DaysViews.toLocaleString()} in last 7d
                  </p>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Unique Visitors</span>
                    <Users className="h-4 w-4 text-emerald-400" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold text-white">
                    {data.totalUniqueVisitors.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">Privacy-safe daily hash</p>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Today</span>
                    <TrendingUp className="h-4 w-4 text-sky-400" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold text-white">
                    {data.todayViews.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {data.todayUniqueVisitors} unique today
                  </p>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Countries</span>
                    <Globe2 className="h-4 w-4 text-amber-400" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold text-white">
                    {data.countries.length}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">Active locations</p>
                </div>
              </div>

              {/* Country Geography & Device Split */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Country Breakdown (2 cols) */}
                <div className="md:col-span-2 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-sky-400" />
                      Visitors by Country &amp; City
                    </h3>
                    <span className="text-[11px] text-zinc-500">Share of views</span>
                  </div>

                  {data.countries.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-6 text-center">
                      No country visits recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {data.countries.map((country) => {
                        const pct = Math.round(
                          (country.views / Math.max(1, data.totalViews)) * 100
                        );
                        return (
                          <div key={country.code} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-base leading-none">
                                  {countryCodeToFlag(country.code)}
                                </span>
                                <span className="font-semibold text-zinc-100 truncate">
                                  {country.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 font-mono">
                                <span className="text-zinc-200 font-bold">{country.views}</span>
                                <span className="text-zinc-500 text-[11px]">({pct}%)</span>
                              </div>
                            </div>

                            <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(3, pct)}%` }}
                                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-violet-500"
                              />
                            </div>

                            {country.topCities.length > 0 && (
                              <p className="text-[11px] text-zinc-500 truncate">
                                Top cities:{' '}
                                {country.topCities
                                  .map((c) => `${c.city} (${c.views})`)
                                  .join(' • ')}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Device Breakdown (1 col) */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Devices Used
                  </h3>
                  <div className="space-y-3 pt-1">
                    {[
                      {
                        label: 'Mobile Phones',
                        count: data.devices.mobile,
                        Icon: Smartphone,
                        bar: 'bg-emerald-500',
                      },
                      {
                        label: 'Desktop / Laptop',
                        count: data.devices.desktop,
                        Icon: Laptop,
                        bar: 'bg-violet-500',
                      },
                      {
                        label: 'Tablet',
                        count: data.devices.tablet,
                        Icon: Tablet,
                        bar: 'bg-amber-500',
                      },
                    ].map(({ label, count, Icon, bar }) => {
                      const pct =
                        data.totalViews === 0
                          ? 0
                          : Math.round((count / totalDeviceCount) * 100);
                      return (
                        <div key={label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 text-zinc-300">
                              <Icon className="h-3.5 w-3.5 text-zinc-400" />
                              {label}
                            </span>
                            <span className="font-mono text-zinc-300">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full rounded-full ${bar}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 14-Day Daily Views Bar Chart */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Last 14 Days Traffic
                  </h3>
                  <span className="text-[11px] text-zinc-500">Daily page views</span>
                </div>
                <div className="grid grid-cols-14 gap-1 sm:gap-1.5 items-end h-28 pt-2">
                  {data.daily.map((point) => {
                    const heightPct =
                      point.views === 0
                        ? 4
                        : Math.max(12, Math.round((point.views / maxDailyViews) * 100));
                    const shortDay = point.date.slice(8, 10);
                    return (
                      <div
                        key={point.date}
                        title={`${point.date}: ${point.views} views`}
                        className="flex flex-col items-center justify-end h-full gap-1 group"
                      >
                        <span className="text-[9px] font-mono text-zinc-400 opacity-0 group-hover:opacity-100 transition">
                          {point.views}
                        </span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full rounded-t-md transition-all ${
                              point.views > 0
                                ? 'bg-gradient-to-t from-violet-600 to-sky-400'
                                : 'bg-zinc-800/70'
                            }`}
                          />
                        </div>
                        <span className="text-[9px] font-mono text-zinc-500">{shortDay}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Live Visitors Stream */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" />
                  Recent Live Visits
                </h3>
                {data.recentVisits.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-3">No recent visits yet.</p>
                ) : (
                  <div className="divide-y divide-zinc-800/80 max-h-48 overflow-y-auto">
                    {data.recentVisits.slice(0, 15).map((visit, idx) => (
                      <div
                        key={`${visit.timestamp}-${idx}`}
                        className="flex items-center justify-between py-2 text-xs gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm shrink-0">
                            {countryCodeToFlag(visit.countryCode)}
                          </span>
                          <span className="font-medium text-zinc-200 truncate">
                            {visit.city ? `${visit.city}, ` : ''}
                            {visit.countryName}
                          </span>
                          <span className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400 capitalize shrink-0">
                            {visit.device}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                          {formatRelativeVisitTime(visit.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Admin Password Tip */}
              {!data.passwordProtected && (
                <div className="flex items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 text-[11px] text-zinc-400">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Optional Privacy Lock:</strong> Want only yourself to view this dashboard on Netlify? Add{' '}
                    <code className="text-violet-300 font-mono">ADMIN_PASSWORD</code> in Netlify → Environment Variables, and this view will require your password.
                  </span>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};

