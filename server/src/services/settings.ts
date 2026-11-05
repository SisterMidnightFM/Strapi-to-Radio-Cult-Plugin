/**
 * Plugin settings: stored in Strapi's plugin store, with credentials
 * overridable by plugin config / environment variables (env always wins —
 * hosting-level secrets beat anything typed into the admin).
 */

import type { Core } from '@strapi/strapi';
import { PLUGIN_ID } from '../utils/plugin';
import { RcHttpError } from '../utils/errors';

export interface FieldMap {
  /** UID of the content type episodes live in, e.g. 'api::episode.episode'. */
  contentType: string | null;
  /** String field holding the episode title. */
  title: string | null;
  /** Media field holding the episode artwork. */
  image: string | null;
  /** Date/datetime field for the broadcast date (used for the default album name). */
  broadcastDate: string | null;
  /** String field the SoundCloud link is written back to. */
  soundcloudLink: string | null;
  /** String field the Mixcloud link is written back to. */
  mixcloudLink: string | null;
  /** Relation field holding genre/tag entries. */
  tagsRelation: string | null;
  /** String attribute on the tag target type used as the tag text. */
  tagsLabelField: string | null;
  /** Optional relation to a parent show (used for the tab title). */
  showRelation: string | null;
  /** String attribute on the show target type used as the show name. */
  showLabelField: string | null;
}

export interface ThemeSettings {
  preset: string;
  /** Per-token colour overrides, e.g. { pageBg: '#C0B7AF' }. */
  overrides: Record<string, string>;
  /** Uploader font: 'system' or a Google font key (see admin FONTS). */
  fontFamily: string;
  /** Logo image URL (media library file) shown in the uploader header. */
  logoUrl: string | null;
  /** Station / site name shown under the uploader heading. */
  stationName: string;
}

export interface PluginSettings {
  credentials: { apiKey: string; stationId: string; enabled: boolean };
  mapping: FieldMap;
  defaults: {
    artist: string;
    description: string;
    /** Radio Cult media tag added to every uploaded track ('' = none). Radio Cult only. */
    trackTag: string;
  };
  theme: ThemeSettings;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  credentials: { apiKey: '', stationId: '', enabled: true },
  mapping: {
    contentType: null,
    title: null,
    image: null,
    broadcastDate: null,
    soundcloudLink: null,
    mixcloudLink: null,
    tagsRelation: null,
    tagsLabelField: null,
    showRelation: null,
    showLabelField: null,
  },
  defaults: { artist: '', description: '', trackTag: '' },
  theme: { preset: 'paper', overrides: {}, fontFamily: 'system', logoUrl: null, stationName: '' },
};

const deepMerge = <T extends Record<string, any>>(base: T, patch: any): T => {
  const out: any = { ...base };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof base[key] === 'object' && base[key] !== null) {
      out[key] = deepMerge(base[key], value);
    } else if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
};

