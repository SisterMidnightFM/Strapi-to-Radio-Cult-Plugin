import type { Core } from '@strapi/strapi';
import { PLUGIN_ID } from '../utils/plugin';
import { respond, metaFrom } from './utils';

export default ({ strapi }: { strapi: Core.Strapi }) => {
  const service = () => strapi.plugin(PLUGIN_ID).service('radiocult');

  return {
    upload: respond(async (ctx) => {
      const filesField = ctx.request.files?.files;
      const file = Array.isArray(filesField) ? filesField[0] : filesField;
      return service().uploadTrack({
        documentId: ctx.params.documentId,
        file,
        force: ctx.query.force === 'true',
        meta: metaFrom(ctx.request.body),
      });
    }),

    publish: respond(async (ctx) =>
      service().publish({
        documentId: ctx.params.documentId,
        platform: ctx.params.platform,
        force: ctx.query.force === 'true',
        meta: metaFrom(ctx.request.body),
      })
    ),

    updateTrack: respond(async (ctx) =>
      service().updateTrackMetadata({
        documentId: ctx.params.documentId,
        meta: metaFrom(ctx.request.body),
      })
    ),

    status: respond(async (ctx) =>
      service().getStatus(ctx.params.documentId, { refresh: ctx.query.refresh === 'true' })
    ),
  };
};
