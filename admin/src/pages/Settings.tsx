/**
 * Plugin settings page: Radio Cult credentials, content-type field mapping,
 * publish defaults, uploader theme (preset + font + colour overrides + logo) and
 * environment diagnostics.
 */

import * as React from 'react';
import {
  Box,
  Button,
  Field,
  Flex,
  Grid,
  Main,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Textarea,
  Toggle,
  Typography,
} from '@strapi/design-system';

import {
  type ContentTypeInfo,
  type SettingsPayload,
  apiError,
  fetchContentTypes,
  fetchDiagnostics,
  fetchSettings,
  saveSettings,
  testConnection,
} from '../api';
import {
  EDITABLE_TOKENS,
  FONTS,
  PRESETS,
  googleFontHref,
  pickEditableOverrides,
  resolveFont,
  resolveTokens,
  tokensToCssVars,
  useGoogleFont,
} from '../theme/tokens';

type Diagnostics = Awaited<ReturnType<typeof fetchDiagnostics>>;

const MAPPING_FIELDS: {
  key: string;
  label: string;
  hint: string;
  types: string[];
  required?: boolean;
}[] = [
  { key: 'title', label: 'Title', hint: 'Track title on Radio Cult', types: ['string', 'text'], required: true },
  { key: 'image', label: 'Artwork image', hint: 'Embedded in mp3s and sent to Mixcloud/SoundCloud', types: ['media'] },
  { key: 'broadcastDate', label: 'Broadcast date', hint: 'Used for the default album name ("August 2026")', types: ['date', 'datetime'] },
  { key: 'soundcloudLink', label: 'SoundCloud link', hint: 'The published SoundCloud URL is written here', types: ['string', 'text'] },
  { key: 'mixcloudLink', label: 'Mixcloud link', hint: 'The published Mixcloud URL is written here', types: ['string', 'text'] },
  { key: 'tagsRelation', label: 'Tags / genres relation', hint: 'Relation whose entries become publish tags', types: ['relation'] },
  { key: 'showRelation', label: 'Show relation', hint: 'Optional — used for the uploader tab title', types: ['relation'] },
];

const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

/** Colour swatch + hex box. Every editable token is a hex colour, so the
 *  swatch is always a real <input type="color"> picker. */
const ColorField = ({
  label,
  hint,
  value,
  overridden,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  overridden: boolean;
  onChange: (value: string) => void;
}) => (
  <Flex gap={2} alignItems="center">
    <input
      type="color"
      aria-label={label}
      value={isHex(value) ? value : '#000000'}
      style={{
        width: 34,
        height: 34,
        flex: 'none',
        padding: 0,
        border: '1px solid rgba(0,0,0,.2)',
        borderRadius: 6,
        background: 'none',
        cursor: 'pointer',
      }}
      onChange={(e) => onChange(e.target.value)}
    />
    <Box style={{ minWidth: 0, flex: 1 }}>
      <Typography variant="pi" fontWeight={overridden ? 'bold' : undefined} ellipsis title={hint}>
        {label}
      </Typography>
      <input
        type="text"
        aria-label={`${label} hex value`}
        value={value}
        style={{
          width: '100%',
          fontSize: 11,
          fontFamily: 'monospace',
          border: '1px solid rgba(0,0,0,.15)',
          borderRadius: 4,
          padding: '2px 6px',
        }}
        onChange={(e) => onChange(e.target.value)}
      />
    </Box>
  </Flex>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Box background="neutral0" hasRadius shadow="filterShadow" padding={6} marginBottom={6}>
    <Typography variant="delta" tag="h2">
      {title}
    </Typography>
    <Box paddingTop={4}>{children}</Box>
  </Box>
);

