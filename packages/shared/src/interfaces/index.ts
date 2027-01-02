// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Project interfaces
export * from './project.interface';

// Committee interfaces
export * from './committee.interface';

// Compact Valkey cache storage shapes (GH-1906)
export * from './compact-cache.interface';

// Compact Valkey storage shapes for the per-org Org Lens caches (GH-1906)
export * from './org-cache-compact.interface';

// Member interfaces
export * from './member.interface';
export * from './member-import.interface';

// Organization interfaces
export * from './organization.interface';

// Component interfaces
export * from './components.interface';

// Rich editor interfaces
export * from './rich-editor.interface';

// Auth interfaces
export * from './auth.interface';

// Session store interfaces
export * from './session-store.interface';

// Object store (S3 or file-backed) interfaces
export * from './object-store.interface';

// Browser dist readiness (/readyz) interfaces
export * from './browser-assets.interface';

// Auth-state (Flow C CSRF nonce) interfaces
export * from './auth-state.interface';

// API interfaces
export * from './api.interface';

// Marketing OS interfaces
export * from './marketing-os.interface';
export * from './marketing-os-artifacts.interface';
export * from './marketing-os-files.interface';
export * from './marketing-os-spaces.interface';
export * from './marketing-os-plans.interface';
export type {
  ReadSnapshot as MarketingOsFigure,
  ChatDataPayload as MarketingOsFigureData,
  Sort as MarketingOsFigureSort,
  SortBy as MarketingOsFigureColumn,
} from './marketing-os-figure.interface';

// Campaign interfaces
export * from './campaign.interface';
export * from './campaign-email-hero-image.interface';
export * from './campaign-survey-audience.interface';
export * from './campaign-meta-ad-preview.interface';
export * from './campaign-daily-performance.interface';
export * from './campaign-optimize.interface';
export * from './campaign-meta-audience.interface';
export * from './campaign-reddit-entity-status.interface';
export * from './campaign-reddit-ad-creative.interface';
export * from './campaign-keyword-history.interface';
export * from './campaign-linkedin-schedule.interface';
export * from './campaign-schedule-update.interface';
export * from './campaign-reddit-targeting-update.interface';
export * from './campaign-reddit-retargeting-audience.interface';

// Permissions interfaces
export * from './permissions.interface';

// Meeting interfaces
export * from './meeting.interface';
export * from './meeting-list.interface';
export * from './meeting-message.interface';
export * from './meeting-message-drawer.interface';

// Calendar interfaces
export * from './calendar.interface';

// Search interfaces
export * from './search.interface';

// Meeting attachment interfaces
export * from './meeting-attachment.interface';

// Dashboard metric interfaces (unified)
export * from './dashboard-metric.interface';
export * from './metric-trend.interface';

// AI interfaces
export * from './ai.interface';

// Access check interfaces
export * from './access-check.interface';

// User profile interfaces
export * from './user-profile.interface';

// Public profile interfaces (S3 artifact proxied by /public/api/profile/:username)
export * from './public-profile.interface';

// User statistics interfaces
export * from './user-statistics.interface';

// Analytics interfaces
export * from './segment.interface';
export * from './plausible.interface';
export * from './analytics-data.interface';

// Persona interfaces
export * from './persona.interface';

// Snowflake interfaces
export * from './snowflake.interface';

// Valkey shared cache interfaces
export * from './valkey-cache.interface';

// Account interfaces
export * from './account.interface';

// Org Lens (per-account TLF membership tier + cdev org mapping) interfaces
export * from './org-lens.interface';
export * from './company-overview-foundations.internal.interface';

// Org Lens Projects page (influence + health) interfaces
export * from './org-lens-projects.interface';

// Org Lens · Project Detail sub-page (LFXV2-1885) interfaces
export * from './org-lens-project-detail.interface';
export * from './org-leaderboard-detail-drawer.interface';

// Mailing list interfaces
export * from './mailing-list.interface';

// Runtime config interfaces
export * from './runtime-config.interface';

