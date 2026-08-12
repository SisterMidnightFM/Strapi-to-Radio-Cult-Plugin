/**
 * Landing page for the plugin's menu entry: explains how the uploader is
 * opened (from an entry's edit view) and links to the settings.
 */

import { Box, Button, Flex, Main, Typography } from '@strapi/design-system';
import { useNavigate } from 'react-router-dom';

const HomePage = () => {
  const navigate = useNavigate();

  return (
    <Main padding={8}>
      <Typography variant="alpha" tag="h1">
        Radio Cult Uploader
      </Typography>
      <Box paddingTop={2} paddingBottom={6}>
        <Typography variant="epsilon" textColor="neutral600">
          Upload show episodes to Radio Cult and publish them to SoundCloud and Mixcloud.
        </Typography>
      </Box>
      <Box background="neutral0" hasRadius shadow="filterShadow" padding={6} style={{ maxWidth: 720 }}>
        <Flex direction="column" alignItems="flex-start" gap={4}>
          <Typography>
            The uploader opens from an episode: go to your episode content type in the Content
            Manager, open an entry, and use the{' '}
            <Typography fontWeight="bold">Upload to Soundcloud/Mixcloud/Radio Cult</Typography>{' '}
            panel on the right.
          </Typography>
          <Typography textColor="neutral600">
            Before first use, set your Radio Cult API key and map your episode content type in the
            plugin settings. You can also change the uploader's colours and logo there.
          </Typography>
          <Button onClick={() => navigate('/settings/radiocult-uploader')}>Open settings</Button>
        </Flex>
      </Box>
    </Main>
  );
};

export { HomePage };