const Settings = () => {
  const [settings, setSettings] = React.useState<SettingsPayload | null>(null);
  const [contentTypes, setContentTypes] = React.useState<ContentTypeInfo[]>([]);
  const [diagnostics, setDiagnostics] = React.useState<Diagnostics | null>(null);
  const [apiKeyInput, setApiKeyInput] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  useGoogleFont(googleFontHref(resolveFont(settings?.theme)));

  React.useEffect(() => {
    Promise.all([fetchSettings(), fetchContentTypes(), fetchDiagnostics()])
      .then(([s, cts, diag]) => {
        setSettings(s);
        setContentTypes(cts);
        setDiagnostics(diag);
      })
      .catch((error) => setLoadError(apiError(error)));
  }, []);

  if (loadError) {
    return (
      <Main padding={8}>
        <Typography textColor="danger600">{loadError}</Typography>
      </Main>
    );
  }
  if (!settings) {
    return (
      <Main padding={8}>
        <Typography textColor="neutral600">Loading…</Typography>
      </Main>
    );
  }

  const selectedType = contentTypes.find((ct) => ct.uid === settings.mapping.contentType);

  const patch = (path: string, value: unknown) => {
    setDirty(true);
    setSettings((current) => {
      if (!current) return current;
      const next: any = structuredClone(current);
      const keys = path.split('.');
      let obj = next;
      for (const key of keys.slice(0, -1)) obj = obj[key];
      obj[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const setMappingType = (uid: string) => {
    setDirty(true);
    const ct = contentTypes.find((c) => c.uid === uid);
    // Auto-match fields by name/type so most users never map by hand.
    const auto = (kinds: string[], nameHints: RegExp): string | null => {
      const byName = ct?.attributes.find((a) => kinds.includes(a.type) && nameHints.test(a.name));
      return byName?.name ?? null;
    };
    setSettings((current) =>
      current
        ? {
            ...current,
            mapping: {
              contentType: uid,
              title: auto(['string', 'text'], /title|name/i),
              image: auto(['media'], /image|artwork|cover|photo/i) ?? auto(['media'], /./),
              broadcastDate: auto(['date', 'datetime'], /broadcast|date|air/i),
              soundcloudLink: auto(['string', 'text'], /soundcloud/i),
              mixcloudLink: auto(['string', 'text'], /mixcloud/i),
              tagsRelation: auto(['relation'], /tag|genre/i),
              tagsLabelField: null,
              showRelation: auto(['relation'], /show|series|program/i),
              showLabelField: null,
            },
          }
        : current
    );
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const payload: any = {
        credentials: {
          stationId: settings.credentials.stationId,
          enabled: settings.credentials.enabled,
          ...(apiKeyInput ? { apiKey: apiKeyInput } : {}),
        },
        mapping: settings.mapping,
        defaults: settings.defaults,
        theme: { ...settings.theme, overrides: pickEditableOverrides(settings.theme.overrides) },
      };
      const next = await saveSettings(payload);
      setSettings(next);
      setApiKeyInput('');
      setDirty(false);
      setMessage({ ok: true, text: 'Settings saved' });
    } catch (error) {
      setMessage({ ok: false, text: apiError(error) });
    } finally {
      setSaving(false);
    }
  };

  /**
   * The test runs against the *saved* credentials, so a failure right after
   * editing the key or station ID usually just means the changes were never
   * saved — say so rather than leaving the user to guess.
   */
  const runTest = async () => {
    setTesting(true);
    setMessage(null);
    setTestResult(null);
    try {
      const result = await testConnection();
      setTestResult({ ok: result.ok, text: result.message });
    } catch (error) {
      setTestResult({ ok: false, text: apiError(error) });
    } finally {
      setTesting(false);
    }
  };

  const unsavedChanges = dirty || apiKeyInput !== '';

  const targetAttributesFor = (relationKey: string): string[] => {
    const relationField = settings.mapping[relationKey];
    const attr = selectedType?.attributes.find((a) => a.name === relationField);
    return attr?.targetAttributes ?? [];
  };

  const effectiveTokens = resolveTokens(settings.theme);
  const previewVars = tokensToCssVars(effectiveTokens) as React.CSSProperties;

  return (
    <Main padding={8} style={{ maxWidth: 960 }}>
      <Flex justifyContent="space-between" alignItems="flex-start" paddingBottom={6}>
        <Box>
          <Typography variant="alpha" tag="h1">
            Radio Cult Uploader
          </Typography>
          <Typography variant="epsilon" textColor="neutral600">
            Credentials, field mapping and uploader theme
          </Typography>
        </Box>
        <Button onClick={save} loading={saving} size="L">
          Save
        </Button>
      </Flex>

      {message ? (
        <Box paddingBottom={4}>
          <Typography textColor={message.ok ? 'success600' : 'danger600'} fontWeight="semiBold">
            {message.text}
          </Typography>
        </Box>
      ) : null}

      <Section title="Radio Cult credentials">
        <Grid.Root gap={4}>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root
              hint={
                settings.envLocks.apiKey
                  ? 'Set by RADIOCULT_API_KEY — the environment value wins'
                  : settings.credentials.apiKeySet
                    ? 'A key is stored — leave blank to keep it'
                    : 'From your Radio Cult station dashboard'
              }
            >
              <Field.Label>API key</Field.Label>
              <TextInput
                type="password"
                placeholder={settings.credentials.apiKeySet ? '••••••••••••' : ''}
                value={apiKeyInput}
                disabled={settings.envLocks.apiKey}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setApiKeyInput(e.target.value)}
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root
              hint={
                settings.envLocks.stationId
                  ? 'Set by RADIOCULT_STATION_ID — the environment value wins'
                  : 'Your station’s ID on Radio Cult'
              }
            >
              <Field.Label>Station ID</Field.Label>
              <TextInput
                value={settings.credentials.stationId}
                disabled={settings.envLocks.stationId}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('credentials.stationId', e.target.value)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root
              hint={
                settings.envLocks.enabled
                  ? 'Set by RADIOCULT_ENABLED — the environment value wins'
                  : 'Turn the whole integration on or off'
              }
            >
              <Field.Label>Enabled</Field.Label>
              <Toggle
                onLabel="On"
                offLabel="Off"
                checked={settings.credentials.enabled}
                disabled={settings.envLocks.enabled}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('credentials.enabled', e.target.checked)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={6} s={12} direction="column" alignItems="flex-start" justifyContent="flex-end">
            {/* button first, result label to its right */}
            <Flex gap={3} alignItems="center" wrap="wrap">
              <Button variant="secondary" onClick={runTest} loading={testing}>
                Test connection
              </Button>
              {testResult ? (
                <Typography
                  textColor={testResult.ok ? 'success600' : 'danger600'}
                  fontWeight="semiBold"
                >
                  {testResult.text}
                </Typography>
              ) : null}
            </Flex>
            {testResult && !testResult.ok ? (
              <Box paddingTop={2}>
                <Typography variant="pi" textColor="neutral600">
                  {unsavedChanges
                    ? 'You have unsaved changes — the test uses the saved API key and station ID, so hit Save first, then test again.'
                    : 'The test uses the saved API key and station ID. If you have just changed them, save your settings before testing again.'}
                </Typography>
              </Box>
            ) : null}
          </Grid.Item>
        </Grid.Root>
      </Section>

      <Section title="Field mapping">
        <Box paddingBottom={4}>
          <Typography textColor="neutral600">
            Tell the uploader which content type holds your episodes and which fields to use.
            Fields are auto-matched when you pick a content type — check them before saving.
          </Typography>
        </Box>
        <Grid.Root gap={4}>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root required>
              <Field.Label>Episode content type</Field.Label>
              <SingleSelect
                value={settings.mapping.contentType ?? ''}
                onChange={(value: string | number) => setMappingType(String(value))}
                placeholder="Pick a content type"
              >
                {contentTypes.map((ct) => (
                  <SingleSelectOption key={ct.uid} value={ct.uid}>
                    {ct.displayName}
                  </SingleSelectOption>
                ))}
              </SingleSelect>
            </Field.Root>
          </Grid.Item>
          {selectedType
            ? MAPPING_FIELDS.map((field) => (
                <Grid.Item key={field.key} col={6} s={12} direction="column" alignItems="stretch">
                  <Field.Root hint={field.hint} required={field.required}>
                    <Field.Label>{field.label}</Field.Label>
                    <SingleSelect
                      value={settings.mapping[field.key] ?? ''}
                      onChange={(value: string | number) =>
                        patch(`mapping.${field.key}`, value === '' ? null : String(value))
                      }
                      placeholder="—"
                    >
                      <SingleSelectOption value="">— not used —</SingleSelectOption>
                      {selectedType.attributes
                        .filter((a) => field.types.includes(a.type))
                        .map((a) => (
                          <SingleSelectOption key={a.name} value={a.name}>
                            {a.name}
                          </SingleSelectOption>
                        ))}
                    </SingleSelect>
                    <Field.Hint />
                  </Field.Root>
                </Grid.Item>
              ))
            : null}
          {selectedType && settings.mapping.tagsRelation ? (
            <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
              <Field.Root hint="Which field on the tag entries holds the tag text">
                <Field.Label>Tag label field</Field.Label>
                <SingleSelect
                  value={settings.mapping.tagsLabelField ?? ''}
                  onChange={(value: string | number) =>
                    patch('mapping.tagsLabelField', value === '' ? null : String(value))
                  }
                  placeholder="—"
                >
                  {targetAttributesFor('tagsRelation').map((name) => (
                    <SingleSelectOption key={name} value={name}>
                      {name}
                    </SingleSelectOption>
                  ))}
                </SingleSelect>
                <Field.Hint />
              </Field.Root>
            </Grid.Item>
          ) : null}
          {selectedType && settings.mapping.showRelation ? (
            <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
              <Field.Root hint="Which field on the show holds its name">
                <Field.Label>Show name field</Field.Label>
                <SingleSelect
                  value={settings.mapping.showLabelField ?? ''}
                  onChange={(value: string | number) =>
                    patch('mapping.showLabelField', value === '' ? null : String(value))
                  }
                  placeholder="—"
                >
                  {targetAttributesFor('showRelation').map((name) => (
                    <SingleSelectOption key={name} value={name}>
                      {name}
                    </SingleSelectOption>
                  ))}
                </SingleSelect>
                <Field.Hint />
              </Field.Root>
            </Grid.Item>
          ) : null}
        </Grid.Root>
      </Section>

      <Section title="Publish defaults">
        <Grid.Root gap={4}>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root hint="Default track artist (e.g. your station name)">
              <Field.Label>Artist</Field.Label>
              <TextInput
                value={settings.defaults.artist}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('defaults.artist', e.target.value)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
            <Field.Root hint="Added to every track uploaded to Radio Cult, and created there if missing. Not sent to Mixcloud / SoundCloud. Leave blank for none.">
              <Field.Label>Radio Cult tag</Field.Label>
              <TextInput
                value={settings.defaults.trackTag}
                placeholder="show"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('defaults.trackTag', e.target.value)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={12} direction="column" alignItems="stretch">
            <Field.Root hint="Default description for Mixcloud / SoundCloud publishes">
              <Field.Label>Description</Field.Label>
              <Textarea
                value={settings.defaults.description}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  patch('defaults.description', e.target.value)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
        </Grid.Root>
      </Section>

      <Section title="Uploader theme">
        <Grid.Root gap={4}>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
            <Field.Root>
              <Field.Label>Preset</Field.Label>
              <SingleSelect
                value={settings.theme.preset}
                onChange={(value: string | number) => {
                  patch('theme.preset', String(value));
                  patch('theme.overrides', {});
                }}
              >
                {Object.entries(PRESETS).map(([key, preset]) => (
                  <SingleSelectOption key={key} value={key}>
                    {preset.label}
                  </SingleSelectOption>
                ))}
              </SingleSelect>
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
            <Field.Root hint="Google Fonts are loaded on the uploader page as needed">
              <Field.Label>Font</Field.Label>
              <SingleSelect
                value={settings.theme.fontFamily ?? 'system'}
                onChange={(value: string | number) => patch('theme.fontFamily', String(value))}
              >
                {Object.entries(FONTS).map(([key, font]) => (
                  <SingleSelectOption key={key} value={key}>
                    {font.label}
                  </SingleSelectOption>
                ))}
              </SingleSelect>
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
            <Field.Root hint="Shown under the page heading and in the tab">
              <Field.Label>Station name</Field.Label>
              <TextInput
                value={settings.theme.stationName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('theme.stationName', e.target.value)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
          <Grid.Item col={4} s={12} direction="column" alignItems="stretch">
            <Field.Root hint="Upload it in the Media Library, then paste its URL here">
              <Field.Label>Logo URL</Field.Label>
              <TextInput
                value={settings.theme.logoUrl ?? ''}
                placeholder="/uploads/logo.svg"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patch('theme.logoUrl', e.target.value || null)
                }
              />
              <Field.Hint />
            </Field.Root>
          </Grid.Item>
        </Grid.Root>

        <Box paddingTop={4}>
          <Typography variant="sigma" textColor="neutral600">
            Colours
          </Typography>
          <Box paddingTop={1} paddingBottom={2}>
            <Typography variant="pi" textColor="neutral600">
              Tweak the handful of colours the uploader is built from — everything else (cards,
              borders, shadows, status colours) follows the preset.
            </Typography>
          </Box>
          <Box paddingTop={2}>
            <Grid.Root gap={3}>
              {EDITABLE_TOKENS.map(({ key, label, hint }) => (
                <Grid.Item key={key} col={4} s={6} direction="column" alignItems="stretch">
                  <ColorField
                    label={label}
                    hint={hint}
                    value={effectiveTokens[key]}
                    overridden={settings.theme.overrides?.[key] !== undefined}
                    onChange={(value) =>
                      patch('theme.overrides', {
                        ...pickEditableOverrides(settings.theme.overrides),
                        [key]: value,
                      })
                    }
                  />
                </Grid.Item>
              ))}
            </Grid.Root>
          </Box>
          <Box paddingTop={3}>
            <Button variant="tertiary" onClick={() => patch('theme.overrides', {})}>
              Reset colours to preset
            </Button>
          </Box>
        </Box>

        {/* live preview */}
        <Box paddingTop={6}>
          <Typography variant="sigma" textColor="neutral600">
            Preview
          </Typography>
          <div
            style={{
              ...previewVars,
              marginTop: 8,
              borderRadius: 12,
              padding: 24,
              fontFamily: resolveFont(settings.theme).stack,
              background: `linear-gradient(160deg, ${effectiveTokens.pageBg}, ${effectiveTokens.pageBgDeep})`,
              color: effectiveTokens.text,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
              {settings.theme.logoUrl ? (
                <img src={settings.theme.logoUrl} alt="logo" style={{ width: 44, height: 44 }} />
              ) : (
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    border: `3px solid ${effectiveTokens.text}`,
                  }}
                />
              )}
              <div>
                <div style={{ fontWeight: 800, fontSize: 18 }}>Episode Uploader</div>
                <div style={{ fontSize: 12, color: effectiveTokens.textDim }}>
                  {settings.theme.stationName || 'Your station'} · Example episode
                </div>
              </div>
            </div>
            <div
              style={{
                background: effectiveTokens.card,
                border: `1px solid ${effectiveTokens.cardBorder}`,
                borderRadius: 14,
                padding: 18,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 13,
                  color: effectiveTokens.buttonText,
                  background: `linear-gradient(135deg, ${effectiveTokens.text}, ${effectiveTokens.contrast})`,
                }}
              >
                1
              </div>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Track details</span>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: effectiveTokens.buttonText,
                    background: `linear-gradient(135deg, ${effectiveTokens.text}, ${effectiveTokens.contrast})`,
                    border: 'none',
                    borderRadius: 9,
                    padding: '8px 14px',
                    boxShadow: `0 4px 16px ${effectiveTokens.shadow}`,
                  }}
                >
                  Upload to Radio Cult
                </button>
                <span style={{ fontSize: 12, color: effectiveTokens.green, fontWeight: 600, alignSelf: 'center' }}>
                  ✓ done
                </span>
                <span style={{ fontSize: 12, color: effectiveTokens.amber, alignSelf: 'center' }}>publishing…</span>
              </span>
            </div>
          </div>
        </Box>
      </Section>

      <Section title="Diagnostics">
        {diagnostics ? (
          <Flex direction="column" alignItems="stretch" gap={2}>
            <Typography textColor={diagnostics.openAsBlob ? 'success600' : 'danger600'}>
              {diagnostics.openAsBlob
                ? `✓ Node ${diagnostics.nodeVersion} supports streamed uploads`
                : `✗ Node ${diagnostics.nodeVersion} is too old — uploads need Node 20+`}
            </Typography>
            <Typography textColor={diagnostics.bodyLimitOk ? 'success600' : 'warning600'}>
              {diagnostics.bodyLimitOk
                ? '✓ Request body limit allows 750MB uploads'
                : `✗ The app's strapi::body maxFileSize is ${
                    diagnostics.bodyMaxFileSize
                      ? `${Math.round(diagnostics.bodyMaxFileSize / 1024 / 1024)}MB`
                      : 'unknown'
                  } — raise it to 800MB in config/middlewares.ts to allow full-size uploads (see the plugin README)`}
            </Typography>
            <Typography textColor={diagnostics.cronEnabled ? 'success600' : 'warning600'}>
              {diagnostics.cronEnabled
                ? '✓ Cron is enabled — links are synced every 10 minutes'
                : '✗ Cron is disabled — published links are only picked up when a page checks'}
            </Typography>
          </Flex>
        ) : (
          <Typography textColor="neutral600">Loading…</Typography>
        )}
      </Section>
    </Main>
  );
};

export default Settings;