// Server request context (SSR REQUEST_CONTEXT shape)
export * from './server-request-context.interface';

// Poll interfaces
export * from './poll.interface';
export * from './vote-presenter.interface';

// Survey interfaces
export * from './survey.interface';

// Filter interfaces
export * from './filter.interface';

// Profile interfaces
export * from './profile.interface';

// SSE interfaces
export * from './sse.interface';

// Copilot interfaces
export * from './copilot.interface';

// Akrites admin dashboard interfaces
export * from './akrites.interface';

// Committee application interfaces
export * from './committee-application.interface';

// Public committee interfaces
export * from './public-committee.interface';

// Groups dashboard engagement-stats rollup (LFXV2-1711)
export * from './groups-engagement-stats.interface';

// Public group interfaces
export * from './public-group.interface';

// Lens interfaces
export * from './lens.interface';

// Formation interfaces
export * from './formation.interface';

// Navigation interfaces
export * from './navigation.interface';

// Org selector (spec 020) — paginated FGA-filtered org list + role grants + canonical record
export * from './org-selector.interface';

// Org Lens empty states (spec 053) — registry state names, actions, section outcomes
export * from './org-lens-empty-state.interface';

// Org Lens URL scheme (spec 050) — address intent
export * from './org-lens-url.interface';
export * from './org-lens-employee-view-register.interface';
export * from './org-lens-view-mode.interface';

// Persona detection interfaces
export * from './persona-detection.interface';

// Events interfaces (my events, foundation events, travel fund, visa request)
export * from './events.interface';

// Meetups interfaces
export * from './meetups.interface';

// Badge interfaces
export * from './badge.interface';

// Credly interfaces
export * from './credly.interface';
// Training interfaces
export * from './training.interface';

// TI (Thought Industries) interfaces
export * from './ti.interface';

// My Documents interfaces
export * from './my-document.interface';

// API Gateway user profile interfaces
export * from './api-gateway-user-profile.interface';
// v1 user-service email sync (upsert) payload interfaces
export * from './user-service-email-sync.interface';
// Impersonation interfaces
export * from './impersonation.interface';

// Health Metrics interfaces
export * from './health-metrics.interface';

// Health Metrics Engagement page (LFXV2-3366) interfaces
export * from './health-metrics-engagement.interface';

// Foundation lens event workspace (#6720) interfaces
export * from './event-workspace.interface';
export * from './event-company-codes.interface';
export * from './event-service-event.interface';

// Health Metrics Events page interfaces
export * from './health-metrics-events.interface';

// Health Metrics Level 2 tab shell interfaces
export * from './health-metrics-l2.interface';

// Health Metrics shared line chart
export * from './health-metrics-bar-chart.interface';
export * from './health-metrics-column-chart.interface';
export * from './health-metrics-world-map.interface';
export * from './health-metrics-line-chart.interface';

// Health Metrics Members page interfaces
export * from './health-metrics-members.interface';

// Health Metrics Non-Members page interfaces
export * from './health-metrics-non-members.interface';

// Health Metrics Overview page (LFXV2-3365) interfaces
export * from './health-metrics-overview.interface';

// Health Metrics Training page interfaces
export * from './health-metrics-training.interface';

// Health Metrics shared table cells
export * from './health-metrics-table.interface';

// Multi-persona dashboard interfaces
export * from './multi-persona-dashboard.interface';

// Rewards interfaces
export * from './rewards.interface';

// Transaction interfaces
export * from './transaction.interface';

// Stat card interfaces
export * from './stat-card.interface';

// Download-card (PNG export) interfaces
export * from './download-card.interface';

// Transcend consent-manager (CMP) interfaces
export * from './transcend.interface';

// Intercom interfaces
export * from './intercom.interface';

// Org involvement interfaces (cross-foundation org overview)
export * from './org-involvement.interface';

// Changelog interfaces
export * from './changelog.interface';

// Object utility types
export * from './object.interface';

