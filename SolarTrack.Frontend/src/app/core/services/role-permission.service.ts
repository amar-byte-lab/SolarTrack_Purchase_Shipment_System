import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, of } from 'rxjs';
import { RoleAccessRule, SpecialUserSettings } from '../models/role-permission.model';
import { AuthService } from './auth.service';

export const DEFAULT_ROLE_RULES: RoleAccessRule[] = [
  {
    role: 'admin',
    summaryAccess: true,
    summaryMode: 'full',
    summaryScope: 'all',
    summaryActionView: 'edit',
    quotationAccess: true,
    quotationMode: 'full',
    documentAccess: true,
    documentMode: 'full',
    ledgerAccess: true,
    ledgerScope: 'all',
    costAnalysisAccess: true,
    costAnalysisMode: 'full',
    inventoryAccess: true,
    inventoryMode: 'full',
    filesAccess: true,
    filesMode: 'full',
    settingsAccess: true,
    settingsMode: 'full'
  },
  {
    role: 'superadmin',
    summaryAccess: true,
    summaryMode: 'full',
    summaryScope: 'all',
    summaryActionView: 'edit',
    quotationAccess: true,
    quotationMode: 'full',
    documentAccess: true,
    documentMode: 'full',
    ledgerAccess: true,
    ledgerScope: 'all',
    costAnalysisAccess: true,
    costAnalysisMode: 'full',
    inventoryAccess: true,
    inventoryMode: 'full',
    filesAccess: true,
    filesMode: 'full',
    settingsAccess: true,
    settingsMode: 'full'
  },
  {
    role: 'Employee',
    summaryAccess: false,
    summaryMode: 'default_view',
    summaryScope: 'own_customers',
    summaryActionView: 'popup_view',
    quotationAccess: true,
    quotationMode: 'full',
    documentAccess: true,
    documentMode: 'view',
    ledgerAccess: true,
    ledgerScope: 'own',
    costAnalysisAccess: false,
    costAnalysisMode: 'view',
    inventoryAccess: false,
    inventoryMode: 'view',
    filesAccess: false,
    filesMode: 'view',
    settingsAccess: false,
    settingsMode: 'view'
  },
  {
    role: 'Associates',
    summaryAccess: true,
    summaryMode: 'default_view',
    summaryScope: 'own_customers',
    summaryActionView: 'popup_view',
    quotationAccess: true,
    quotationMode: 'full',
    documentAccess: true,
    documentMode: 'view',
    ledgerAccess: true,
    ledgerScope: 'own',
    costAnalysisAccess: false,
    costAnalysisMode: 'view',
    inventoryAccess: false,
    inventoryMode: 'view',
    filesAccess: false,
    filesMode: 'view',
    settingsAccess: false,
    settingsMode: 'view'
  },
  {
    role: 'partner',
    summaryAccess: true,
    summaryMode: 'default_view',
    summaryScope: 'own_customers',
    summaryActionView: 'popup_view',
    quotationAccess: true,
    quotationMode: 'full',
    documentAccess: true,
    documentMode: 'view',
    ledgerAccess: true,
    ledgerScope: 'own',
    costAnalysisAccess: false,
    costAnalysisMode: 'view',
    inventoryAccess: false,
    inventoryMode: 'view',
    filesAccess: false,
    filesMode: 'view',
    settingsAccess: false,
    settingsMode: 'view'
  },
  {
    role: 'user',
    summaryAccess: false,
    summaryMode: 'default_view',
    summaryScope: 'own_customers',
    summaryActionView: 'popup_view',
    quotationAccess: true,
    quotationMode: 'view',
    documentAccess: true,
    documentMode: 'view',
    ledgerAccess: false,
    ledgerScope: 'own',
    costAnalysisAccess: false,
    costAnalysisMode: 'view',
    inventoryAccess: false,
    inventoryMode: 'view',
    filesAccess: false,
    filesMode: 'view',
    settingsAccess: false,
    settingsMode: 'view'
  }
];

