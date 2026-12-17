// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const environment = {
  production: false,
  urls: {
    home: 'http://localhost:4200',
    pcc: 'https://pcc.dev.platform.linuxfoundation.org',
    changelog: 'https://changelog.lfx.dev/',
    mentorship: 'https://mentorship.dev.lfx.dev',
    crowdfunding: 'https://crowdfunding.dev.lfx.dev/',
    enrollment: 'https://joinnow.dev.platform.linuxfoundation.org/',
    // EasyCLA Contributor Console — sign-out target for new ICLAs/ECLAs (M1 read-only links out here).
    contributorConsole: 'https://easycla.dev.communitybridge.org/',
    // EasyCLA GitHub App — the Project Lens Repositories tab opens it to install EasyCLA on a GitHub organization.
    easyclaGithubApp: 'https://github.com/apps/dev-communitybridge-easycla',
  },
  segment: {
    cdnUrl: 'https://lfx-segment.dev.platform.linuxfoundation.org/latest/lfx-segment-analytics.min.js',
    enabled: true,
  },
  plausible: {
    enabled: false,
  },
  datadog: {
    site: 'datadoghq.com',
    service: 'lfx-self-serve',
    env: '', // temporarily set to 'local' to test RUM locally
  },
};