// Marketing Impact interfaces
export * from './marketing-impact.interface';

// Marketing OS Agents interfaces (LFXAI-95 workstream)
export * from './github-url.interface';
export * from './mktg-agent.interface';
export * from './mktg-artifact.interface';
export * from './mktg-chat.interface';
export * from './mktg-document-store.interface';
export * from './mktg-document-comments.interface';
export * from './mktg-document-redraft.interface';
export * from './mktg-document-run.interface';
export * from './mktg-print.interface';
export * from './mktg-portrait-print.interface';
export * from './mktg-run.interface';
export * from './mktg-slides-export.interface';

// Enrollment interfaces
export * from './enrollment.interface';

// Org Memberships interfaces
export * from './org-memberships.interface';
export * from './org-key-contacts.internal.interface';

// Org People interfaces
export * from './org-lens-time-range.interface';
export * from './org-people.interface';
export * from './org-people.internal.interface';
export * from './org-maintainer-roles.internal.interface';

// Org Lens commit filters (lfx-self-serve#4164, #4322)
export * from './org-commit-filters.interface';

// Org Lens per-caller cache stored shapes (GH-1906)
export * from './org-lens-cache.interface';

// Org Lens Access tab (spec 025)
export * from './org-lens-access.interface';

// Org People — Key Contacts tab (spec 005)
export * from './org-people-key-contacts.interface';
export * from './org-people-key-contacts.internal.interface';

// Org People — Board tab
export * from './org-people-board-members.interface';

// Org People — Committee tab
export * from './org-people-committee-members.interface';
export * from './org-people-committee-members.internal.interface';

// Org People — Trainees tab (LFXV2-1876)
export * from './org-people-trainees.interface';
export * from './org-people-trainees.internal.interface';

// Org People — Event Attendees tab (LFXV2-1875)
export * from './org-people-event-attendees.interface';

// Org People — Contributors tab (LFXV2-1874)
export * from './org-people-contributors.interface';

// Shared person-detail drawer (LFXV2-2195)
export * from './person-detail-drawer.interface';

// Org Lens — Code Contributions page (LFXV2-1894)
export * from './org-contributions.interface';
export * from './org-contributions.internal.interface';

// Project Lens — Participating Organizations (#2091)
export * from './foundation-participating-orgs.interface';
export * from './foundation-participating-orgs.internal.interface';
export * from './project-participating-orgs.interface';
export * from './project-participating-orgs.internal.interface';

// Org Events interfaces
export * from './org-events.interface';
export * from './org-events-filters.interface';

// Org Events internal backend query-row shapes
export * from './org-events-internal.interface';
export * from './org-memberships.internal.interface';

// Newsletter interfaces
export * from './newsletter.interface';

// Invite interfaces
export * from './invite.interface';

// Docs portal interfaces (build artifacts + runtime models for /docs)
export * from './docs.interface';

// Linux.com email alias interfaces
export * from './linux-email.interface';

// Crowdfunding interfaces
export * from './crowdfunding.interface';

// Mentorship interfaces
export * from './mentorship.interface';
export * from './mentorship-admin.interface';
export * from './mentorship-activity.interface';
export * from './mentorship-mentee-details.interface';
export * from './mentorship-mentee.interface';
export * from './mentorship-mentor.interface';
export * from './mentorship-lfx-profile-card.interface';

// EasyCLA "CLAs" interfaces (Me lens)
export * from './cla.interface';

// Country, state, t-shirt size, tag, and timezone interfaces
export * from './countries.interface';
export * from './states.interface';
export * from './tshirt-sizes.interface';
export * from './tag.interface';
export * from './timezones.interface';

// Donut chart interfaces
export * from './donut-chart.interface';

// Chart tooltip interfaces
export * from './chart-tooltip.interface';

// Entity project context interfaces
export * from './entity-project-context.interface';

// Create artifact quick-link interfaces (rail "Create" button + dialog)
export * from './create-artifact.interface';
export * from './create-picker.interface';

