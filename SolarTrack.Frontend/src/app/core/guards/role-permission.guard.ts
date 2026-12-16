import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, take } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { RolePermissionService } from '../services/role-permission.service';
import { RoleAccessRule } from '../models/role-permission.model';

export const rolePermissionGuard = (permissionKey: keyof Pick<
  RoleAccessRule,
  'summaryAccess' | 'quotationAccess' | 'documentAccess' | 'ledgerAccess' | 'costAnalysisAccess' | 'inventoryAccess' | 'filesAccess' | 'settingsAccess'
>): CanActivateFn => {
  return () => {
    const authService = inject(AuthService);
    const rolePermissionService = inject(RolePermissionService);
    const router = inject(Router);

    if (authService.isAdmin()) {
      return true;
    }

    const checkAccess = (): boolean => {
      const rule = rolePermissionService.currentRule();
      return Boolean(rule[permissionKey]);
    };

    if (!rolePermissionService.isLoading()) {
      return checkAccess() ? true : router.createUrlTree(['/quotation']);
    }

    return toObservable(rolePermissionService.isLoading).pipe(
      filter(loading => !loading),
      take(1),
      map(() => (checkAccess() ? true : router.createUrlTree(['/quotation'])))
    );
  };
};
