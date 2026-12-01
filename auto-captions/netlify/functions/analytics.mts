import { getStore } from '@netlify/blobs';

interface NetlifyGeoContext {
  ip?: string;
  geo?: {
    city?: string;
    country?: {
      code?: string;
      name?: string;
    };
    subdivision?: {
      code?: string;
      name?: string;
    };
    timezone?: string;
  };
}

interface StoredCountryRecord {
  code: string;
  name: string;
  views: number;
  visitors: string[];
  cities: Record<string, number>;
}

interface StoredDailyRecord {
  views: number;
  visitors: string[];
}

interface StoredVisitItem {
  timestamp: number;
  countryCode: string;
  countryName: string;
  city: string;
  region: string;
  device: 'mobile' | 'desktop' | 'tablet';
}

interface StoredAnalyticsDoc {
  totalViews: number;
  allTimeVisitorHashes: string[];
  devices: {
    mobile: number;
    desktop: number;
    tablet: number;
  };
  countries: Record<string, StoredCountryRecord>;
  daily: Record<string, StoredDailyRecord>;
  recentVisits: StoredVisitItem[];
}

const STORE_NAME = 'captioncraft-first-party-analytics';
const DOC_KEY = 'site_traffic_v1';

function emptyDoc(): StoredAnalyticsDoc {
  return {
    totalViews: 0,
    allTimeVisitorHashes: [],
    devices: { mobile: 0, desktop: 0, tablet: 0 },
    countries: {},
    daily: {},
    recentVisits: [],
  };
}

async function anonymousVisitorHash(ip: string, ua: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const buf = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${ip}|${ua}|${salt}`)
  );
  return Array.from(new Uint8Array(buf))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractGeo(req: Request, context?: NetlifyGeoContext) {
  let code = context?.geo?.country?.code || '';
  let name = context?.geo?.country?.name || '';
  let city = context?.geo?.city || '';
  let region = context?.geo?.subdivision?.name || '';

  if (!code) {
    const rawHeader = req.headers.get('x-nf-geo');
    if (rawHeader) {
      try {
        const parsed = JSON.parse(atob(rawHeader)) as NetlifyGeoContext['geo'];
        code = parsed?.country?.code || '';
        name = parsed?.country?.name || '';
        city = parsed?.city || '';
        region = parsed?.subdivision?.name || '';
      } catch {
        // Ignore malformed header
      }
    }
  }

  return {
    countryCode: (code || 'UN').toUpperCase(),
    countryName: name || (code ? code.toUpperCase() : 'Unknown Location'),
    city: city || '',
    region: region || '',
  };
}

export default async (req: Request, context: NetlifyGeoContext): Promise<Response> => {
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };

  try {
    const store = getStore(STORE_NAME);
    const existing = ((await store.get(DOC_KEY, { type: 'json' })) as StoredAnalyticsDoc | null) || emptyDoc();

    // POST /api/analytics -> Record a first-party visit with Netlify Geo
    if (req.method === 'POST') {
      let device: 'mobile' | 'desktop' | 'tablet' = 'desktop';
      try {
        const body = (await req.json()) as { device?: string };
        if (body.device === 'mobile' || body.device === 'tablet' || body.device === 'desktop') {
          device = body.device;
        }
      } catch {
        // Default to desktop
      }

      const ip =
        context?.ip ||
        req.headers.get('x-nf-client-connection-ip') ||
        req.headers.get('x-forwarded-for') ||
        'anon';
      const ua = req.headers.get('user-agent') || 'browser';
      const today = new Date().toISOString().slice(0, 10);

      const allTimeHash = await anonymousVisitorHash(ip, ua, 'all-time-v1');
      const dailyHash = await anonymousVisitorHash(ip, ua, today);
      const geo = extractGeo(req, context);

      existing.totalViews += 1;
      if (!existing.allTimeVisitorHashes.includes(allTimeHash)) {
        existing.allTimeVisitorHashes = [allTimeHash, ...existing.allTimeVisitorHashes].slice(
          0,
          5000
        );
      }

      existing.devices[device] = (existing.devices[device] || 0) + 1;

      // Update Daily Record (keep last 35 days)
      const dayEntry = existing.daily[today] || { views: 0, visitors: [] };
      dayEntry.views += 1;
      if (!dayEntry.visitors.includes(dailyHash)) {
        dayEntry.visitors.push(dailyHash);
      }
      existing.daily[today] = dayEntry;

      const cutoffDate = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);
      for (const k of Object.keys(existing.daily)) {
        if (k < cutoffDate) delete existing.daily[k];
      }

      // Update Country & City Geography
      const countryEntry: StoredCountryRecord = existing.countries[geo.countryCode] || {
        code: geo.countryCode,
        name: geo.countryName,
        views: 0,
        visitors: [],
        cities: {},
      };
      countryEntry.name = geo.countryName || countryEntry.name;
      countryEntry.views += 1;
      if (!countryEntry.visitors.includes(allTimeHash)) {
        countryEntry.visitors = [allTimeHash, ...countryEntry.visitors].slice(0, 2000);
      }
      if (geo.city) {
        countryEntry.cities[geo.city] = (countryEntry.cities[geo.city] || 0) + 1;
      }
      existing.countries[geo.countryCode] = countryEntry;

      // Append to live recent visits stream (keep latest 35)
      existing.recentVisits = [
        {
          timestamp: Date.now(),
          countryCode: geo.countryCode,
          countryName: geo.countryName,
          city: geo.city,
          region: geo.region,
          device,
        },
        ...(existing.recentVisits || []),
      ].slice(0, 35);

      await store.setJSON(DOC_KEY, existing);

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: jsonHeaders,
      });
    }

    // GET /api/analytics -> Return Traffic & Country Geography summary
    if (req.method === 'GET') {
      const requiredAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
      if (requiredAdminPass) {
        const provided = (req.headers.get('x-admin-password') || '').trim();
        if (provided !== requiredAdminPass) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: jsonHeaders,
          });
        }
      }

      const today = new Date().toISOString().slice(0, 10);
      const dailyPoints = [];
      let last7DaysViews = 0;

      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const rec = existing.daily[d];
        const v = rec?.views || 0;
        if (i < 7) last7DaysViews += v;
        dailyPoints.push({
          date: d,
          views: v,
          uniqueVisitors: rec?.visitors?.length || 0,
        });
      }

      const countries = Object.values(existing.countries)
        .map((c) => ({
          code: c.code,
          name: c.name,
          views: c.views,
          uniqueVisitors: c.visitors.length,
          topCities: Object.entries(c.cities || {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([city, views]) => ({ city, views })),
        }))
        .sort((a, b) => b.views - a.views);

      const todayRec = existing.daily[today];

      return new Response(
        JSON.stringify({
          mode: 'netlify-blobs',
          passwordProtected: Boolean(requiredAdminPass),
          totalViews: existing.totalViews,
          totalUniqueVisitors: existing.allTimeVisitorHashes.length,
          todayViews: todayRec?.views || 0,
          todayUniqueVisitors: todayRec?.visitors?.length || 0,
          last7DaysViews,
          devices: existing.devices,
          countries,
          daily: dailyPoints,
          recentVisits: existing.recentVisits || [],
        }),
        { status: 200, headers: jsonHeaders }
      );
    }

    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: jsonHeaders,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Analytics function error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: jsonHeaders,
    });
  }
};

