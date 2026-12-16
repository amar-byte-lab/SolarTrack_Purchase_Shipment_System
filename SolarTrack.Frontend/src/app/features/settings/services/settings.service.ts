import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, tap, finalize, catchError, throwError } from 'rxjs';
import { ManagedUser, SettingsState } from '../models/settings.model';

@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  settings = signal<SettingsState>({
    companyName: 'Shri Trutiyadev Solar Enterprises',
    companyEmail: 'shritrutiyadevsolar@gmail.com',
    companyPhone: '8763443172',
    companyGst: '21BWBPM8649F1ZJ',
    defaultGst: 5,
    terms: '',
    bankAcHolder: '',
    bankName: '',
    bankAcNo: '',
    bankBranch: '',
    bankIfsc: '',
    bankBranchIfs: '',
    upiId: '',
    addresses: [],
    subsidies: []
  });

  users = signal<ManagedUser[]>([]);
  roles = signal<string[]>([]);
  isLoading = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  private lastSavedSettings: SettingsState | null = null;

  constructor(private http: HttpClient) {}

  loadAll(): Observable<any> {
    this.isLoading.set(true);
    return forkJoin({
      settingsList: this.http.get<{ Key: string; Value: string }[]>('/api/get?table=settings'),
      authConfig: this.http.get<{ users: ManagedUser[]; roles: string[] }>('/api/auth-config')
    }).pipe(
      finalize(() => this.isLoading.set(false)),
      tap(({ settingsList, authConfig }) => {

        // Process Settings List
        if (settingsList && Array.isArray(settingsList)) {
          const getVal = (key: string, def = '') => settingsList.find(s => s.Key === key)?.Value ?? def;

          let parsedAddresses: string[] = [];
          try {
            parsedAddresses = JSON.parse(getVal('CompanyAddresses', '[]'));
          } catch {}

          let parsedSubsidies: { kw: number; state: number; central: number }[] = [];
          try {
            parsedSubsidies = JSON.parse(getVal('GovtSubsidies', '[]'));
          } catch {}

          const rawBranch = getVal('BankBranch', '');
          const rawIfsc = getVal('BankIFSC', '');
          const rawCombined = getVal('BankBranchIFS', '');

          let parsedBranch = rawBranch;
          let parsedIfsc = rawIfsc;

          if (!parsedBranch && !parsedIfsc && rawCombined) {
            if (rawCombined.includes('&')) {
              const parts = rawCombined.split('&');
              parsedBranch = parts[0].trim();
              parsedIfsc = parts[1].trim();
            } else {
              parsedBranch = rawCombined.trim();
            }
          }

          const loadedSettings: SettingsState = {
            companyName: getVal('CompanyName', 'Shri Trutiyadev Solar Enterprises'),
            companyEmail: getVal('CompanyEmail', 'shritrutiyadevsolar@gmail.com'),
            companyPhone: getVal('CompanyPhone', '8763443172'),
            companyGst: getVal('CompanyGST', '21BWBPM8649F1ZJ'),
            defaultGst: Number(getVal('DefaultGST', '5')) || 5,
            terms: getVal('CompanyTerms', ''),
            bankAcHolder: getVal('BankAcHolder', ''),
            bankName: getVal('BankName', ''),
            bankAcNo: getVal('BankAcNo', ''),
            bankBranch: parsedBranch,
            bankIfsc: parsedIfsc,
            bankBranchIfs: rawCombined || (parsedBranch && parsedIfsc ? `${parsedBranch} & ${parsedIfsc}` : ''),
            upiId: getVal('CompanyUPI', ''),
            addresses: parsedAddresses,
            subsidies: parsedSubsidies
          };
          this.settings.set(loadedSettings);
          this.lastSavedSettings = JSON.parse(JSON.stringify(loadedSettings));
        }

        // Process Auth Config
        if (authConfig) {
          this.users.set(authConfig.users || []);
          this.roles.set(authConfig.roles || ['admin', 'superadmin', 'partner', 'user', 'Employee']);
        }
      })
    );
  }

  saveSettings(): Observable<any> {
    this.isSaving.set(true);
    const s = this.settings();

    const combinedIfs = s.bankBranch && s.bankIfsc 
      ? `${s.bankBranch} & ${s.bankIfsc}` 
      : (s.bankBranch || s.bankIfsc || '');

    const settingsRows = [
      { Key: 'CompanyName', Value: s.companyName },
      { Key: 'CompanyEmail', Value: s.companyEmail },
      { Key: 'CompanyPhone', Value: s.companyPhone },
      { Key: 'CompanyGST', Value: s.companyGst },
      { Key: 'DefaultGST', Value: String(s.defaultGst) },
      { Key: 'CompanyTerms', Value: s.terms },
      { Key: 'BankAcHolder', Value: s.bankAcHolder },
      { Key: 'BankName', Value: s.bankName },
      { Key: 'BankAcNo', Value: s.bankAcNo },
      { Key: 'BankBranch', Value: s.bankBranch },
      { Key: 'BankIFSC', Value: s.bankIfsc },
      { Key: 'BankBranchIFS', Value: combinedIfs },
      { Key: 'CompanyUPI', Value: s.upiId },
      { Key: 'CompanyAddresses', Value: JSON.stringify(s.addresses) },
      { Key: 'GovtSubsidies', Value: JSON.stringify(s.subsidies) }
    ];

    return this.http.post('/api/insert-batch?table=settings', settingsRows).pipe(
      tap(() => {
        this.lastSavedSettings = JSON.parse(JSON.stringify(s));
      }),
      finalize(() => this.isSaving.set(false))
    );
  }

  getSettingsDiff(current: SettingsState): { field: string; oldVal?: string | null; newVal?: string | null }[] {
    const prev = this.lastSavedSettings;
    if (!prev) {
      return [{ field: 'Company Profile & Settings', oldVal: null, newVal: 'Saved configuration' }];
    }

    const changes: { field: string; oldVal?: string | null; newVal?: string | null }[] = [];
    const check = (label: string, oldV: any, newV: any) => {
      const o = String(oldV ?? '').trim();
      const n = String(newV ?? '').trim();
      if (o !== n) {
        changes.push({ field: label, oldVal: o || '(empty)', newVal: n || '(empty)' });
      }
    };

    check('Company Name', prev.companyName, current.companyName);
    check('Company Email', prev.companyEmail, current.companyEmail);
    check('Company Phone', prev.companyPhone, current.companyPhone);
    check('Company GST', prev.companyGst, current.companyGst);
    check('Default GST (%)', prev.defaultGst, current.defaultGst);
    check('Bank A/c Holder', prev.bankAcHolder, current.bankAcHolder);
    check('Bank Name', prev.bankName, current.bankName);
    check('Bank A/c No', prev.bankAcNo, current.bankAcNo);
    check('Bank Branch', prev.bankBranch, current.bankBranch);
    check('Bank IFSC', prev.bankIfsc, current.bankIfsc);
    check('UPI ID', prev.upiId, current.upiId);
    check('Terms & Conditions', prev.terms, current.terms);

    const prevAddr = JSON.stringify(prev.addresses || []);
    const currAddr = JSON.stringify(current.addresses || []);
    if (prevAddr !== currAddr) {
      changes.push({
        field: 'Office Addresses',
        oldVal: `${(prev.addresses || []).length} address(es)`,
        newVal: `${(current.addresses || []).length} address(es)`
      });
    }

    const prevSub = JSON.stringify(prev.subsidies || []);
    const currSub = JSON.stringify(current.subsidies || []);
    if (prevSub !== currSub) {
      changes.push({
        field: 'Government Subsidies',
        oldVal: `${(prev.subsidies || []).length} slab(s)`,
        newVal: `${(current.subsidies || []).length} slab(s)`
      });
    }

    return changes.length > 0
      ? changes
      : [{ field: 'Company Profile & Settings', oldVal: null, newVal: 'Saved configuration' }];
  }

  saveAuthConfig(): Observable<any> {
    return this.http.post('/api/auth-config', {
      users: this.users(),
      roles: this.roles()
    });
  }

  private commitAuthConfig(nextUsers: ManagedUser[], nextRoles: string[]): Observable<any> {
    const prevUsers = this.users();
    const prevRoles = this.roles();
    this.users.set(nextUsers);
    this.roles.set(nextRoles);

    return this.saveAuthConfig().pipe(
      catchError(err => {
        this.users.set(prevUsers);
        this.roles.set(prevRoles);
        return throwError(() => err);
      })
    );
  }

  addUser(user: ManagedUser): Observable<any> {
    const normalized: ManagedUser = {
      ...user,
      userid: user.userid.trim().toLowerCase(),
      username: user.username.trim(),
      email: user.email.trim()
    };
    return this.commitAuthConfig([...this.users(), normalized], this.roles());
  }

  updateUser(userid: string, updated: ManagedUser): Observable<any> {
    const targetId = userid.trim().toLowerCase();
    const normalized: ManagedUser = {
      ...updated,
      userid: targetId,
      username: updated.username.trim(),
      email: updated.email.trim()
    };
    const nextUsers = this.users().map(u =>
      u.userid.trim().toLowerCase() === targetId ? normalized : u
    );
    return this.commitAuthConfig(nextUsers, this.roles());
  }

  deleteUser(userid: string): Observable<any> {
    const targetId = userid.trim().toLowerCase();
    const nextUsers = this.users().filter(u => u.userid.trim().toLowerCase() !== targetId);
    return this.commitAuthConfig(nextUsers, this.roles());
  }

  addRole(role: string): Observable<any> {
    const trimmed = role.trim();
    const nextRoles = this.roles().some(r => r.toLowerCase() === trimmed.toLowerCase())
      ? this.roles()
      : [...this.roles(), trimmed];
    return this.commitAuthConfig(this.users(), nextRoles);
  }

  deleteRole(role: string): Observable<any> {
    const target = role.trim().toLowerCase();
    const nextRoles = this.roles().filter(r => r.toLowerCase() !== target);
    return this.commitAuthConfig(this.users(), nextRoles);
  }

  // --- Database Backup & Export Operations ---
  getBackupInfo(): Observable<{
    success: boolean;
    dbStatus: any;
    tables: Record<string, number>;
    totalTables: number;
    totalRecords: number;
    totalFiles: number;
    totalFileSizeBytes: number;
    totalFileSizeFormatted: string;
    generatedAt: string;
  }> {
    return this.http.get<any>('/api/backup/info');
  }

  downloadSqlBackup(): Observable<Blob> {
    return this.http.get('/api/backup/sql', { responseType: 'blob' });
  }

  downloadZipBackup(): Observable<Blob> {
    return this.http.get('/api/backup/zip', { responseType: 'blob' });
  }

  downloadBlobAsFile(blob: Blob, fileName: string): void {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(link);
  }
}
