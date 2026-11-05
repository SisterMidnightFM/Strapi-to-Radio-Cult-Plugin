/**
 * Radio Cult integration: uploads episode audio as a station track, publishes
 * it onward to Mixcloud/SoundCloud via Radio Cult's own endpoints, keeps the
 * track title in sync with the mapped title field, and pulls the resulting
 * show links back onto the entry once Radio Cult's async transfers finish.
 *
 * Which content type and fields it reads/writes is configured on the plugin
 * settings page (see services/mapping.ts); upload bookkeeping lives in the
 * plugin's own track-record content type (see services/records.ts).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Core } from '@strapi/strapi';
import { embedArtworkMp3 } from './id3';
import { PLUGIN_ID, PLATFORMS, type Platform } from '../utils/plugin';
import { RcHttpError } from '../utils/errors';
import { REQUESTED_AT, type TrackRecord } from './records';
import type { NormalisedEntry } from './mapping';

const RC_BASE = 'https://api.radiocult.fm';
const MAX_TRACK_BYTES = 750 * 1024 * 1024; // Radio Cult's limit
const MAX_PUBLISH_ARTWORK_BYTES = 2 * 1024 * 1024; // SoundCloud's artwork limit
const MAX_EMBED_ARTWORK_BYTES = 10 * 1024 * 1024;
const PUBLISH_RETRY_GUARD_MS = 10 * 60 * 1000;
const STALLED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const TRACK_LIST_CACHE_MS = 20 * 1000;

const RC_URL_FIELD: Record<Platform, 'mixcloudUrl' | 'soundcloudUrl'> = {
  mixcloud: 'mixcloudUrl',
  soundcloud: 'soundcloudUrl',
};

/** Album name for a track: the broadcast month, e.g. "August 2026". */
const albumFor = (broadcastDate: string | null): string =>
  new Date(broadcastDate ?? Date.now()).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });

// Module-level so every consumer (routes, cron, lifecycles) shares them.
let rateLimitedUntil = 0;
let trackListCache: { fetchedAt: number; byId: Map<string, any> } | null = null;

/** Trimmed string or undefined — treats '', null and non-strings as absent. */
const cleanString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

type PlatformState = 'not_published' | 'publishing' | 'linked' | 'stalled';

function platformState(entry: NormalisedEntry, record: TrackRecord | null, platform: Platform) {
  const link = entry.links[platform];
  const requestedAt = record?.[REQUESTED_AT[platform]] ?? null;
  let state: PlatformState = 'not_published';
  if (link) state = 'linked';
  else if (requestedAt) {
    state =
      Date.now() - new Date(requestedAt).getTime() > STALLED_AFTER_MS ? 'stalled' : 'publishing';
  }
  return { state, requestedAt, link: link ?? null };
}

/**
 * Whether we should look for this platform's URL on the Radio Cult track.
 * Covers publishes we requested *and* publishes done by hand in the Radio
 * Cult dashboard (no RequestedAt stamp) — that keeps the link write-back
 * working even when a publish endpoint has to be worked around. Limited to
 * recently uploaded tracks so idle sweeps stay free.
 */
function awaitingLink(
  entry: NormalisedEntry,
  record: TrackRecord | null,
  platform: Platform
): boolean {
  if (entry.links[platform]) return false;
  const { state } = platformState(entry, record, platform);
  if (state === 'publishing') return true;
  if (state !== 'not_published') return false;
  const uploadedAt = record?.uploadedAt;
  return !!uploadedAt && Date.now() - new Date(uploadedAt).getTime() < STALLED_AFTER_MS;
}

