import { RcHttpError } from '../utils/errors';

type Handler = (ctx: any) => Promise<unknown>;

/**
 * Wraps a handler with error → HTTP response mapping and detailed logging:
 * every failure is logged with method, path, admin user and status; 5xx also
 * get the stack trace.
 */
export const respond = (fn: Handler) => async (ctx: any) => {
  try {
    ctx.body = await fn(ctx);
  } catch (error: any) {
    const status = error instanceof RcHttpError ? error.status : 500;
    const admin = ctx.state?.user?.email ?? ctx.state?.user?.id ?? 'unknown admin';
    const line = `radiocult-uploader ${ctx.method} ${ctx.path} (${admin}) → ${status}: ${error?.message ?? error}`;
    if (status >= 500) strapi.log.error(`${line}\n${error?.stack ?? ''}`);
    else strapi.log.warn(line);
    ctx.status = status;
    ctx.body = { error: error?.message ?? 'Unexpected error' };
  }
};

/** Edited-details fields, from either a multipart or a JSON body. */
export const metaFrom = (body: any) => {
  let tags = body?.tags;
  if (typeof tags === 'string') {
    try {
      tags = JSON.parse(tags);
    } catch {
      tags = tags.split(',');
    }
  }
  return {
    title: body?.title,
    artist: body?.artist,
    album: body?.album,
    description: body?.description,
    tags,
  };
};
