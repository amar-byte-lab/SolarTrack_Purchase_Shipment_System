import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { SettingsService } from './services/settings.service';
import { NavService } from '../../core/services/nav.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../shared/services/toast.service';
import { ConfirmDialogService } from '../../shared/services/confirm-dialog.service';
import { RolePermissionService, DEFAULT_ROLE_RULES } from '../../core/services/role-permission.service';
import { RoleAccessRule } from '../../core/models/role-permission.model';
import { SummaryService } from '../../core/services/summary.service';
import { ManagedUser } from './models/settings.model';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss']
})
export class SettingsComponent implements OnInit {
  settingsService = inject(SettingsService);
  navService = inject(NavService);
  authService = inject(AuthService);
  toastService = inject(ToastService);
  confirmService = inject(ConfirmDialogService);
  rolePermissionService = inject(RolePermissionService);
  summaryService = inject(SummaryService);

  // Active Tab: 'company' | 'users' | 'roles' | 'backup'
  activeTab = signal<'company' | 'users' | 'roles' | 'backup'>('company');

  // Backup State
  isDownloadingZip = signal<boolean>(false);

  // Role Access Rules Management
  selectedRoleName = signal<string>('Employee');
  currentRoleRule = signal<RoleAccessRule>(this.rolePermissionService.getRuleForRole('Employee'));

  // User Filter & Search
  userSearch = signal<string>('');
  selectedRoleFilter = signal<string>('ALL');

  // New Role input
  newRoleName = '';

  // User Modal
  isUserModalOpen = signal<boolean>(false);
  isEditMode = signal<boolean>(false);
  modalUser: ManagedUser = {
    userid: '',
    username: '',
    email: '',
    mobile: '',
    password: '',
    role: 'Employee',
    status: 'Approved',
    isSpecialUser: false,
    allowedPartners: [],
    assignedPartner: ''
  };

  // Filtered Users computed signal
  filteredUsers = computed(() => {
    const term = this.userSearch().toLowerCase().trim();
    const roleFilter = this.selectedRoleFilter();
    return this.settingsService.users().filter(u => {
      const matchesSearch = !term ||
        u.userid?.toLowerCase().includes(term) ||
        u.username?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        (u.mobile && u.mobile.toLowerCase().includes(term));
      const matchesRole = roleFilter === 'ALL' || (u.role && u.role.toLowerCase() === roleFilter.toLowerCase());
      return matchesSearch && matchesRole;
    });
  });

  ngOnInit(): void {
    this.navService.setPageTitle('Settings & Configuration');
    this.settingsService.loadAll().subscribe({
      next: () => {},
      error: () => this.toastService.error('Failed to load settings.')
    });
    // Ensure customer & partner data is loaded for partner assignment
    this.summaryService.loadAllData().subscribe();
  }

  setTab(tab: 'company' | 'users' | 'roles' | 'backup'): void {
    this.activeTab.set(tab);
    if (tab === 'roles') {
      this.currentRoleRule.set(this.rolePermissionService.getRuleForRole(this.selectedRoleName()));
    }
  }

  downloadZipBackup(): void {
    this.isDownloadingZip.set(true);
    this.settingsService.downloadZipBackup().subscribe({
      next: (blob) => {
        const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
        const fileName = `SolarTrack_Full_Backup_${timestamp}.zip`;
        this.settingsService.downloadBlobAsFile(blob, fileName);
        this.isDownloadingZip.set(false);
        this.toastService.success(`Full System ZIP Backup downloaded successfully (${fileName})`);
      },
      error: () => {
        this.isDownloadingZip.set(false);
        this.toastService.error('Failed to package or download full ZIP backup.');
      }
    });
  }

  // --- Special User Helpers ---
  getUserSpecialConfig(userid: string) {
    return this.rolePermissionService.specialUsers()[userid?.toLowerCase().trim()] || null;
  }

  toggleAllowedPartner(partner: string): void {
    if (!this.modalUser.allowedPartners) {
      this.modalUser.allowedPartners = [];
    }
    const idx = this.modalUser.allowedPartners.indexOf(partner);
    if (idx >= 0) {
      this.modalUser.allowedPartners.splice(idx, 1);
    } else {
      this.modalUser.allowedPartners.push(partner);
    }
  }

  isPartnerAllowed(partner: string): boolean {
    return (this.modalUser.allowedPartners || []).includes(partner);
  }

  // --- Role Access Rules Actions ---
  onSelectRoleForRule(role: string): void {
    this.selectedRoleName.set(role);
    this.currentRoleRule.set(this.rolePermissionService.getRuleForRole(role));
  }

  onSaveRoleRule(): void {
    const updated = this.currentRoleRule();
    this.rolePermissionService.updateRule(updated);
    this.rolePermissionService.saveRules(this.rolePermissionService.roleRules()).subscribe({
      next: () => {
        this.summaryService.logActivity({
          page: 'Settings',
          table: 'role_rules',
          action: 'UPDATE',
          recordId: updated.role,
          customerName: `Role Rules: ${updated.role}`,
          changes: [{ field: 'Access Permissions', oldVal: null, newVal: `Updated rules for "${updated.role}"` }]
        });
        this.toastService.success(`Access rules for role "${updated.role}" saved successfully!`);
      },
      error: () => this.toastService.error(`Failed to save rules for "${updated.role}".`)
    });
  }

