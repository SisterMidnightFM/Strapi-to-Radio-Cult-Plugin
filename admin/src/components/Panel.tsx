/**
 * Edit-view side panel: shows where the entry has got to (uploaded /
 * publishing / linked) and opens the uploader page. Only rendered on the
 * content type configured in the plugin settings.
 */

import * as React from 'react';
import { Button, Divider, Flex, Typography } from '@strapi/design-system';

import { PLUGIN_ID } from '../pluginId';
import {
  type PlatformStatus,
  type RcStatus,
  apiError,
  fetchStatus,
  fetchUiConfig,
} from '../api';

/**
 * The side panel is a narrow column, so long unbroken strings (URLs, ids)
 * would otherwise push it wide or spill out of the box.
 */
const WRAP = { overflowWrap: 'anywhere', minWidth: 0 } as const;

/**
 * Display form of a published link: host + path, no scheme and no query
 * string (SoundCloud appends a long utm_* tail), clipped to fit the panel.
 * The full URL still opens on click and shows in the tooltip.
 */
const shortLink = (url: string): string => {
  let text = url;
  try {
    const parsed = new URL(url);
    text = parsed.host.replace(/^www\./, '') + parsed.pathname.replace(/\/$/, '');
  } catch {
    /* not a parseable URL — clip the raw string instead */
  }
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
};

const PlatformLine = ({ label, status }: { label: string; status: PlatformStatus }) => (
  <Flex direction="column" alignItems="stretch" gap={0} style={{ minWidth: 0 }}>
    <Typography variant="sigma" textColor="neutral600">
      {label}
    </Typography>
    {status.state === 'linked' && status.link ? (
      <a
        href={status.link}
        target="_blank"
        rel="noreferrer"
        title={status.link}
        style={{ display: 'block', minWidth: 0 }}
      >
        <Typography variant="pi" textColor="primary600" ellipsis>
          {shortLink(status.link)}
        </Typography>
      </a>
    ) : (
      <Typography
        variant="pi"
        textColor={status.state === 'stalled' ? 'danger600' : 'neutral600'}
        style={WRAP}
      >
        {status.state === 'publishing'
          ? 'Publishing… link is saved automatically'
          : status.state === 'stalled'
            ? 'No link after 7 days — publish again from the uploader'
            : 'Not published'}
      </Typography>
    )}
  </Flex>
);

const PanelContent = ({ documentId }: { documentId: string }) => {
  const uploaderHref = `/admin/plugins/${PLUGIN_ID}/upload/${documentId}`;

  const [status, setStatus] = React.useState<RcStatus | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [checking, setChecking] = React.useState(false);

  const load = React.useCallback(
    async (refresh = false) => {
      try {
        const data = await fetchStatus(documentId, refresh);
        setStatus(data);
        setMessage(data.rateLimitMessage ?? null);
      } catch (error) {
        setMessage(apiError(error));
      }
    },
    [documentId]
  );

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    // content-manager wraps every side panel in a Flex with
    // alignItems="flex-start", so a child sizes to its own content and any
    // long line (or a fullWidth Button) pushes straight out of the panel box.
    // width:100% pins us to the panel instead; minWidth:0 lets text shrink.
    <Flex direction="column" alignItems="stretch" gap={3} style={{ width: '100%', minWidth: 0 }}>
      {!status ? (
        <Typography textColor="neutral600">Loading…</Typography>
      ) : !status.enabled ? (
        <Typography textColor="neutral600" style={WRAP}>
          Radio Cult uploads are switched off — check the plugin settings.
        </Typography>
      ) : (
        <>
          <Typography
            variant="pi"
            textColor={status.trackId ? 'success600' : 'neutral600'}
            style={WRAP}
          >
            {status.trackId
              ? `✓ Uploaded to Radio Cult${
                  status.uploadedAt
                    ? ` on ${new Date(status.uploadedAt).toLocaleDateString('en-GB')}`
                    : ''
                }`
              : 'Not uploaded to Radio Cult yet'}
          </Typography>
          <PlatformLine label="Mixcloud" status={status.platforms.mixcloud} />
          <PlatformLine label="SoundCloud" status={status.platforms.soundcloud} />
          <Divider />
        </>
      )}
      <Button fullWidth onClick={() => window.open(uploaderHref, '_blank', 'noopener')}>
        Open Episode Uploader
      </Button>
      {status?.trackId ? (
        <Button
          variant="tertiary"
          fullWidth
          loading={checking}
          onClick={async () => {
            setChecking(true);
            await load(true);
            setChecking(false);
          }}
        >
          Check for links now
        </Button>
      ) : null}
      <Typography variant="pi" textColor="neutral600" style={WRAP}>
        Mixcloud/SoundCloud links are added to this entry automatically once Radio Cult finishes —
        reload this page to see them in the form fields.
      </Typography>
      {message ? (
        <Typography textColor="danger600" style={WRAP}>
          {message}
        </Typography>
      ) : null}
    </Flex>
  );
};

// content-manager renders the panel title itself (uppercase sigma, no
// wrapping styles we can reach), and "Soundcloud/Mixcloud/Radio Cult" is one
// unbreakable token — browsers offer no line break after "/". The zero-width
// spaces give it somewhere to wrap in the narrow panel; they render as
// nothing.
const PANEL_TITLE = 'Upload to Soundcloud/​Mixcloud/​Radio Cult';

/**
 * The configured content type, cached module-level so the request is made
 * once per admin session rather than once per edit-view mount. `undefined`
 * means "not loaded yet", `null` means "could not be loaded".
 */
let configuredType: string | null | undefined;
let configPromise: Promise<void> | null = null;

const loadConfig = (): Promise<void> => {
  configPromise ??= fetchUiConfig()
    .then(({ contentType }) => {
      configuredType = contentType;
    })
    .catch(() => {
      configuredType = null;
    });
  return configPromise;
};

/**
 * PanelComponent for content-manager's addEditViewSidePanel.
 *
 * content-manager calls this inside a React component (see its
 * DescriptionComponentRenderer), so hooks are allowed here — and they are
 * required: that wrapper is memoised on props, so a panel that returns null
 * while its config loads is never re-rendered when the config arrives. The
 * state update below is what brings the panel back.
 */
export const RadioCultPanel = (props: { model: string; documentId?: string }) => {
  const [resolvedType, setResolvedType] = React.useState<string | null | undefined>(configuredType);

  React.useEffect(() => {
    if (configuredType !== undefined) return; // already cached
    let active = true;
    loadConfig().finally(() => {
      if (active) setResolvedType(configuredType);
    });
    return () => {
      active = false;
    };
  }, []);

  if (resolvedType === undefined) return null;
  if (resolvedType !== props.model) return null;
  if (!props.documentId) {
    return {
      title: PANEL_TITLE,
      content: (
        <Typography textColor="neutral600" style={{ ...WRAP, width: '100%' }}>
          Save the entry first — the uploader button appears here once it's saved.
        </Typography>
      ),
    };
  }
  return {
    title: PANEL_TITLE,
    content: <PanelContent documentId={props.documentId} />,
  };
};