const STRING_TYPES = ['string', 'text'];

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  store() {
    return strapi.store({ type: 'plugin', name: PLUGIN_ID });
  },

  /** Full settings object, stored values merged over defaults. */
  async get(): Promise<PluginSettings> {
    const stored = (await this.store().get({ key: 'settings' })) as Partial<PluginSettings> | null;
    return deepMerge(DEFAULT_SETTINGS, stored ?? {});
  },

  /**
   * Which credential fields are locked by plugin config / env vars. The
   * settings page greys those inputs out and says where the value comes from.
   */
  envLocks(): { apiKey: boolean; stationId: boolean; enabled: boolean } {
    const config = strapi.config.get(`plugin::${PLUGIN_ID}`, {}) as Record<string, unknown>;
    return {
      apiKey: !!config.apiKey,
      stationId: !!config.stationId,
      enabled: config.enabled !== undefined && config.enabled !== null,
    };
  },

  /** Effective credentials: plugin config (env-backed) wins over the store. */
  async credentials(): Promise<{ apiKey: string; stationId: string; enabled: boolean }> {
    const config = strapi.config.get(`plugin::${PLUGIN_ID}`, {}) as Record<string, unknown>;
    const stored = (await this.get()).credentials;
    return {
      apiKey: (config.apiKey as string) || stored.apiKey,
      stationId: (config.stationId as string) || stored.stationId,
      enabled:
        config.enabled !== undefined && config.enabled !== null
          ? config.enabled !== false && config.enabled !== 'false'
          : stored.enabled,
    };
  },

  /** Validates a mapping against the live content types. Throws RcHttpError(400). */
  validateMapping(mapping: FieldMap) {
    if (!mapping.contentType) return; // unconfigured is allowed — the uploader just stays off
    const model = strapi.contentTypes[mapping.contentType as keyof typeof strapi.contentTypes];
    if (!model) throw new RcHttpError(400, `Unknown content type "${mapping.contentType}"`);
    const attrs: Record<string, any> = model.attributes ?? {};

    const expect = (field: string | null, kinds: string[], label: string, required = false) => {
      if (!field) {
        if (required) throw new RcHttpError(400, `The ${label} field must be mapped`);
        return;
      }
      const attr = attrs[field];
      if (!attr) {
        throw new RcHttpError(400, `"${field}" (${label}) does not exist on ${mapping.contentType}`);
      }
      if (!kinds.includes(attr.type)) {
        throw new RcHttpError(
          400,
          `"${field}" (${label}) must be a ${kinds.join('/')} field, not ${attr.type}`
        );
      }
    };

    expect(mapping.title, STRING_TYPES, 'title', true);
    expect(mapping.image, ['media'], 'image');
    expect(mapping.broadcastDate, ['date', 'datetime'], 'broadcast date');
    expect(mapping.soundcloudLink, STRING_TYPES, 'SoundCloud link');
    expect(mapping.mixcloudLink, STRING_TYPES, 'Mixcloud link');
    expect(mapping.tagsRelation, ['relation'], 'tags relation');
    expect(mapping.showRelation, ['relation'], 'show relation');

    const expectTargetField = (
      relationField: string | null,
      labelField: string | null,
      label: string
    ) => {
      if (!relationField || !labelField) return;
      const target = attrs[relationField]?.target;
      const targetModel = target
        ? strapi.contentTypes[target as keyof typeof strapi.contentTypes]
        : null;
      const targetAttr: any = targetModel?.attributes?.[labelField as keyof object];
      if (!targetAttr || !STRING_TYPES.includes(targetAttr.type)) {
        throw new RcHttpError(
          400,
          `"${labelField}" (${label}) must be a string field on ${target ?? 'the related type'}`
        );
      }
    };
    expectTargetField(mapping.tagsRelation, mapping.tagsLabelField, 'tag label');
    expectTargetField(mapping.showRelation, mapping.showLabelField, 'show name');
  },

  /** Merge-updates the stored settings. Returns the new effective settings. */
  async update(patch: Partial<PluginSettings>): Promise<PluginSettings> {
    const current = await this.get();
    const next = deepMerge(current, patch ?? {});
    // Theme overrides replace wholesale (deleting an override must stick).
    if (patch?.theme?.overrides) next.theme.overrides = patch.theme.overrides;
    this.validateMapping(next.mapping);
    await this.store().set({ key: 'settings', value: next });
    return next;
  },

  /** Cheap authenticated Radio Cult call to prove the key + station work. */
  async testConnection(): Promise<{ ok: boolean; message: string }> {
    const { apiKey, stationId } = await this.credentials();
    if (!apiKey || !stationId) {
      return { ok: false, message: 'Enter an API key and station ID first' };
    }
    let res: Response;
    try {
      res = await fetch(`https://api.radiocult.fm/api/station/${stationId}/media/track`, {
        headers: { 'x-api-key': apiKey },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error: any) {
      return { ok: false, message: `Could not reach Radio Cult: ${error?.message ?? error}` };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Radio Cult rejected the API key' };
    }
    if (res.status === 404) {
      return { ok: false, message: 'Station not found — check the station ID' };
    }
    if (!res.ok) {
      return { ok: false, message: `Radio Cult responded ${res.status}` };
    }
    return { ok: true, message: 'Connected to Radio Cult ✓' };
  },
});
