export interface CountryStat {
  code: string;
  name: string;
  views: number;
  uniqueVisitors: number;
  topCities: Array<{ city: string; views: number }>;
}

export interface DailyTrafficPoint {
  date: string; // YYYY-MM-DD
  views: number;
  uniqueVisitors: number;
}

export interface RecentVisitEntry {
  timestamp: number;
  countryCode: string;
  countryName: string;
  city: string;
  region: string;
  device: 'mobile' | 'desktop' | 'tablet';
}

export interface AnalyticsSummary {
  mode: 'netlify-blobs' | 'local-preview';
  passwordProtected: boolean;
  totalViews: number;
  totalUniqueVisitors: number;
  todayViews: number;
  todayUniqueVisitors: number;
  last7DaysViews: number;
  devices: {
    mobile: number;
    desktop: number;
    tablet: number;
  };
  countries: CountryStat[];
  daily: DailyTrafficPoint[];
  recentVisits: RecentVisitEntry[];
}

/**
 * Converts an ISO 3166-1 alpha-2 country code (e.g. 'PK', 'US', 'GB', 'AE') into a Unicode flag emoji.
 */
export function countryCodeToFlag(code: string): string {
  const clean = (code || '').trim().toUpperCase();
  if (clean.length !== 2 || !/^[A-Z]{2}$/.test(clean)) return '🌍';
  const offset = 127397;
  return String.fromCodePoint(
    clean.charCodeAt(0) + offset,
    clean.charCodeAt(1) + offset
  );
}

