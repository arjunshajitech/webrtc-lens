import { defineConfig } from 'wxt';

const sites = ['http://*/*', 'https://*/*'];

export default defineConfig({
  // Fixed names, because the website links to these files.
  zip: { artifactTemplate: 'webrtc-lens-{{browser}}.zip' },
  manifest: ({ browser }) => ({
    name: 'WebRTC Lens',
    description: 'See the quality of your live WebRTC calls in a simple dashboard. Data stays in your browser.',
    permissions: ['storage', 'scripting'],
    host_permissions: sites,
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'webrtc-lens@arjunshaji.me',
              strict_min_version: '128.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '119' }),
  }),
});
