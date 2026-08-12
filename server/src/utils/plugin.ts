export const PLUGIN_ID = 'radiocult-uploader';
export const TRACK_RECORD_UID = 'plugin::radiocult-uploader.track-record' as const;

export const PLATFORMS = ['mixcloud', 'soundcloud'] as const;
export type Platform = (typeof PLATFORMS)[number];