export default ({ strapi }: { strapi: Core.Strapi }) => {
  const settings = () => strapi.plugin(PLUGIN_ID).service('settings');
  const mapping = () => strapi.plugin(PLUGIN_ID).service('mapping');
  const records = () => strapi.plugin(PLUGIN_ID).service('records');

  const assertConfigured = async () => {
    const { apiKey, stationId, enabled } = await settings().credentials();
    if (!enabled) {
      throw new RcHttpError(503, 'Radio Cult uploads are switched off in the plugin settings');
    }
    if (!apiKey || !stationId) {
      throw new RcHttpError(
        503,
        'Radio Cult is not configured — set the API key and station ID in Settings → Radio Cult Uploader'
      );
    }
    return { apiKey, stationId };
  };

  const isUsable = async () => {
    const { apiKey, stationId, enabled } = await settings().credentials();
    return enabled && !!apiKey && !!stationId;
  };

  async function rcFetch(
    pathname: string,
    init: RequestInit = {},
    timeoutMs?: number
  ): Promise<Response> {
    const { apiKey, stationId } = await assertConfigured();
    const method = init.method ?? 'GET';
    if (Date.now() < rateLimitedUntil) {
      strapi.log.warn(
        `radiocult api: ${method} ${pathname} skipped — rate limited until ${new Date(rateLimitedUntil).toISOString()}`
      );
      throw new RcHttpError(
        429,
        `Radio Cult rate limit hit — try again after ${new Date(rateLimitedUntil).toLocaleTimeString('en-GB')}`
      );
    }
    let res: Response;
    try {
      res = await fetch(`${RC_BASE}/api/station/${stationId}${pathname}`, {
        ...init,
        headers: { 'x-api-key': apiKey, ...(init.headers ?? {}) },
        signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
      });
    } catch (error: any) {
      strapi.log.error(
        `radiocult api: ${method} ${pathname} network failure: ${error?.stack ?? error}`
      );
      throw new RcHttpError(502, `Could not reach Radio Cult: ${error?.message ?? error}`);
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after')) || 60;
      rateLimitedUntil = Date.now() + retryAfter * 1000;
      strapi.log.warn(
        `radiocult api: ${method} ${pathname} → 429, backing off ${retryAfter}s (until ${new Date(rateLimitedUntil).toISOString()})`
      );
      throw new RcHttpError(
        429,
        `Radio Cult rate limit hit — try again after ${new Date(rateLimitedUntil).toLocaleTimeString('en-GB')}`
      );
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      strapi.log.error(
        `radiocult api: ${method} ${pathname} → ${res.status}: ${body.slice(0, 1000)}`
      );
      if (res.status === 402) {
        // Per Radio Cult's docs, 402 means the station's plan doesn't cover
        // the endpoint (third-party publishing needs Premium/Business or the
        // Connect add-on). In practice their Mixcloud publish endpoint has
        // also been seen answering 402 "Internal server error" regardless of
        // payload while SoundCloud publishing on the same key works — if that
        // happens, publish by hand in the Radio Cult dashboard (Media → the
        // track → Actions → Upload to Mixcloud); the link is still picked up
        // and saved automatically.
        const isMixcloudPublish = pathname.endsWith('/upload/mixcloud');
        throw new RcHttpError(
          402,
          isMixcloudPublish
            ? `Radio Cult refused the Mixcloud publish with 402: ${body.slice(0, 200)}. If your plan covers third-party publishing, this is a known fault on Radio Cult's side — publish this one by hand in the Radio Cult dashboard (Media → the track → Actions → Upload to Mixcloud); the link will still be saved to the entry automatically. Otherwise, third-party publishing needs Radio Cult Premium/Business or the Connect add-on.`
            : `Radio Cult refused with 402: ${body.slice(0, 200)}. Per Radio Cult's docs this means the station's plan doesn't cover this endpoint — third-party publishing needs Premium/Business or the Connect add-on.`
        );
      }
      throw new RcHttpError(
        res.status >= 500 ? 502 : res.status,
        `Radio Cult responded ${res.status}: ${body.slice(0, 300)}`
      );
    }
    strapi.log.debug(`radiocult api: ${method} ${pathname} → ${res.status}`);
    return res;
  }

  /**
   * Picks the image variant that fits maxBytes (preferring the
   * `large`/`medium` formats over the original) and returns its bytes.
   * Strapi stores file sizes in kilobytes.
   */
  async function resolveArtwork(
    image: any,
    maxBytes: number
  ): Promise<{ buffer: Buffer; mime: string; name: string } | null> {
    if (!image?.url) return null;

    const candidates = [image.formats?.large, image.formats?.medium, image].filter(Boolean);
    for (const candidate of candidates) {
      const mime = candidate.mime ?? image.mime;
      if (mime !== 'image/jpeg' && mime !== 'image/png') continue;
      if (candidate.size && candidate.size * 1024 > maxBytes) continue;
      try {
        let buffer: Buffer;
        if (candidate.url.startsWith('http')) {
          const res = await fetch(candidate.url, { signal: AbortSignal.timeout(30_000) });
          if (!res.ok) continue;
          buffer = Buffer.from(await res.arrayBuffer());
        } else {
          const diskPath = path.join(strapi.dirs.static.public, candidate.url);
          try {
            buffer = await fs.promises.readFile(diskPath);
          } catch {
            const serverUrl = strapi.config.get('server.url', 'http://localhost:1337');
            const res = await fetch(`${serverUrl}${candidate.url}`, {
              signal: AbortSignal.timeout(30_000),
            });
            if (!res.ok) continue;
            buffer = Buffer.from(await res.arrayBuffer());
          }
        }
        if (buffer.length > maxBytes) continue;
        return { buffer, mime, name: candidate.name ?? image.name ?? 'artwork' };
      } catch {
        continue;
      }
    }
    return null;
  }

  /**
   * Id of the station's media tag called `name` (matched case-insensitively),
   * creating the tag on Radio Cult if it doesn't exist yet.
   */
  async function resolveTagId(name: string): Promise<string> {
    const res = await rcFetch('/media/tag', { method: 'GET' }, 30_000);
    const body: any = await res.json().catch(() => ({}));
    const tags: any[] = Array.isArray(body?.tags) ? body.tags : [];
    const wanted = name.toLowerCase();
    const existing = tags.find((tag) => cleanString(tag?.name)?.toLowerCase() === wanted);
    if (existing?.id) return existing.id;

    const created = await rcFetch(
      '/media/tag',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      },
      30_000
    );
    const createdBody: any = await created.json().catch(() => ({}));
    const id = createdBody?.tag?.id;
    if (!id) {
      throw new Error(
        `unexpected create-tag response: ${JSON.stringify(createdBody).slice(0, 200)}`
      );
    }
    strapi.log.info(`radiocult: created media tag "${name}" (${id})`);
    return id;
  }

  /**
   * Summary of the entry image for the uploader page: preview URL plus
   * whether a jpeg/png variant small enough for SoundCloud's 2MB limit exists.
   */
  function describeImage(image: any) {
    if (!image?.url) return null;
    const usable = [image.formats?.large, image.formats?.medium, image]
      .filter(Boolean)
      .some((candidate: any) => {
        const mime = candidate.mime ?? image.mime;
        if (mime !== 'image/jpeg' && mime !== 'image/png') return false;
        return !candidate.size || candidate.size * 1024 <= MAX_PUBLISH_ARTWORK_BYTES;
      });
    return {
      name: image.name ?? 'entry image',
      previewUrl: image.formats?.small?.url ?? image.formats?.thumbnail?.url ?? image.url,
      usable,
    };
  }

  return {
    /**
     * Receives the browser upload (a formidable temp file), embeds artwork
     * for mp3s, forwards the file to Radio Cult and stores the returned track
     * id in the plugin's track-record. `meta` carries the (possibly edited)
     * details from the uploader page; anything missing falls back to the
     * entry's own values.
     */
    async uploadTrack({
      documentId,
      file,
      force,
      meta = {},
    }: {
      documentId: string;
      file: any;
      force: boolean;
      meta?: { title?: string; artist?: string; album?: string };
    }) {
      await assertConfigured();
      if (typeof (fs as any).openAsBlob !== 'function') {
        throw new RcHttpError(501, 'Server Node version too old for uploads (needs Node 20+)');
      }
      if (!file?.filepath) {
        throw new RcHttpError(400, 'No audio file received — send it as the "files" field');
      }

      const filename = file.originalFilename ?? 'episode-audio';
      const ext = path.extname(filename).toLowerCase();
      if (ext !== '.mp3' && ext !== '.m4a') {
        throw new RcHttpError(
          400,
          `Radio Cult only accepts .mp3 or .m4a files (got "${ext || 'no extension'}")`
        );
      }
      if (file.size > MAX_TRACK_BYTES) {
        throw new RcHttpError(413, 'File is over Radio Cult’s 750MB limit');
      }

      const map = await mapping().requireMapping();
      const entry = await mapping().loadEntry(documentId);
      const record = await records().find(map.contentType!, documentId);
      if (record?.trackId && !force) {
        throw new RcHttpError(
          409,
          `This entry already has a Radio Cult track (${record.trackId})`
        );
      }

      const defaults = (await settings().get()).defaults;
      const title = cleanString(meta.title) ?? entry.title;
      const artist = cleanString(meta.artist) ?? defaults.artist;
      const album = cleanString(meta.album) ?? albumFor(entry.broadcastDate);
      strapi.log.info(
        `radiocult: uploading "${filename}" (${Math.round(file.size / 1024 / 1024)}MB) for entry ${documentId} — title "${title}", artist "${artist}", album "${album}"${force ? ' (replacing existing track)' : ''}`
      );

      const warnings: string[] = [];
      let uploadPath = file.filepath;
      let embeddedTmpPath: string | null = null;

      if (ext === '.mp3') {
        const artwork = await resolveArtwork(entry.image, MAX_EMBED_ARTWORK_BYTES);
        if (artwork) {
          try {
            embeddedTmpPath = await embedArtworkMp3(file.filepath, {
              title,
              artist,
              album,
              imageBuffer: artwork.buffer,
              imageMime: artwork.mime,
            });
            uploadPath = embeddedTmpPath;
          } catch (error) {
            warnings.push('Could not embed the entry image into the mp3 — uploaded without artwork');
            strapi.log.warn(`radiocult: artwork embed failed for ${documentId}: ${error}`);
          }
        } else {
          warnings.push(
            entry.image
              ? 'Entry image could not be used as artwork (needs to be a jpeg/png under 10MB)'
              : 'No image set on the entry — track uploaded without artwork'
          );
        }
      } else {
        warnings.push('m4a file: artwork cannot be embedded, so the Radio Cult track will have no image');
      }

      // The configured Radio Cult tag is attached once the track exists, via
      // the dedicated tag endpoint — sending `tagIds` with the upload made
      // Radio Cult reject the whole form. A tag problem never blocks the
      // upload itself; it just becomes a warning.
      const trackTag = cleanString(defaults.trackTag);
      let tagId: string | null = null;
      if (trackTag) {
        try {
          tagId = await resolveTagId(trackTag);
        } catch (error) {
          warnings.push(
            `Could not find or create the Radio Cult tag "${trackTag}" — track uploaded without it`
          );
          strapi.log.warn(`radiocult: tag "${trackTag}" lookup failed for ${documentId}: ${error}`);
        }
      }

      try {
        const formData = new FormData();
        const mime = ext === '.mp3' ? 'audio/mpeg' : 'audio/mp4';
        formData.append(
          'stationMedia',
          await (fs as any).openAsBlob(uploadPath, { type: mime }),
          filename
        );
        formData.append('metadata', JSON.stringify({ title, filename, artist, album }));

        // No timeout: large files legitimately take a long time to transfer.
        const res = await rcFetch('/media/track', { method: 'POST', body: formData });
        const body: any = await res.json().catch(() => ({}));
        const trackId = body?.track?.id;
        if (!body?.success || !trackId) {
          throw new RcHttpError(
            502,
            `Unexpected Radio Cult response: ${JSON.stringify(body).slice(0, 300)}`
          );
        }
        try {
          await records().upsert(map.contentType!, documentId, {
            trackId,
            uploadedAt: new Date().toISOString(),
            mixcloudRequestedAt: null,
            soundcloudRequestedAt: null,
          });
        } catch (error) {
          strapi.log.error(
            `radiocult: track ${trackId} uploaded but saving it for entry ${documentId} failed: ${error}`
          );
          throw new RcHttpError(
            500,
            `The track reached Radio Cult (id ${trackId}) but saving the id failed — note the id down, then delete the track in the Radio Cult dashboard and re-upload`
          );
        }

        let tagged = false;
        if (tagId) {
          try {
            await rcFetch(`/media/track/${trackId}/tag/${tagId}`, { method: 'PUT' }, 30_000);
            tagged = true;
          } catch (error) {
            warnings.push(
              `Radio Cult could not add the tag "${trackTag}" to the track — add it in the Radio Cult dashboard`
            );
            strapi.log.warn(
              `radiocult: tag ${tagId} not assigned to track ${trackId} (${documentId}): ${error}`
            );
          }
        }

        strapi.log.info(
          `radiocult: uploaded track ${trackId} for entry ${documentId}${tagged ? ` with tag "${trackTag}"` : ''}`
        );
        return { trackId, warnings };
      } finally {
        if (embeddedTmpPath) await fs.promises.unlink(embeddedTmpPath).catch(() => {});
      }
    },

    /**
     * Asks Radio Cult to publish the entry's track to Mixcloud or SoundCloud.
     * Radio Cult transfers asynchronously; syncLinks picks up the URL later.
     * `meta` carries the (possibly edited) details from the uploader page.
     */
    async publish({
      documentId,
      platform,
      force,
      meta = {},
    }: {
      documentId: string;
      platform: string;
      force: boolean;
      meta?: { title?: string; tags?: unknown; description?: string };
    }) {
      await assertConfigured();
      if (!PLATFORMS.includes(platform as Platform)) {
        throw new RcHttpError(400, `Unknown platform "${platform}"`);
      }
      const target = platform as Platform;

      const map = await mapping().requireMapping();
      const entry = await mapping().loadEntry(documentId);
      const record = await records().find(map.contentType!, documentId);
      const trackId = record?.trackId;
      if (!trackId) throw new RcHttpError(409, 'Upload the entry to Radio Cult first');

      const existingLink = entry.links[target];
      if (existingLink && !force) {
        throw new RcHttpError(409, `Already published — link saved: ${existingLink}`);
      }
      const requestedAt = record?.[REQUESTED_AT[target]];
      if (
        requestedAt &&
        !existingLink &&
        Date.now() - new Date(requestedAt).getTime() < PUBLISH_RETRY_GUARD_MS &&
        !force
      ) {
        throw new RcHttpError(
          409,
          `A ${target} publish was requested less than 10 minutes ago — Radio Cult is probably still transferring`
        );
      }

      const defaults = (await settings().get()).defaults;
      const title = cleanString(meta.title) ?? entry.title;
      const description = cleanString(meta.description) ?? defaults.description;
      const tags: string[] = Array.isArray(meta.tags)
        ? meta.tags.map((tag) => cleanString(tag)).filter((tag): tag is string => !!tag)
        : entry.tags;
      const artwork = await resolveArtwork(entry.image, MAX_PUBLISH_ARTWORK_BYTES);
      strapi.log.info(
        `radiocult: requesting ${target} publish of track ${trackId} (entry ${documentId}) — title "${title}", tags [${tags.join(', ')}], artwork ${artwork ? artwork.name : 'none'}${force ? ', forced' : ''}`
      );

      // Multipart body where every non-file field value is JSON-stringified
      // individually (strings arrive quoted, tags as one JSON array) — this is
      // the encoding shown in Radio Cult's own example code. Note that
      // disableComments/hideStats/hosts are Mixcloud Pro-only and must not be
      // sent to a regular account.
      const json = (value: unknown) => JSON.stringify(value);
      const formData = new FormData();
      if (target === 'mixcloud') {
        formData.append('name', json(title));
        formData.append('tags', json(tags.slice(0, 5))); // Mixcloud max 5
        formData.append('unlisted', json(false)); // required field per RC docs
        formData.append('description', json(description));
        if (artwork) {
          formData.append(
            'artwork',
            new Blob([new Uint8Array(artwork.buffer)], { type: artwork.mime }),
            artwork.name
          );
        }
      } else {
        formData.append('title', json(title));
        formData.append('tags', json(tags));
        formData.append('description', json(description));
        formData.append('sharing', json('public'));
        formData.append('downloadable', 'false');
        formData.append('commentable', 'true');
        formData.append('embeddableBy', json('all'));
        if (artwork) {
          formData.append(
            'artworkData',
            new Blob([new Uint8Array(artwork.buffer)], { type: artwork.mime }),
            artwork.name
          );
        }
      }

      const res = await rcFetch(
        `/media/track/${trackId}/upload/${target}`,
        { method: 'POST', body: formData },
        120_000
      );
      const body: any = await res.json().catch(() => ({}));
      if (body?.success === false) {
        throw new RcHttpError(502, `Radio Cult rejected the ${target} publish request`);
      }

      const now = new Date().toISOString();
      await records().upsert(map.contentType!, documentId, { [REQUESTED_AT[target]]: now });
      strapi.log.info(`radiocult: requested ${target} publish of track ${trackId} (${documentId})`);
      return { requestedAt: now };
    },

    /**
     * Finds entries whose publish was requested but whose link hasn't
     * arrived, fetches Radio Cult's track list ONCE, and writes any links
     * that appeared back onto the mapped fields. Called by the cron sweep,
     * the status endpoint and the "check now" button.
     */
    async syncLinks({
      documentIds,
      bypassCache,
    }: { documentIds?: string[]; bypassCache?: boolean } = {}) {
      if (!(await isUsable())) return { updated: 0, pending: 0 };
      const map = await mapping().mapping();
      if (!map.contentType || !map.title) return { updated: 0, pending: 0 };
      if (!map.soundcloudLink && !map.mixcloudLink) return { updated: 0, pending: 0 };

      const allRecords = await records().findUploaded(map.contentType, documentIds);
      const pending: { record: TrackRecord; entry: NormalisedEntry }[] = [];
      for (const record of allRecords) {
        const raw = await strapi.documents(map.contentType as any).findOne({
          documentId: record.entryDocumentId,
          populate: mapping().populateFor(map),
        });
        if (!raw) continue;
        const entry = mapping().normalise(map, raw);
        if (PLATFORMS.some((p) => awaitingLink(entry, record, p))) pending.push({ record, entry });
      }
      if (pending.length === 0) return { updated: 0, pending: 0 };

      if (
        !trackListCache ||
        bypassCache ||
        Date.now() - trackListCache.fetchedAt > TRACK_LIST_CACHE_MS
      ) {
        const res = await rcFetch('/media/track', { method: 'GET' }, 60_000);
        const body: any = await res.json().catch(() => ({}));
        const tracks: any[] = Array.isArray(body)
          ? body
          : (body.tracks ?? body.results ?? body.data ?? []);
        trackListCache = {
          fetchedAt: Date.now(),
          byId: new Map(tracks.map((track) => [track.id, track])),
        };
      }

      let updated = 0;
      for (const { record, entry } of pending) {
        const track = trackListCache.byId.get(record.trackId!);
        if (!track) continue;
        const links: Partial<Record<Platform, string>> = {};
        for (const platform of PLATFORMS) {
          const url = track[RC_URL_FIELD[platform]];
          if (url && awaitingLink(entry, record, platform)) links[platform] = url;
        }
        const written = await mapping().writeLinks(record.entryDocumentId, links);
        if (written.length > 0) {
          await records().upsert(map.contentType, record.entryDocumentId, {
            lastSyncedAt: new Date().toISOString(),
          });
          updated += 1;
          strapi.log.info(
            `radiocult: saved ${written.join(', ')} for entry ${record.entryDocumentId}`
          );
        }
      }
      return { updated, pending: pending.length };
    },

    /**
     * Per-entry state for the panel and the uploader page. Includes the
     * entry details the uploader page prefills its editable form with.
     */
    async getStatus(documentId: string, { refresh }: { refresh?: boolean } = {}) {
      const map = await mapping().requireMapping();
      let entry = await mapping().loadEntry(documentId);
      let record = await records().find(map.contentType!, documentId);

      let rateLimitMessage: string | null = null;
      const hasPending = PLATFORMS.some((p) => awaitingLink(entry, record, p));
      if (record?.trackId && (hasPending || refresh)) {
        try {
          await this.syncLinks({ documentIds: [documentId], bypassCache: refresh });
          entry = await mapping().loadEntry(documentId);
          record = await records().find(map.contentType!, documentId);
        } catch (error) {
          if (error instanceof RcHttpError && error.status === 429) {
            rateLimitMessage = error.message;
          } else {
            throw error;
          }
        }
      }

      const pluginSettings = await settings().get();
      return {
        enabled: await isUsable(),
        trackId: record?.trackId ?? null,
        uploadedAt: record?.uploadedAt ?? null,
        platforms: {
          mixcloud: platformState(entry, record, 'mixcloud'),
          soundcloud: platformState(entry, record, 'soundcloud'),
        },
        rateLimitMessage,
        // Prefill values for the uploader page's editable form.
        details: {
          title: entry.title,
          // The show this entry belongs to — the uploader page uses it as the
          // browser tab title so several open tabs stay tellable apart.
          showName: entry.showName,
          artist: pluginSettings.defaults.artist,
          album: albumFor(entry.broadcastDate),
          description: pluginSettings.defaults.description,
          genres: entry.tags,
          image: describeImage(entry.image),
        },
      };
    },

    /**
     * Pushes edited title/artist/album to an already-uploaded Radio Cult
     * track (the uploader page's "Save details to Radio Cult" button).
     */
    async updateTrackMetadata({
      documentId,
      meta,
    }: {
      documentId: string;
      meta: { title?: string; artist?: string; album?: string };
    }) {
      const map = await mapping().requireMapping();
      const record = await records().find(map.contentType!, documentId);
      if (!record?.trackId) {
        throw new RcHttpError(409, 'Upload the entry to Radio Cult first');
      }

      const data: Record<string, string> = {};
      if (cleanString(meta.title)) data.title = cleanString(meta.title)!;
      if (cleanString(meta.artist)) data.artist = cleanString(meta.artist)!;
      if (cleanString(meta.album)) data.album = cleanString(meta.album)!;
      if (Object.keys(data).length === 0) {
        throw new RcHttpError(400, 'Nothing to update — title, artist and album are all empty');
      }

      await rcFetch(
        `/media/track/${record.trackId}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data),
        },
        60_000
      );
      strapi.log.info(
        `radiocult: updated track ${record.trackId} details for entry ${documentId} (${Object.keys(data).join(', ')})`
      );
      return { updated: Object.keys(data) };
    },

    /**
     * Lifecycle hook body: pushes a changed title to the Radio Cult track.
     * Only fires when the mapped title field actually changed (beforeUpdate
     * stashes the previous value) — the track title can be customised on the
     * uploader page, and an unrelated save must not overwrite it.
     */
    async maybeSyncTitle(event: any) {
      if (!(await isUsable())) return;
      const map = await mapping().mapping();
      if (!map.contentType || !map.title) return;
      if (event.model?.uid !== map.contentType) return;

      const title = event.params?.data?.[map.title];
      if (typeof title !== 'string' || !title.trim()) return;
      const previousTitle = event.state?.radiocultPreviousTitle;
      if (typeof previousTitle === 'string' && previousTitle === title) return;
      const documentId = event.result?.documentId;
      if (!documentId) return;

      const record = await records().find(map.contentType, documentId);
      if (!record?.trackId) return;

      await rcFetch(
        `/media/track/${record.trackId}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title }),
        },
        60_000
      );
      strapi.log.info(
        `radiocult: synced title of track ${record.trackId} for entry ${documentId}`
      );
    },
  };
};