  onResetRoleRule(): void {
    const role = this.selectedRoleName();
    const defaultRule = DEFAULT_ROLE_RULES.find(r => r.role.toLowerCase() === role.toLowerCase());
    if (defaultRule) {
      this.currentRoleRule.set({ ...defaultRule });
      this.toastService.info(`Reset rules to defaults for "${role}". Click Save to persist.`);
    } else {
      this.toastService.warning(`No predefined defaults for custom role "${role}".`);
    }
  }

  // Office Addresses - open for edit
  onAddAddressRow(): void {
    const current = this.settingsService.settings();
    this.settingsService.settings.set({
      ...current,
      addresses: [...current.addresses, '']
    });
  }

  onRemoveAddress(index: number): void {
    const current = this.settingsService.settings();
    const updated = [...current.addresses];
    updated.splice(index, 1);
    this.settingsService.settings.set({
      ...current,
      addresses: updated
    });
  }

  // Government Subsidy - open for edit
  onAddSubsidyRow(): void {
    const current = this.settingsService.settings();
    const maxKw = current.subsidies.length > 0 ? Math.max(...current.subsidies.map(s => Number(s.kw) || 0)) + 1 : 1;
    this.settingsService.settings.set({
      ...current,
      subsidies: [...current.subsidies, { kw: maxKw, state: 0, central: 0 }]
    });
  }

  onRemoveSubsidy(index: number): void {
    const current = this.settingsService.settings();
    const updated = [...current.subsidies];
    updated.splice(index, 1);
    this.settingsService.settings.set({
      ...current,
      subsidies: updated
    });
  }

  // User RBAC Actions
  openUserModal(): void {
    this.isEditMode.set(false);
    this.modalUser = {
      userid: '',
      username: '',
      email: '',
      mobile: '',
      password: '',
      role: 'Employee',
      status: 'Approved',
      isSpecialUser: false,
      allowedPartners: [],
      assignedPartner: ''
    };
    this.isUserModalOpen.set(true);
  }

  editUser(u: ManagedUser): void {
    this.isEditMode.set(true);
    const spec = this.getUserSpecialConfig(u.userid);
    this.modalUser = { 
      ...u,
      isSpecialUser: spec?.isSpecialUser || false,
      allowedPartners: spec?.allowedPartners ? [...spec.allowedPartners] : [],
      assignedPartner: spec?.assignedPartner || ''
    };
    this.isUserModalOpen.set(true);
  }

  onSaveUserModal(): void {
    const uid = (this.modalUser.userid || '').trim().toLowerCase();
    const uname = (this.modalUser.username || '').trim();
    const email = (this.modalUser.email || '').trim();

    if (!uid || !uname || !email) {
      this.toastService.warning('Please fill in User ID, Name, and Email.');
      return;
    }

    if (!this.isEditMode()) {
      if (!this.modalUser.password) {
        this.toastService.warning('Please enter a password for the new user.');
        return;
      }
      const existingUsers = this.settingsService.users();
      if (existingUsers.some(u => u.userid?.trim().toLowerCase() === uid)) {
        this.toastService.warning(`User ID "${uid}" already exists.`);
        return;
      }
      if (existingUsers.some(u => u.email?.trim().toLowerCase() === email.toLowerCase())) {
        this.toastService.warning(`Email "${email}" is already in use.`);
        return;
      }
    }

    const userPayload: ManagedUser = {
      ...this.modalUser,
      userid: uid,
      username: uname,
      email
    };

    const save$ = this.isEditMode()
      ? this.settingsService.updateUser(uid, userPayload)
      : this.settingsService.addUser(userPayload);

    save$.subscribe({
      next: () => {
        if (this.isEditMode()) {
          this.summaryService.logActivity({
            page: 'Settings',
            table: 'auth_config',
            action: 'UPDATE',
            recordId: uid,
            customerName: `User: ${uname}`,
            changes: [
              { field: 'Role', oldVal: null, newVal: userPayload.role },
              { field: 'Status', oldVal: null, newVal: userPayload.status || 'Approved' }
            ]
          });
          this.toastService.success(`User "${uname}" updated.`);
        } else {
          this.summaryService.logActivity({
            page: 'Settings',
            table: 'auth_config',
            action: 'INSERT',
            recordId: uid,
            customerName: `User: ${uname}`,
            changes: [
              { field: 'User Created', oldVal: null, newVal: `${uid} (${userPayload.role})` }
            ]
          });
          this.toastService.success(`User "${uname}" added.`);
        }

        // Save special user mapping into settings (upsert only SpecialUserSettings)
        const specs = { ...this.rolePermissionService.specialUsers() };
        const hasSpecial = !!(userPayload.isSpecialUser || (userPayload.allowedPartners && userPayload.allowedPartners.length > 0) || userPayload.assignedPartner);
        const hadSpecial = !!specs[uid];

        if (hasSpecial) {
          specs[uid] = {
            isSpecialUser: userPayload.isSpecialUser || false,
            allowedPartners: userPayload.allowedPartners || [],
            assignedPartner: userPayload.assignedPartner || ''
          };
          this.rolePermissionService.saveSpecialUsers(specs).subscribe({
            error: () => this.toastService.error('User saved, but failed to save multi-partner access settings.')
          });
        } else if (hadSpecial) {
          delete specs[uid];
          this.rolePermissionService.saveSpecialUsers(specs).subscribe({
            error: () => this.toastService.error('User saved, but failed to clear multi-partner access settings.')
          });
        }

        this.isUserModalOpen.set(false);
      },
      error: () => {
        this.toastService.error(`Failed to save user "${uname}". Please try again.`);
      }
    });
  }

