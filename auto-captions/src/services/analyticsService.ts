import { AnalyticsSummary, RecentVisitEntry } from '../types/analytics';

const SESSION_TRACKED_KEY = 'captioncraft_visit_tracked_v1';
const LOCAL_PREVIEW_STATS_KEY = 'captioncraft_local_analytics_preview_v1';

function detectDeviceType(): 'mobile' | 'desktop' | 'tablet' {
  const ua = navigator.userAgent || '';
  if (/tablet|ipad|playbook|silk/i.test(ua)) return 'tablet';
  if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Opera Mini/i.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

interface LocalPreviewStore {
  totalViews: number;
  dailyViews: Record<string, number>;
  devices: { mobile: number; desktop: number; tablet: number };
  recentVisits: RecentVisitEntry[];
}

function getOrUpdateLocalPreviewStore(recordVisit: boolean): AnalyticsSummary {
  let store: LocalPreviewStore = {
    totalViews: 0,
    dailyViews: {},
    devices: { mobile: 0, desktop: 0, tablet: 0 },
    recentVisits: [],
  };

  try {
    const raw = localStorage.getItem(LOCAL_PREVIEW_STATS_KEY);
    if (raw) {
      store = { ...store, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore parse error
  }

  if (recordVisit) {
    const day = todayIso();
    const dev = detectDeviceType();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    const cityGuess = tz.includes('/') ? tz.split('/').pop()!.replace(/_/g, ' ') : 'Localhost';

    store.totalViews += 1;
    store.dailyViews[day] = (store.dailyViews[day] || 0) + 1;
    store.devices[dev] = (store.devices[dev] || 0) + 1;
    store.recentVisits = [
      {
        timestamp: Date.now(),
        countryCode: 'LC',
        countryName: 'Local Dev Browser',
        city: cityGuess,
        region: tz,
        device: dev,
      },
      ...(store.recentVisits || []),
    ].slice(0, 25);

    try {
      localStorage.setItem(LOCAL_PREVIEW_STATS_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota
    }
  }

  const days: AnalyticsSummary['daily'] = [];
  let last7 = 0;
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const v = store.dailyViews[d] || 0;
    if (i < 7) last7 += v;
    days.push({ date: d, views: v, uniqueVisitors: v > 0 ? 1 : 0 });
  }

  const today = todayIso();
  const todayViews = store.dailyViews[today] || 0;

  return {
    mode: 'local-preview',
    passwordProtected: false,
    totalViews: store.totalViews,
    totalUniqueVisitors: store.totalViews > 0 ? 1 : 0,
    todayViews,
    todayUniqueVisitors: todayViews > 0 ? 1 : 0,
    last7DaysViews: last7,
    devices: store.devices,
    countries:
      store.totalViews > 0
        ? [
            {
              code: 'LC',
              name: 'Localhost Preview (Deploy on Netlify for real Country Geo)',
              views: store.totalViews,
              uniqueVisitors: 1,
              topCities: [
                {
                  city: store.recentVisits[0]?.city || 'Localhost',
                  views: store.totalViews,
                },
              ],
            },
          ]
        : [],
    daily: days,
    recentVisits: store.recentVisits,
  };
}

/**
 * Records a first-party page visit once per browser tab session.
 * On Netlify, Netlify's built-in edge/function geo headers record exact Country & City in Netlify Blobs.
 */
export async function trackFirstPartyVisit(): Promise<void> {
  try {
    if (sessionStorage.getItem(SESSION_TRACKED_KEY) === '1') {
      return;
    }
    sessionStorage.setItem(SESSION_TRACKED_KEY, '1');
  } catch {
    // Ignore sessionStorage restrictions
  }

  try {
    const res = await fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device: detectDeviceType(),
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      getOrUpdateLocalPreviewStore(true);
    }
  } catch {
    getOrUpdateLocalPreviewStore(true);
  }
}

/**
 * Fetches aggregated traffic & country geography stats from the first-party Netlify Function
 * (or local preview store during localhost Vite dev).
 */
export async function fetchAnalyticsSummary(
  adminPassword?: string
): Promise<AnalyticsSummary> {
  try {
    const headers: Record<string, string> = {};
    if (adminPassword?.trim()) {
      headers['x-admin-password'] = adminPassword.trim();
    }

    const res = await fetch('/api/analytics', {
      method: 'GET',
      headers,
    });

    if (res.status === 401) {
      throw new Error('AUTH_REQUIRED');
    }

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return getOrUpdateLocalPreviewStore(false);
    }

    return (await res.json()) as AnalyticsSummary;
  } catch (err) {
    if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
      throw err;
    }
    return getOrUpdateLocalPreviewStore(false);
  }
}

