// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MarketingOsFailure, MarketingOsOrgAssignment, MarketingOsOrgPerson, MarketingOsOrgRole, MarketingOsOrgSite } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiCheckboxComponent } from '../../../../shared/uikit/checkbox/checkbox.component';
import { UiChoiceboxGroupComponent } from '../../../../shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '../../../../shared/uikit/choicebox/choicebox.component';
import { UiDrawerComponent } from '../../../../shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '../../../../shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

const ALL_SITES = '*';

/** People screen matching v2 identically: tabs, search/status filters, Edit Roles right slide-over drawer, and Invite drawer. */
@Component({
  selector: 'lfx-marketing-os-admin-people',
  imports: [
    DatePipe,
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiCheckboxComponent,
    UiChoiceboxGroupComponent,
    UiChoiceboxComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiNoteComponent,
    UiSearchInputComponent,
    UiSpinnerComponent,
  ],
  templateUrl: './marketing-os-admin-people.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsAdminPeopleComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly drawers = inject(UiDrawerService);
  private readonly editDrawer = viewChild.required<TemplateRef<unknown>>('editDrawer');
  private readonly inviteDrawer = viewChild.required<TemplateRef<unknown>>('inviteDrawer');
  private drawer: DialogRef | null = null;

  protected readonly search = signal('');
  protected readonly statusFilter = signal<'all' | 'active' | 'none' | 'removed'>('all');
  private readonly allPeople = signal<MarketingOsOrgPerson[] | null>(null);
  protected readonly people = computed(() => {
    const list = this.allPeople();
    if (!list) return null;
    const status = this.statusFilter();
    const term = this.search().trim().toLowerCase();
    return list.filter((p) => {
      if (status !== 'all' && p.status !== status) return false;
      if (!term) return true;
      return p.displayName.toLowerCase().includes(term) || p.id.toLowerCase().includes(term) || (p.email?.toLowerCase().includes(term) ?? false);
    });
  });
  protected readonly roles = signal<MarketingOsOrgRole[]>([]);
  protected readonly sites = signal<MarketingOsOrgSite[]>([]);
  protected readonly rolesLoaded = signal(false);
  protected readonly rolesFailure = signal<MarketingOsFailure | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);
  protected readonly drawerError = signal('');
  protected readonly notice = signal('');

  // Edit Roles slide-over drawer state
  protected readonly editingPerson = signal<MarketingOsOrgPerson | null>(null);
  protected readonly draftAssignments = signal<MarketingOsOrgAssignment[]>([]);

  // Invite Person drawer state
  protected readonly inviteLfid = signal('');
  protected readonly inviteName = signal('');
  protected readonly inviteEmail = signal('');
  protected readonly inviteAssignments = signal<MarketingOsOrgAssignment[]>([{ roleId: 'viewer', scope: { type: 'org' } }]);

  protected readonly orgRoles = computed(() => this.roles().filter((r) => r.scopeType === 'org'));
  protected readonly siteRoles = computed(() => this.roles().filter((r) => r.scopeType === 'site'));

  protected readonly draftOrgIds = computed(() => this.orgRoleIds(this.draftAssignments()));
  protected readonly inviteOrgIds = computed(() => this.orgRoleIds(this.inviteAssignments()));

  protected readonly draftDirty = computed(() => {
    const person = this.editingPerson();
    if (!person) return false;
    const before = new Set(person.assignments.map((a) => this.assignmentKey(a)));
    const after = new Set(this.draftAssignments().map((a) => this.assignmentKey(a)));
    if (before.size !== after.size) return true;
    for (const k of before) if (!after.has(k)) return true;
    return false;
  });

  public constructor() {
    this.destroyRef.onDestroy(() => this.drawer?.overlayRef.dispose());
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.allPeople.set(null);
      // A portalled drawer must disappear immediately when access ends, even during a save.
      this.drawer?.overlayRef.dispose();
    });
    this.loadRolesAndSites();
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failure.set(null);
    // Load the foundation roster without free-text query params so person names/emails never enter GET request logs;
    // search and status filters run reactively in memory.
    this.marketingOs
      .get<{ people: MarketingOsOrgPerson[] }>('/admin/org/people', { status: 'all' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ people }) => {
          this.allPeople.set(people);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'People list couldn’t be loaded.'));
        },
      });
  }

  protected setStatus(status: 'all' | 'active' | 'none' | 'removed'): void {
    this.statusFilter.set(status);
  }

  protected openEditRoles(person: MarketingOsOrgPerson): void {
    if (this.drawer) return;
    this.editingPerson.set(person);
    this.draftAssignments.set(person.assignments.map((a) => ({ roleId: a.roleId, scope: { ...a.scope } })));
    this.openDrawer(this.editDrawer());
  }

  protected closeDrawer(): void {
    if (!this.saving()) this.drawer?.close();
  }

  protected hasAllSites(list: readonly MarketingOsOrgAssignment[], roleId: MarketingOsOrgRole['id']): boolean {
    return list.some((a) => a.roleId === roleId && a.scope.type === 'site' && a.scope.id === ALL_SITES);
  }

  protected hasSpecificSite(list: readonly MarketingOsOrgAssignment[], roleId: MarketingOsOrgRole['id'], siteId: string): boolean {
    return list.some((a) => a.roleId === roleId && a.scope.type === 'site' && a.scope.id === siteId);
  }

  protected selectOrgRoles(target: 'edit' | 'invite', selected: string[]): void {
    if (this.saving()) return;
    const person = target === 'edit' ? this.editingPerson() : null;
    const assignments = target === 'edit' ? this.draftAssignments : this.inviteAssignments;
    // Only replace editable roles in this catalog. Preserve locked roles and all site scopes.
    const editable = this.orgRoles().filter((role) => !this.isRoleLocked(role, person));
    const preserved = assignments().filter((a) => a.scope.type !== 'org' || !editable.some((role) => role.id === a.roleId));
    const chosen = editable.filter((role) => selected.includes(role.id)).map((role) => ({ roleId: role.id, scope: { type: 'org' as const } }));
    assignments.set([...preserved, ...chosen]);
    this.drawerError.set('');
  }

  protected toggleAllSites(target: 'edit' | 'invite', roleId: MarketingOsOrgRole['id']): void {
    const sig = target === 'edit' ? this.draftAssignments : this.inviteAssignments;
    const current = sig();
    const checked = this.hasAllSites(current, roleId);
    const rest = current.filter((a) => !(a.roleId === roleId && a.scope.type === 'site'));
    sig.set(checked ? rest : [...rest, { roleId, scope: { type: 'site', id: ALL_SITES } }]);
    this.drawerError.set('');
  }

  protected toggleSpecificSite(target: 'edit' | 'invite', roleId: MarketingOsOrgRole['id'], siteId: string): void {
    const sig = target === 'edit' ? this.draftAssignments : this.inviteAssignments;
    const current = sig();
    const rest = current.filter((a) => !(a.roleId === roleId && a.scope.type === 'site'));
    const existingIds = current
      .filter((a): a is { roleId: MarketingOsOrgRole['id']; scope: { type: 'site'; id: string } } => a.roleId === roleId && a.scope.type === 'site')
      .map((a) => a.scope.id)
      .filter((id) => id !== ALL_SITES);
    const nextIds = existingIds.includes(siteId) ? existingIds.filter((id) => id !== siteId) : [...existingIds, siteId];
    sig.set([...rest, ...nextIds.map((id) => ({ roleId, scope: { type: 'site' as const, id } }))]);
    this.drawerError.set('');
  }

  protected isRoleLocked(role: MarketingOsOrgRole, person: MarketingOsOrgPerson | null): boolean {
    if (!role.assignable.allowed) return true;
    if (role.id === 'org_super_admin' && person?.lockLastOrgSuperAdmin) return true;
    return false;
  }

  protected saveRoles(): void {
    const person = this.editingPerson();
    if (!person || this.saving() || !this.draftDirty()) return;
    this.saving.set(true);
    this.drawerError.set('');
    this.marketingOs
      .put<{ person: MarketingOsOrgPerson }>(`/admin/org/people/${encodeURIComponent(person.id)}/assignments`, {
        assignments: this.draftAssignments(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notice.set(`Saved roles for ${person.displayName}.`);
          this.closeDrawer();
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.drawerError.set(this.marketingOs.failure(error, 'Couldn’t save roles.').message);
        },
      });
  }

  protected removePerson(person: MarketingOsOrgPerson): void {
    if (this.saving() || !person.actions.remove.allowed) return;
    this.saving.set(true);
    this.marketingOs
      .post(`/admin/org/people/${encodeURIComponent(person.id)}/remove`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notice.set(`Removed ${person.displayName}.`);
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Couldn’t remove person.'));
        },
      });
  }

  protected reactivatePerson(person: MarketingOsOrgPerson): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.marketingOs
      .post(`/admin/org/people/${encodeURIComponent(person.id)}/reactivate`, {
        assignments: [{ roleId: 'viewer', scope: { type: 'org' } }],
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notice.set(`Reactivated ${person.displayName} as Viewer.`);
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Couldn’t reactivate person.'));
        },
      });
  }

  protected openInvite(): void {
    if (this.drawer) return;
    this.inviteLfid.set('');
    this.inviteName.set('');
    this.inviteEmail.set('');
    this.inviteAssignments.set([{ roleId: 'viewer', scope: { type: 'org' } }]);
    this.openDrawer(this.inviteDrawer(), '[data-testid="marketing-os-invite-lfid"] input');
  }

  protected submitInvite(): void {
    if (this.saving()) return;
    const lfid = this.inviteLfid().trim();
    const displayName = this.inviteName().trim();
    const email = this.inviteEmail().trim();
    if (!lfid || !displayName || !email || this.inviteAssignments().length === 0) {
      this.drawerError.set('Enter LFID, name, email, and at least one role.');
      return;
    }
    this.saving.set(true);
    this.drawerError.set('');
    this.marketingOs
      .post('/admin/org/invites', { lfid, displayName, email, assignments: this.inviteAssignments() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.closeDrawer();
          this.notice.set(`Invitation created for ${displayName} (${lfid}). View it under Pending invites.`);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.drawerError.set(this.marketingOs.failure(error, 'Couldn’t create invitation.').message);
        },
      });
  }

  protected roleBadgeLabel(assignment: MarketingOsOrgAssignment): string {
    const map: Record<MarketingOsOrgRole['id'], string> = {
      org_super_admin: 'Org Super Admin',
      marketing_admin: 'Marketing Admin',
      viewer: 'Viewer',
      website_manager: 'Website Manager',
    };
    const base = map[assignment.roleId] ?? assignment.roleId;
    if (assignment.scope.type === 'org') return base;
    const siteId = assignment.scope.id;
    if (siteId === ALL_SITES) return `${base} · All sites`;
    const site = this.sites().find((s) => s.id === siteId);
    return `${base} · ${site?.name ?? siteId}`;
  }

  protected statusTone(status: MarketingOsOrgPerson['status']): 'success' | 'neutral' | 'danger' {
    if (status === 'active') return 'success';
    if (status === 'removed') return 'danger';
    return 'neutral';
  }

  protected statusLabel(status: MarketingOsOrgPerson['status']): string {
    if (status === 'active') return 'Active';
    if (status === 'removed') return 'Removed';
    return 'No role';
  }

  protected loadRolesAndSites(): void {
    this.rolesFailure.set(null);
    this.marketingOs
      .get<{ roles: MarketingOsOrgRole[]; sites: MarketingOsOrgSite[] }>('/admin/org/roles')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ roles, sites }) => {
          this.roles.set(roles);
          this.sites.set(sites);
          this.rolesLoaded.set(true);
        },
        error: (error: unknown) => {
          this.rolesLoaded.set(false);
          this.rolesFailure.set(this.marketingOs.failure(error, 'Role definitions couldn’t be loaded.'));
        },
      });
  }

  private openDrawer(template: TemplateRef<unknown>, autoFocus = 'first-tabbable'): void {
    this.drawerError.set('');
    this.drawer = this.drawers.open(template, { width: 440, autoFocus, canClose: () => !this.saving() });
    this.drawer.closed.subscribe(() => {
      this.drawer = null;
      this.editingPerson.set(null);
      this.inviteLfid.set('');
      this.inviteName.set('');
      this.inviteEmail.set('');
      this.drawerError.set('');
    });
  }

  private orgRoleIds(assignments: readonly MarketingOsOrgAssignment[]): string[] {
    return assignments.filter((a) => a.scope.type === 'org').map((a) => a.roleId);
  }

  private assignmentKey(a: MarketingOsOrgAssignment): string {
    return a.scope.type === 'org' ? `${a.roleId}:org` : `${a.roleId}:site:${a.scope.id}`;
  }
}
