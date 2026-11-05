/**
 * Thin typed wrappers over the plugin's admin endpoints. All plain requests
 * go through getFetchClient (which handles the admin auth); the one
 * exception is the upload, which needs XMLHttpRequest for progress events
 * and takes the token explicitly (from useAuth).
 */

import { getFetchClient } from '@strapi/strapi/admin';
import { PLUGIN_ID } from './pluginId';
import type { ThemeSettings } from './theme/tokens';

const base = `/${PLUGIN_ID}`;

export type PlatformKey = 'mixcloud' | 'soundcloud';
export const PLATFORMS: PlatformKey[] = ['mixcloud', 'soundcloud'];
export const PLATFORM_LABEL: Record<PlatformKey, string> = {
  mixcloud: 'Mixcloud',
  soundcloud: 'SoundCloud',
};

export interface PlatformStatus {
  state: 'not_published' | 'publishing' | 'linked' | 'stalled';
  requestedAt: string | null;
  link: string | null;
}

export interface RcStatus {
  enabled: boolean;
  trackId: string | null;
  uploadedAt: string | null;
  platforms: Record<PlatformKey, PlatformStatus>;
  rateLimitMessage?: string | null;
  details: {
    title: string;
    showName: string;
    artist: string;
    album: string;
    description: string;
    genres: string[];
    image: { name: string; previewUrl: string; usable: boolean } | null;
  };
}

export interface ContentTypeInfo {
  uid: string;
  displayName: string;
  attributes: {
    name: string;
    type: string;
    target: string | null;
    targetAttributes: string[] | null;
  }[];
}

export interface SettingsPayload {
  credentials: { stationId: string; enabled: boolean; apiKeySet: boolean };
  mapping: Record<string, string | null>;
  defaults: { artist: string; description: string; trackTag: string };
  theme: ThemeSettings;
  envLocks: { apiKey: boolean; stationId: boolean; enabled: boolean };
}

export const apiError = (error: any): string =>
  error?.response?.data?.error ?? error?.message ?? 'Something went wrong';

export const fetchStatus = async (documentId: string, refresh = false): Promise<RcStatus> => {
  const { get } = getFetchClient();
  const { data } = await get(
    `${base}/entries/${documentId}/status${refresh ? '?refresh=true' : ''}`
  );
  return data as RcStatus;
};

export const publishTrack = async (
  documentId: string,
  platform: PlatformKey,
  body: { title: string; tags: string[]; description: string },
  force = false
) => {
  const { post } = getFetchClient();
  const { data } = await post(
    `${base}/entries/${documentId}/publish/${platform}${force ? '?force=true' : ''}`,
    body
  );
  return data;
};

export const saveTrackDetails = async (
  documentId: string,
  meta: { title: string; artist: string; album: string }
) => {
  const { put } = getFetchClient();
  const { data } = await put(`${base}/entries/${documentId}/track`, meta);
  return data;
};

export const fetchUiConfig = async (): Promise<{
  theme: ThemeSettings;
  contentType: string | null;
}> => {
  const { get } = getFetchClient();
  const { data } = await get(`${base}/ui-config`);
  return data as { theme: ThemeSettings; contentType: string | null };
};

export const fetchSettings = async (): Promise<SettingsPayload> => {
  const { get } = getFetchClient();
  const { data } = await get(`${base}/settings`);
  return data as SettingsPayload;
};

export const saveSettings = async (patch: Record<string, unknown>): Promise<SettingsPayload> => {
  const { put } = getFetchClient();
  const { data } = await put(`${base}/settings`, patch);
  return data as SettingsPayload;
};

export const testConnection = async (): Promise<{ ok: boolean; message: string }> => {
  const { post } = getFetchClient();
  const { data } = await post(`${base}/settings/test-connection`, {});
  return data as { ok: boolean; message: string };
};

export const fetchContentTypes = async (): Promise<ContentTypeInfo[]> => {
  const { get } = getFetchClient();
  const { data } = await get(`${base}/content-types`);
  return (data as { contentTypes: ContentTypeInfo[] }).contentTypes;
};

export const fetchDiagnostics = async (): Promise<{
  nodeVersion: string;
  openAsBlob: boolean;
  bodyMaxFileSize: number | null;
  bodyLimitOk: boolean | null;
  cronEnabled: boolean;
}> => {
  const { get } = getFetchClient();
  const { data } = await get(`${base}/diagnostics`);
  return data as Awaited<ReturnType<typeof fetchDiagnostics>>;
};

export interface UploadCallbacks {
  onProgress: (pct: number | null) => void;
  onDone: (body: { trackId?: string; warnings?: string[] }) => void;
  onConflict: (message: string) => void;
  onError: (message: string, status?: number) => void;
  onAbort: () => void;
}

/**
 * Uploads the audio file with progress reporting. Returns the XHR so the
 * caller can abort. `token` comes from useAuth — fetch() has no upload
 * progress events, so this one call is a raw XHR.
 */
export const uploadTrack = (
  documentId: string,
  file: File,
  meta: { title: string; artist: string; album: string },
  force: boolean,
  token: string,
  callbacks: UploadCallbacks
): XMLHttpRequest => {
  const backendURL = (window as any).strapi?.backendURL ?? '';
  const xhr = new XMLHttpRequest();
  xhr.open(
    'POST',
    `${backendURL}${base}/entries/${encodeURIComponent(documentId)}/upload${force ? '?force=true' : ''}`
  );
  xhr.setRequestHeader('Authorization', `Bearer ${token}`);
  xhr.responseType = 'json';
  xhr.timeout = 0; // large files legitimately take a long time

  xhr.upload.onprogress = (ev) => {
    if (ev.lengthComputable) callbacks.onProgress(Math.round((ev.loaded / ev.total) * 100));
  };
  // browser→server done; server→Radio Cult still in flight
  xhr.upload.onload = () => callbacks.onProgress(null);

  xhr.onload = () => {
    const body = (xhr.response ?? {}) as { trackId?: string; warnings?: string[]; error?: string };
    if (xhr.status >= 200 && xhr.status < 300) callbacks.onDone(body);
    else if (xhr.status === 409 && !force) {
      callbacks.onConflict(body.error ?? 'This entry already has a Radio Cult track.');
    } else callbacks.onError(body.error ?? `HTTP ${xhr.status}`, xhr.status);
  };
  xhr.onerror = () => callbacks.onError('Network error — is the server reachable?');
  xhr.ontimeout = () => callbacks.onError('Timed out');
  xhr.onabort = () => callbacks.onAbort();

  const fd = new FormData();
  fd.append('title', meta.title);
  fd.append('artist', meta.artist);
  fd.append('album', meta.album);
  fd.append('files', file, file.name);
  xhr.send(fd);
  return xhr;
};
