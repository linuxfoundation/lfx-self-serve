// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const environment = {
  production: true,
  urls: {
    home: 'https://app.staging.lfx.dev',
    pcc: 'https://pcc.staging.platform.linuxfoundation.org',
    changelog: 'https://changelog.lfx.dev/',
    mentorship: 'https://mentorship.dev.lfx.dev',
    crowdfunding: 'https://crowdfunding.staging.lfx.dev/',
    enrollment: 'https://joinnow.staging.platform.linuxfoundation.org/',
    // EasyCLA Contributor Console — sign-out target for new ICLAs/ECLAs (M1 read-only links out here).
    contributorConsole: 'https://easycla.staging.communitybridge.org/',
    // EasyCLA GitHub App — the Project Lens Repositories tab opens it to install EasyCLA on a GitHub organization.
    easyclaGithubApp: 'https://github.com/apps/staging-communitybridge-easycla',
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
    env: 'staging',
  },
};
