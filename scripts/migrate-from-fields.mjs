/**
 * One-off migration for installs that previously tracked Radio Cult uploads
 * in fields on their own content type (RadioCultTrackId & co): copies that
 * bookkeeping into the plugin's track-record content type.
 *
 * Run from your Strapi app's root (after `npm run build` if the app is
 * TypeScript):
 *
 *   node node_modules/strapi-plugin-radiocult-uploader/scripts/migrate-from-fields.mjs
 *   # or from a checkout: node path/to/scripts/migrate-from-fields.mjs
 *
 * Configuration (env vars, defaults in brackets):
 *   RCU_SOURCE_UID        [api::episode.episode]     content type to read from
 *   RCU_FIELD_TRACK_ID    [RadioCultTrackId]
 *   RCU_FIELD_UPLOADED    [RadioCultUploadedAt]
 *   RCU_FIELD_MIX_REQ     [RadioCultMixcloudRequestedAt]
 *   RCU_FIELD_SOUND_REQ   [RadioCultSoundcloudRequestedAt]
 *   RCU_DRY_RUN           [false]  set to "true" to only print what would happen
 */

// Strapi's ESM build cannot be imported under Node 20+ (@strapi/core pulls in
// lodash/fp as a directory import), so load the CommonJS build instead.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createStrapi, compileStrapi } = require('@strapi/strapi');

const UID = process.env.RCU_SOURCE_UID ?? 'api::episode.episode';
const F_TRACK = process.env.RCU_FIELD_TRACK_ID ?? 'RadioCultTrackId';
const F_UPLOADED = process.env.RCU_FIELD_UPLOADED ?? 'RadioCultUploadedAt';
const F_MIX = process.env.RCU_FIELD_MIX_REQ ?? 'RadioCultMixcloudRequestedAt';
const F_SOUND = process.env.RCU_FIELD_SOUND_REQ ?? 'RadioCultSoundcloudRequestedAt';
const DRY = process.env.RCU_DRY_RUN === 'true';
const RECORD_UID = 'plugin::radiocult-uploader.track-record';

const appContext = await compileStrapi();
const app = await createStrapi(appContext).load();
app.log.level = 'error';

try {
  const rows = await app.db.query(UID).findMany({
    where: { [F_TRACK]: { $notNull: true } },
  });
  console.log(`${rows.length} ${UID} entries with a ${F_TRACK}`);

  let created = 0;
  let skipped = 0;
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.documentId)) continue; // draft+published share a documentId
    seen.add(row.documentId);

    const existing = await app.db.query(RECORD_UID).findOne({
      where: { contentTypeUid: UID, entryDocumentId: row.documentId },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    const data = {
      contentTypeUid: UID,
      entryDocumentId: row.documentId,
      trackId: row[F_TRACK],
      uploadedAt: row[F_UPLOADED] ?? null,
      mixcloudRequestedAt: row[F_MIX] ?? null,
      soundcloudRequestedAt: row[F_SOUND] ?? null,
    };
    if (DRY) {
      console.log('would create', data);
    } else {
      await app.db.query(RECORD_UID).create({ data });
    }
    created += 1;
  }
  console.log(`${DRY ? 'Would create' : 'Created'} ${created} track-records, ${skipped} already existed.`);
  console.log('Done. You can now remove the old RadioCult* fields from your schema.');
} finally {
  await app.destroy();
}
