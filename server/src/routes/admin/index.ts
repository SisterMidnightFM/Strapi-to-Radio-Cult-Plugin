/**
 * Admin-typed routes: Strapi requires a valid admin session (Bearer JWT) on
 * every call, and plugin routes are mounted under /radiocult-uploader.
 * Settings routes additionally require the plugin's settings permission.
 */

const settingsPolicy = [
  {
    name: 'admin::hasPermissions',
    config: { actions: ['plugin::radiocult-uploader.settings'] },
  },
];

export default {
  type: 'admin',
  routes: [
    {
      method: 'POST',
      path: '/entries/:documentId/upload',
      handler: 'uploader.upload',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/entries/:documentId/publish/:platform',
      handler: 'uploader.publish',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/entries/:documentId/track',
      handler: 'uploader.updateTrack',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/entries/:documentId/status',
      handler: 'uploader.status',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/settings',
      handler: 'settings.get',
      config: { policies: settingsPolicy },
    },
    {
      method: 'PUT',
      path: '/settings',
      handler: 'settings.update',
      config: { policies: settingsPolicy },
    },
    {
      method: 'POST',
      path: '/settings/test-connection',
      handler: 'settings.testConnection',
      config: { policies: settingsPolicy },
    },
    {
      method: 'GET',
      path: '/content-types',
      handler: 'settings.contentTypes',
      config: { policies: settingsPolicy },
    },
    {
      method: 'GET',
      path: '/diagnostics',
      handler: 'settings.diagnostics',
      config: { policies: settingsPolicy },
    },
    {
      method: 'GET',
      path: '/ui-config',
      handler: 'settings.uiConfig',
      config: { policies: [] },
    },
  ],
};
