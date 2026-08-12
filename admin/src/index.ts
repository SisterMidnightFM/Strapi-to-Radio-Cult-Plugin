import { getTranslation } from './utils/getTranslation';
import { PLUGIN_ID } from './pluginId';
import { Initializer } from './components/Initializer';
import { PluginIcon } from './components/PluginIcon';
import { RadioCultPanel } from './components/Panel';

import type { StrapiApp } from '@strapi/strapi/admin';

const plugin: StrapiApp['appPlugins'][string] = {
  register(app) {
    app.addMenuLink({
      to: `plugins/${PLUGIN_ID}`,
      icon: PluginIcon,
      intlLabel: {
        id: `${PLUGIN_ID}.plugin.name`,
        defaultMessage: 'Radio Cult Uploader',
      },
      Component: () => import('./pages/App'),
      permissions: [],
    });

    app.createSettingSection(
      {
        id: PLUGIN_ID,
        intlLabel: {
          id: `${PLUGIN_ID}.settings.section`,
          defaultMessage: 'Radio Cult Uploader',
        },
      },
      [
        {
          intlLabel: {
            id: `${PLUGIN_ID}.settings.link`,
            defaultMessage: 'Configuration',
          },
          id: `${PLUGIN_ID}-settings`,
          to: `radiocult-uploader`,
          Component: () => import('./pages/Settings'),
          permissions: [{ action: `plugin::${PLUGIN_ID}.settings`, subject: null }],
        },
      ]
    );

    app.registerPlugin({
      id: PLUGIN_ID,
      initializer: Initializer,
      isReady: false,
      name: PLUGIN_ID,
    });
  },

  bootstrap(app: any) {
    // The edit-view side panel that links to the uploader page. Registered in
    // bootstrap so the content-manager plugin's APIs are guaranteed ready.
    const contentManager = app.getPlugin('content-manager');
    contentManager?.apis?.addEditViewSidePanel?.([RadioCultPanel]);
  },

  registerTrads({ locales }) {
    return Promise.all(
      locales.map(async (locale) => {
        try {
          const { default: data } = (await import(`./translations/${locale}.json`)) as {
            default: Record<string, string>;
          };

          const newData: Record<string, string> = {};
          const keys = Object.keys(data);

          for (const key of keys) {
            newData[getTranslation(key)] = data[key];
          }

          return { data: newData, locale };
        } catch {
          return { data: {}, locale };
        }
      })
    );
  },
};

export default plugin;
