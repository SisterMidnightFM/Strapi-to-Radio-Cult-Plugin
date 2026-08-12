import type { Core } from '@strapi/strapi';
import { PLUGIN_ID } from './utils/plugin';

const LINK_SYNC_RULE = '*/10 * * * *';

const bootstrap = async ({ strapi }: { strapi: Core.Strapi }) => {
  const plugin = () => strapi.plugin(PLUGIN_ID);

  // RBAC action for the settings page/routes. Uploader routes only need a
  // valid admin session; settings (credentials!) need this permission.
  await strapi.admin.services.permission.actionProvider.registerMany([
    {
      section: 'plugins',
      displayName: 'Access the Radio Cult Uploader settings',
      uid: 'settings',
      pluginName: PLUGIN_ID,
    },
  ]);

  // Sweep for finished Mixcloud/SoundCloud transfers and write the links
  // back onto the mapped entries. syncLinks itself no-ops when the plugin
  // is unconfigured or disabled, so settings changes need no re-registration.
  strapi.cron.add({
    'radiocult-uploader.link-sync': {
      options: { rule: LINK_SYNC_RULE },
      task: async () => {
        try {
          const { updated, pending } = await plugin().service('radiocult').syncLinks();
          if (pending > 0) {
            strapi.log.info(
              `radiocult-uploader link sync: ${updated} updated, ${pending} pending`
            );
          }
        } catch (error) {
          strapi.log.warn(`radiocult-uploader link sync failed: ${error}`);
        }
      },
    },
  });

  // Keep the Radio Cult track title in sync with the mapped title field.
  // The callback form (no model filter) survives the user changing the
  // mapped content type in settings without resubscribing.
  strapi.db.lifecycles.subscribe(async (event: any) => {
    try {
      if (event.action !== 'beforeUpdate' && event.action !== 'afterUpdate') return;
      const mapping = await plugin().service('mapping').mapping();
      if (!mapping.contentType || !mapping.title) return;
      if (event.model?.uid !== mapping.contentType) return;

      if (event.action === 'beforeUpdate') {
        // Stash the previous title so afterUpdate only syncs real changes.
        if (typeof event.params?.data?.[mapping.title] !== 'string') return;
        const row = await strapi.db
          .query(mapping.contentType)
          .findOne({ where: event.params.where });
        event.state.radiocultPreviousTitle = row?.[mapping.title] ?? null;
      }

      if (event.action === 'afterUpdate') {
        await plugin().service('radiocult').maybeSyncTitle(event);
      }
    } catch (error) {
      // A failed title sync must never break the user's own save.
      strapi.log.warn(`radiocult-uploader title sync failed: ${error}`);
    }
  });
};

export default bootstrap;
