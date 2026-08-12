/**
 * Field-mapping layer: every read from and write to the user's episode
 * content type goes through here, translating between the plugin's normalised
 * episode shape and whatever the user's schema actually calls things.
 */

import type { Core } from '@strapi/strapi';
import type { FieldMap } from './settings';
import { PLUGIN_ID, PLATFORMS, type Platform } from '../utils/plugin';
import { RcHttpError } from '../utils/errors';

export interface NormalisedEntry {
  documentId: string;
  title: string;
  image: any | null;
  broadcastDate: string | null;
  tags: string[];
  showName: string;
  links: Record<Platform, string | null>;
  raw: any;
}

const LINK_KEY: Record<Platform, 'soundcloudLink' | 'mixcloudLink'> = {
  soundcloud: 'soundcloudLink',
  mixcloud: 'mixcloudLink',
};

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  settings() {
    return strapi.plugin(PLUGIN_ID).service('settings');
  },

  async mapping(): Promise<FieldMap> {
    return (await this.settings().get()).mapping;
  },

  /** Throws 503 until a content type + title field have been mapped. */
  async requireMapping(): Promise<FieldMap> {
    const mapping = await this.mapping();
    if (!mapping.contentType || !mapping.title) {
      throw new RcHttpError(
        503,
        'The uploader is not set up yet — map your episode content type in Settings → Radio Cult Uploader'
      );
    }
    if (!strapi.contentTypes[mapping.contentType as keyof typeof strapi.contentTypes]) {
      throw new RcHttpError(
        503,
        `The mapped content type "${mapping.contentType}" no longer exists — update the plugin settings`
      );
    }
    return mapping;
  },

  /** Populate object covering every mapped relation/media field. */
  populateFor(mapping: FieldMap): Record<string, true> {
    const populate: Record<string, true> = {};
    for (const field of [mapping.image, mapping.tagsRelation, mapping.showRelation]) {
      if (field) populate[field] = true;
    }
    return populate;
  },

  normalise(mapping: FieldMap, entry: any): NormalisedEntry {
    const tagsRaw = mapping.tagsRelation ? entry[mapping.tagsRelation] : null;
    const tagEntries = Array.isArray(tagsRaw) ? tagsRaw : tagsRaw ? [tagsRaw] : [];
    const tags = mapping.tagsLabelField
      ? tagEntries.map((tag: any) => tag?.[mapping.tagsLabelField!]).filter(Boolean)
      : [];
    const showRaw = mapping.showRelation ? entry[mapping.showRelation] : null;
    const show = Array.isArray(showRaw) ? showRaw[0] : showRaw;
    return {
      documentId: entry.documentId,
      title: (mapping.title && entry[mapping.title]) || '',
      image: (mapping.image && entry[mapping.image]) || null,
      broadcastDate: (mapping.broadcastDate && entry[mapping.broadcastDate]) || null,
      tags,
      showName: (mapping.showLabelField && show?.[mapping.showLabelField]) || '',
      links: {
        soundcloud: (mapping.soundcloudLink && entry[mapping.soundcloudLink]) || null,
        mixcloud: (mapping.mixcloudLink && entry[mapping.mixcloudLink]) || null,
      },
      raw: entry,
    };
  },

  /** Loads one mapped entry (with relations populated) or throws 404. */
  async loadEntry(documentId: string): Promise<NormalisedEntry> {
    const mapping = await this.requireMapping();
    const entry = await strapi.documents(mapping.contentType as any).findOne({
      documentId,
      populate: this.populateFor(mapping),
    });
    if (!entry) throw new RcHttpError(404, 'Entry not found');
    return this.normalise(mapping, entry);
  },

  /**
   * Writes platform links back onto the user's entry. Only the mapped link
   * fields are touched. Uses the db layer (like the pre-plugin code) so the
   * write lands directly on the stored row without a draft/publish cycle.
   */
  async writeLinks(documentId: string, links: Partial<Record<Platform, string>>): Promise<string[]> {
    const mapping = await this.requireMapping();
    const data: Record<string, string> = {};
    for (const platform of PLATFORMS) {
      const url = links[platform];
      const field = mapping[LINK_KEY[platform]];
      if (url && field) data[field] = url;
    }
    if (Object.keys(data).length === 0) return [];
    await strapi.db.query(mapping.contentType as any).update({ where: { documentId }, data });
    return Object.keys(data);
  },

  /**
   * Content types + attributes for the settings page's mapping selects.
   * Only user-created (api::) types; attributes reduced to what the UI needs.
   */
  listContentTypes() {
    return Object.entries(strapi.contentTypes)
      .filter(([uid]) => uid.startsWith('api::'))
      .map(([uid, model]: [string, any]) => ({
        uid,
        displayName: model.info?.displayName ?? uid,
        attributes: Object.entries(model.attributes ?? {}).map(([name, attr]: [string, any]) => ({
          name,
          type: attr.type,
          target: attr.target ?? null,
          targetAttributes:
            attr.type === 'relation' && attr.target
              ? Object.entries(
                  (strapi.contentTypes[attr.target as keyof typeof strapi.contentTypes] as any)
                    ?.attributes ?? {}
                )
                  .filter(([, targetAttr]: [string, any]) =>
                    ['string', 'text'].includes(targetAttr.type)
                  )
                  .map(([targetName]) => targetName)
              : null,
        })),
      }));
  },
});