  async onDeleteUser(userid: string): Promise<void> {
    const confirmed = await this.confirmService.confirm({
      title: 'Remove User Account',
      message: `Are you sure you want to delete user "${userid}"? This action cannot be undone.`,
      confirmText: 'Delete User',
      isDanger: true
    });

    if (confirmed) {
      this.settingsService.deleteUser(userid).subscribe({
        next: () => {
          const uid = userid.trim().toLowerCase();
          const specs = { ...this.rolePermissionService.specialUsers() };
          if (specs[uid]) {
            delete specs[uid];
            this.rolePermissionService.saveSpecialUsers(specs).subscribe();
          }

          this.summaryService.logActivity({
            page: 'Settings',
            table: 'auth_config',
            action: 'DELETE',
            recordId: userid,
            customerName: `User: ${userid}`,
            changes: [{ field: 'User Removed', oldVal: userid, newVal: 'Deleted' }]
          });
          this.toastService.success(`User "${userid}" deleted.`);
        },
        error: () => {
          this.toastService.error(`Failed to delete user "${userid}".`);
        }
      });
    }
  }

  // Role Management Actions
  getUserCountForRole(role: string): number {
    return this.settingsService.users().filter(u => u.role?.toLowerCase() === role?.toLowerCase()).length;
  }

  onAddRole(): void {
    const name = this.newRoleName.trim();
    if (!name) return;
    if (this.settingsService.roles().some(r => r.toLowerCase() === name.toLowerCase())) {
      this.toastService.warning(`Role "${name}" already exists.`);
      return;
    }
    this.settingsService.addRole(name).subscribe({
      next: () => {
        this.summaryService.logActivity({
          page: 'Settings',
          table: 'auth_config',
          action: 'INSERT',
          recordId: name,
          customerName: `Role: ${name}`,
          changes: [{ field: 'Role Created', oldVal: null, newVal: name }]
        });
        this.toastService.success(`Role "${name}" added.`);
        this.newRoleName = '';
      },
      error: () => {
        this.toastService.error(`Failed to add role "${name}".`);
      }
    });
  }

  async onRemoveRole(role: string): Promise<void> {
    const reserved = ['admin', 'superadmin', 'user', 'employee', 'associates'];
    if (reserved.includes(role.toLowerCase())) {
      this.toastService.warning(`Role "${role}" is a system role and cannot be deleted.`);
      return;
    }
    const count = this.getUserCountForRole(role);
    if (count > 0) {
      this.toastService.warning(`Cannot delete role "${role}" because ${count} user(s) are assigned to it.`);
      return;
    }
    const confirmed = await this.confirmService.confirm({
      title: 'Delete Custom Role',
      message: `Are you sure you want to remove role "${role}"?`,
      confirmText: 'Delete Role',
      isDanger: true
    });
    if (confirmed) {
      this.settingsService.deleteRole(role).subscribe({
        next: () => {
          this.summaryService.logActivity({
            page: 'Settings',
            table: 'auth_config',
            action: 'DELETE',
            recordId: role,
            customerName: `Role: ${role}`,
            changes: [{ field: 'Role Removed', oldVal: role, newVal: 'Deleted' }]
          });
          this.toastService.success(`Role "${role}" removed.`);
        },
        error: () => {
          this.toastService.error(`Failed to remove role "${role}".`);
        }
      });
    }
  }

  // Company Profile Settings Final Submit
  onSaveAllSettings(): void {
    const current = this.settingsService.settings();
    const cleanedAddresses = current.addresses
      .map(a => a?.trim())
      .filter(a => !!a);
    const cleanedSubsidies = current.subsidies
      .filter(s => s && Number(s.kw) > 0);

    const updatedSettings = {
      ...current,
      addresses: cleanedAddresses,
      subsidies: cleanedSubsidies
    };
    const changes = this.settingsService.getSettingsDiff(updatedSettings);
    this.settingsService.settings.set(updatedSettings);

    this.settingsService.saveSettings().subscribe({
      next: () => {
        this.summaryService.logActivity({
          page: 'Settings',
          table: 'settings',
          action: 'UPDATE',
          customerName: 'Company Profile & Settings',
          changes
        });
        this.toastService.success('Company profile & settings saved successfully!');
      },
      error: () => this.toastService.error('Failed to save settings to database.')
    });
  }
}