@Injectable({
  providedIn: 'root'
})
export class RolePermissionService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  // All Role Access Rules signal
  roleRules = signal<RoleAccessRule[]>(DEFAULT_ROLE_RULES);

  // Special User Settings signal (userid -> { isSpecialUser, allowedPartners, assignedPartner })
  specialUsers = signal<SpecialUserSettings>({});

  isLoading = signal<boolean>(false);
  isSaving = signal<boolean>(false);

  // Current active user's rule
  currentRule = computed<RoleAccessRule>(() => {
    const user = this.authService.currentUser();
    if (!user) {
      return DEFAULT_ROLE_RULES.find(r => r.role === 'user') || DEFAULT_ROLE_RULES[0];
    }
    const roleName = (user.role || '').toLowerCase().trim();
    
    // Check if admin or superadmin
    if (roleName === 'admin' || roleName === 'superadmin') {
      return this.roleRules().find(r => r.role.toLowerCase() === roleName) || DEFAULT_ROLE_RULES[0];
    }

    const matched = this.roleRules().find(r => r.role.toLowerCase() === roleName);
    if (matched) return matched;

    // Default fallback
    return {
      role: user.role,
      summaryAccess: false,
      summaryMode: 'default_view',
      summaryScope: 'own_customers',
      summaryActionView: 'popup_view',
      quotationAccess: true,
      quotationMode: 'full',
      documentAccess: true,
      documentMode: 'view',
      ledgerAccess: true,
      ledgerScope: 'own',
      costAnalysisAccess: false,
      costAnalysisMode: 'view',
      inventoryAccess: false,
      inventoryMode: 'view',
      filesAccess: false,
      filesMode: 'view',
      settingsAccess: false,
      settingsMode: 'view'
    };
  });

  // Current user's special user config
  currentUserSpecialConfig = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return null;
    const uid = (user.userid || '').toLowerCase().trim();
    return this.specialUsers()[uid] || null;
  });

  // Helper computed permissions for UI components
  isSummaryAccessible = computed(() => {
    if (this.authService.isAdmin()) return true;
    return this.currentRule().summaryAccess;
  });

  isSummaryDefaultViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return this.currentRule().summaryMode === 'default_view';
  });

  isSummaryOwnOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return this.currentRule().summaryScope === 'own_customers';
  });

  isSummaryActionPopup = computed(() => {
    if (this.authService.isAdmin()) return false;
    return this.currentRule().summaryActionView === 'popup_view';
  });

  isDocumentViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return this.currentRule().documentMode === 'view';
  });

  isLedgerOwnOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return this.currentRule().ledgerScope === 'own';
  });

  isCostAnalysisAccessible = computed(() => {
    if (this.authService.isAdmin()) return true;
    return this.currentRule().costAnalysisAccess ?? false;
  });

  isCostAnalysisViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return (this.currentRule().costAnalysisMode ?? 'view') === 'view';
  });

  isInventoryViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return (this.currentRule().inventoryMode ?? 'view') === 'view';
  });

  isFilesViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return (this.currentRule().filesMode ?? 'view') === 'view';
  });

  isSettingsViewOnly = computed(() => {
    if (this.authService.isAdmin()) return false;
    return (this.currentRule().settingsMode ?? 'view') === 'view';
  });

  currentUserAllowedPartners = computed<string[]>(() => {
    const spec = this.currentUserSpecialConfig();
    if (spec && spec.isSpecialUser && Array.isArray(spec.allowedPartners) && spec.allowedPartners.length > 0) {
      return spec.allowedPartners;
    }
    return [];
  });

  constructor() {
    this.loadRules();
  }

  loadRules(): void {
    this.isLoading.set(true);
    this.http.get<{ Key: string; Value: string }[]>('/api/get?table=settings').pipe(
      catchError(() => of([]))
    ).subscribe(list => {
      this.isLoading.set(false);
      if (Array.isArray(list)) {
        const rulesRow = list.find(s => s.Key === 'RoleAccessRules');
        if (rulesRow && rulesRow.Value) {
          try {
            const parsed: RoleAccessRule[] = JSON.parse(rulesRow.Value);
            if (Array.isArray(parsed) && parsed.length > 0) {
              // Merge with default rules for any missing fields or roles
              const merged = parsed.map(m => {
                const def = DEFAULT_ROLE_RULES.find(d => d.role.toLowerCase() === m.role.toLowerCase());
                return {
                  ...(def || {}),
                  ...m,
                  costAnalysisAccess: m.costAnalysisAccess ?? (def?.costAnalysisAccess ?? false),
                  costAnalysisMode: m.costAnalysisMode ?? (def?.costAnalysisMode ?? 'view'),
                  inventoryMode: m.inventoryMode ?? (def?.inventoryMode ?? 'view'),
                  filesMode: m.filesMode ?? (def?.filesMode ?? 'view'),
                  settingsMode: m.settingsMode ?? (def?.settingsMode ?? 'view')
                };
              });
              DEFAULT_ROLE_RULES.forEach(def => {
                if (!merged.some(m => m.role.toLowerCase() === def.role.toLowerCase())) {
                  merged.push(def);
                }
              });
              this.roleRules.set(merged);
            }
          } catch (e) {
            console.warn('Could not parse RoleAccessRules JSON:', e);
          }
        }

        const specRow = list.find(s => s.Key === 'SpecialUserSettings');
        if (specRow && specRow.Value) {
          try {
            const parsedSpec: SpecialUserSettings = JSON.parse(specRow.Value);
            this.specialUsers.set(parsedSpec || {});
          } catch (e) {
            console.warn('Could not parse SpecialUserSettings JSON:', e);
          }
        }
      }
    });
  }

  saveRules(rules: RoleAccessRule[]): Observable<any> {
    this.isSaving.set(true);
    this.roleRules.set(rules);
    const row = {
      Key: 'RoleAccessRules',
      Value: JSON.stringify(rules)
    };
    return this.http.post('/api/save-table', {
      table: 'settings',
      rows: [row]
    }).pipe(
      tap(() => this.isSaving.set(false))
    );
  }

  saveSpecialUsers(settings: SpecialUserSettings): Observable<any> {
    this.specialUsers.set(settings);
    const row = {
      Key: 'SpecialUserSettings',
      Value: JSON.stringify(settings)
    };
    return this.http.post('/api/save-table', {
      table: 'settings',
      rows: [row]
    });
  }

  getRuleForRole(roleName: string): RoleAccessRule {
    const r = this.roleRules().find(item => item.role.toLowerCase() === roleName.toLowerCase());
    if (r) return { ...r };
    return {
      role: roleName,
      summaryAccess: false,
      summaryMode: 'default_view',
      summaryScope: 'own_customers',
      summaryActionView: 'popup_view',
      quotationAccess: true,
      quotationMode: 'full',
      documentAccess: true,
      documentMode: 'view',
      ledgerAccess: true,
      ledgerScope: 'own',
      costAnalysisAccess: false,
      costAnalysisMode: 'view',
      inventoryAccess: false,
      inventoryMode: 'view',
      filesAccess: false,
      filesMode: 'view',
      settingsAccess: false,
      settingsMode: 'view'
    };
  }

  updateRule(updated: RoleAccessRule): void {
    const list = this.roleRules().map(r => 
      r.role.toLowerCase() === updated.role.toLowerCase() ? updated : r
    );
    if (!list.some(r => r.role.toLowerCase() === updated.role.toLowerCase())) {
      list.push(updated);
    }
    this.roleRules.set(list);
  }
}
