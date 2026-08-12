/**
 * Plugin config. Values set here (usually from env vars via the app's
 * config/plugins.ts, or the defaults below which read the RADIOCULT_* env
 * vars directly) override whatever is stored via the settings page — secrets
 * managed at the hosting level always win.
 */
export default {
  default: ({ env }: { env: (key: string, fallback?: unknown) => any }) => ({
    apiKey: env('RADIOCULT_API_KEY'),
    stationId: env('RADIOCULT_STATION_ID'),
    enabled: env('RADIOCULT_ENABLED'),
  }),
  validator() {},
};