// Org Lens Meetings insights (LFXV2-2735) interfaces
export * from './org-meetings-insights.interface';
export * from './org-meetings-insights.internal.interface';

// Org Lens Groups (LFXV2-2014) interfaces
export * from './org-groups.interface';

// Committee Overview "Recent Activity" widget view-model (LFXV2-1707, formerly the LFXV2-1716 stop-gap)
export * from './activity-feed.interface';

// Committee activity feed aggregation wire contract (LFXV2-1707)
export * from './activity-event.interface';
export * from './activity-event.internal.interface';

// Committee member engagement/attendance rollup (LFXV2-1705)
export * from './committee-engagement.interface';
export * from './committee-engagement.internal.interface';
export * from './health-metrics-engagement.internal.interface';

// Weekly Brief interfaces
export * from './weekly-brief.interface';

// Public-profile section visibility (LFXV2-2629)
export * from './profile-visibility.interface';

// Org Lens ROI Metrics (LFXV2-2980) interfaces
export * from './org-audit-log.interface';
export * from './org-audit-log.internal.interface';
export * from './org-lens-roi.interface';
export * from './org-lens-employer-affiliation-probe.interface';
export * from './org-lens-employer-affiliation.internal.interface';
export * from './lookup-deadline.interface';
export * from './org-lens-roi.internal.interface';
// Brand Kit generation contract interfaces
export * from './boilerplates.interface';
export * from './brand-kit-icons.interface';
export * from './brand-kit-portrait.interface';
export * from './brand-kit.interface';

// Message Foundation generation contract interfaces
export * from './faq.interface';
export * from './foundation-message.interface';
export * from './icp.interface';

// Marketing OS asset print documents (Download PDF)

// Marketing OS Export to Google Slides (slides-export-output/v1)

// Social Listening interfaces (LFXV2-3002)
export * from './social-listening.interface';

// Per-user preference store + BFF wire contracts (LFXV2-3002 Block 0)
export * from './user-preference.interface';

// Feature flag guard readiness context (GH-1351)
export * from './feature-flag.interface';

// Formation checklist + Formations queue interfaces (GH-1958)
export * from './formation-checklist.interface';
export * from './formation-people.interface';
export * from './project-application.interface';

// LFX Insights API tokens (IN-1233)
export * from './insights-tokens.interface';

// Server log scrubber walk state
export * from './log-scrub.interface';

// App navbar (sidebar v2)
export * from './navbar.interface';
export * from './mktg-asset.interface';
export * from './mktg-kit.interface';
export * from './mktg-family-actions.interface';
export * from './mktg-rebuild.interface';
export * from './mktg-breadcrumb.interface';
export * from './linkedin-post.interface';
export * from './member-360.interface';
export * from './mktg-family-export.interface';
export * from './mktg-family-print.interface';
export * from './aeo-geo.interface';
export * from './mktg-last-intake.interface';
export * from './mktg-project-roles.interface';
export * from './uikit.interface';
export * from './social-share.interface';
export * from './org-training-view.interface';
export * from './formation-pipeline.interface';
export * from './my-formations.interface';
export * from './share-kit.interface';
export * from './public-event.interface';

// Company Lens — CDP companies (lfx-self-serve#2092)
export * from './cdp-company.interface';
export * from './cdp-company.internal.interface';
export * from './cdp-company-view.interface';
export * from './event-registration.interface';
export * from './event-payments.interface';
export * from './rate-limiter.interface';
export * from './event-service-registration.interface';
export * from './wallet-pass.interface';
export * from './formation-companies.interface';
export * from './meeting-export-document.interface';
export * from './formation-sources.interface';
export * from './formation-status-brief.interface';
export * from './confirm-company.interface';
export * from './campaign-meta-spending-limit.interface';
export * from './campaign-meta-ad-add.interface';
export * from './campaign-meta-ad-add-form.interface';
export * from './marketing-os-websites-audit.interface';
export * from './marketing-os-websites-editor.interface';
