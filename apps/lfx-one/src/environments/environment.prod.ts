// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const environment = {
  production: true,
  urls: {
    home: 'https://app.lfx.dev',
    pcc: 'https://projectadmin.lfx.linuxfoundation.org',
    changelog: 'https://changelog.lfx.dev/',
    mentorship: 'https://mentorship.linuxfoundation.org',
    crowdfunding: 'https://crowdfunding.linuxfoundation.org/',
    enrollment: 'https://enrollment.lfx.linuxfoundation.org/',
    // EasyCLA Contributor Console — sign-out target for new ICLAs/ECLAs (M1 read-only links out here).
    contributorConsole: 'https://contributor.easycla.lfx.linuxfoundation.org/',
    // EasyCLA GitHub App — the Project Lens Repositories tab opens it to install EasyCLA on a GitHub organization.
    easyclaGithubApp: 'https://github.com/apps/linux-foundation-easycla',
  },
  segment: {
    cdnUrl: 'https://lfx-segment.platform.linuxfoundation.org/latest/lfx-segment-analytics.min.js?ver=1.0.1',
    enabled: true,
  },
  plausible: {
    enabled: true,
  },
  datadog: {
    site: 'datadoghq.com',
    service: 'lfx-self-serve',
    env: 'production',
  },
};
