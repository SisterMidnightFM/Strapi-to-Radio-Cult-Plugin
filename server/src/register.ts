import fs from 'node:fs';
import type { Core } from '@strapi/strapi';

const register = ({ strapi }: { strapi: Core.Strapi }) => {
  // Uploads stream files to Radio Cult with fs.openAsBlob (Node 20+).
  if (typeof (fs as any).openAsBlob !== 'function') {
    strapi.log.warn(
      'radiocult-uploader: this Node version has no fs.openAsBlob — uploads need Node 20 or newer'
    );
  }
};

export default register;
