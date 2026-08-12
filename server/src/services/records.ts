/**
 * Bookkeeping for uploaded tracks. The plugin never injects fields into the
 * user's content types — upload state lives in the plugin's own (hidden)
 * track-record content type, keyed by (contentTypeUid, entryDocumentId).
 */

import type { Core } from '@strapi/strapi';
import { TRACK_RECORD_UID, type Platform } from '../utils/plugin';

export interface TrackRecord {
  id: number;
  documentId: string;
  contentTypeUid: string;
  entryDocumentId: string;
  trackId: string | null;
  uploadedAt: string | null;
  mixcloudRequestedAt: string | null;
  soundcloudRequestedAt: string | null;
  lastSyncedAt: string | null;
}

export const REQUESTED_AT: Record<Platform, 'mixcloudRequestedAt' | 'soundcloudRequestedAt'> = {
  mixcloud: 'mixcloudRequestedAt',
  soundcloud: 'soundcloudRequestedAt',
};

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  /** The record for one entry, or null. */
  async find(contentTypeUid: string, entryDocumentId: string): Promise<TrackRecord | null> {
    return (await strapi.db
      .query(TRACK_RECORD_UID)
      .findOne({ where: { contentTypeUid, entryDocumentId } })) as TrackRecord | null;
  },

  /** Creates or updates the record for one entry (service-level uniqueness). */
  async upsert(
    contentTypeUid: string,
    entryDocumentId: string,
    data: Partial<TrackRecord>
  ): Promise<TrackRecord> {
    const existing = await this.find(contentTypeUid, entryDocumentId);
    if (existing) {
      return (await strapi.db
        .query(TRACK_RECORD_UID)
        .update({ where: { id: existing.id }, data })) as TrackRecord;
    }
    return (await strapi.db
      .query(TRACK_RECORD_UID)
      .create({ data: { contentTypeUid, entryDocumentId, ...data } })) as TrackRecord;
  },

  /** All records with an uploaded track for the given content type. */
  async findUploaded(contentTypeUid: string, entryDocumentIds?: string[]): Promise<TrackRecord[]> {
    return (await strapi.db.query(TRACK_RECORD_UID).findMany({
      where: {
        contentTypeUid,
        trackId: { $notNull: true },
        ...(entryDocumentIds ? { entryDocumentId: { $in: entryDocumentIds } } : {}),
      },
    })) as TrackRecord[];
  },
});
