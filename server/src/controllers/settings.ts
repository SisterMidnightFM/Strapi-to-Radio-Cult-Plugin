import type { Core } from '@strapi/strapi';
import { PLUGIN_ID } from '../utils/plugin';
import { respond } from './utils';

/** Bytes value of the app's strapi::body maxFileSize, or null if unreadable. */
const bodyMaxFileSize = (strapi: Core.Strapi): number | null => {
  try {
    const middlewares = strapi.config.get('middlewares', []) as any[];
    const entry = middlewares.find(
      (m) => m === 'strapi::body' || (m && typeof m === 'object' && m.name === 'strapi::body')
    );
    if (!entry || typeof entry === 'string') return 200 * 1024 * 1024; // Strapi default
    return entry.config?.formidable?.maxFileSize ?? 200 * 1024 * 1024;
  } catch {
    return null;
  }
};

export default ({ strapi }: { strapi: Core.Strapi }) => {
  const settings = () => strapi.plugin(PLUGIN_ID).service('settings');
  const mapping = () => strapi.plugin(PLUGIN_ID).service('mapping');

  return {
    get: respond(async () => {
      const value = await settings().get();
      // Never send the stored API key to the browser — only whether one is set.
      const { apiKey, ...credentials } = value.credentials;
      const effective = await settings().credentials();
      return {
        ...value,
        credentials: { ...credentials, apiKeySet: !!effective.apiKey },
        envLocks: settings().envLocks(),
      };
    }),

    update: respond(async (ctx) => {
      const patch = ctx.request.body ?? {};
      // An empty/omitted apiKey in the patch means "keep the stored one".
      if (patch.credentials && !patch.credentials.apiKey) delete patch.credentials.apiKey;
      const value = await settings().update(patch);
      const { apiKey, ...credentials } = value.credentials;
      const effective = await settings().credentials();
      return {
        ...value,
        credentials: { ...credentials, apiKeySet: !!effective.apiKey },
        envLocks: settings().envLocks(),
      };
    }),

    testConnection: respond(async () => settings().testConnection()),

    /**
     * Theme + mapped content type — readable by any admin (the uploader page
     * needs the theme, the edit-view side panel needs the content type).
     */
    uiConfig: respond(async () => {
      const value = await settings().get();
      return { theme: value.theme, contentType: value.mapping.contentType };
    }),

    contentTypes: respond(async () => ({ contentTypes: mapping().listContentTypes() })),

    diagnostics: respond(async () => {
      const fs = await import('node:fs');
      const maxFileSize = bodyMaxFileSize(strapi);
      return {
        nodeVersion: process.version,
        openAsBlob: typeof (fs as any).openAsBlob === 'function',
        bodyMaxFileSize: maxFileSize,
        // Radio Cult accepts files up to 750MB; the app's body middleware has
        // to allow at least that or big uploads die at the Strapi door.
        bodyLimitOk: maxFileSize === null ? null : maxFileSize >= 750 * 1024 * 1024,
        cronEnabled: strapi.config.get('server.cron.enabled', true),
      };
    }),
  };
};
