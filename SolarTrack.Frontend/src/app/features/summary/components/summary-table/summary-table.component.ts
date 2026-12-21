import { Component, inject, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { switchMap } from 'rxjs';
import { SummaryService } from '../../../../core/services/summary.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { AuthService } from '../../../../core/services/auth.service';
import { RolePermissionService } from '../../../../core/services/role-permission.service';
import { ConfirmDialogService } from '../../../../shared/services/confirm-dialog.service';
import { CustomerModalComponent } from '../../../../shared/components/customer-modal/customer-modal.component';
import { WorkflowModalComponent } from '../../../../shared/components/workflow-modal/workflow-modal.component';
import { CustomerHistoryModalComponent } from '../../../../shared/components/customer-history-modal/customer-history-modal.component';
import { PaymentHistoryModalComponent } from '../../../../shared/components/payment-history-modal/payment-history-modal.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { InstallmentRow, SummaryTableRow, SummaryGroup } from '../../../../core/models/summary.model';

@Component({
  selector: 'app-summary-table',
  standalone: true,
  imports: [CommonModule, FormsModule, CustomerModalComponent, WorkflowModalComponent, CustomerHistoryModalComponent, PaymentHistoryModalComponent, IconComponent],
  templateUrl: './summary-table.component.html',
  styleUrls: ['./summary-table.component.scss']
})
export class SummaryTableComponent {
  summaryService = inject(SummaryService);
  toastService = inject(ToastService);
  authService = inject(AuthService);
  rolePermissionService = inject(RolePermissionService);
  confirmDialogService = inject(ConfirmDialogService);

  // Exclude selection tracking
  selectedSlNos = signal<Set<number>>(new Set());

  // Active open section - only ONE section can be open at a time (null means all collapsed)
  activeOpenGroup = signal<string | null>(null);

  // Active / marked row tracking (persists even after workflow modal closes)
  markedRowSlNo = signal<number | null>(null);

  // UI Dropdown states
  isExcludedMenuOpen = false;
  isColumnsMenuOpen = false;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.sum-columns-dropdown-container')) {
      this.isColumnsMenuOpen = false;
    }
    if (!target.closest('.sum-excluded-dropdown-container')) {
      this.isExcludedMenuOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isColumnsMenuOpen = false;
    this.isExcludedMenuOpen = false;
  }

  // Status Edit column state
  editingStatusSlNo = signal<number | null>(null);
  statusEditDrafts: { [slNo: number]: string } = {};
  savingStatusSlNos = signal<Set<number>>(new Set());

  // Customer Cost + Amount Input column state (single tick icon to save both)
  costInputDrafts: { [slNo: number]: number | string } = {};
  amountInputDrafts: { [slNo: number]: number | string | undefined } = {};
  savingCostAmountSlNos = signal<Set<number>>(new Set());

  // Set Details (Panel Name & Inverter Name) column state
  editingPanelSlNo = signal<number | null>(null);
  panelEditDrafts: { [slNo: number]: string } = {};
  savingPanelSlNos = signal<Set<number>>(new Set());

  editingInverterSlNo = signal<number | null>(null);
  inverterEditDrafts: { [slNo: number]: string } = {};
  savingInverterSlNos = signal<Set<number>>(new Set());

  // Broker Name column state
  editingBrokerSlNo = signal<number | null>(null);
  brokerEditDrafts: { [slNo: number]: string } = {};
  savingBrokerSlNos = signal<Set<number>>(new Set());

  // NetMeter inline column state (shown when NetMeter checkbox is checked)
  editingNetMeterSlNo = signal<number | null>(null);
  netMeterDrafts: { [slNo: number]: number | string } = {};
  savingNetMeterSlNos = signal<Set<number>>(new Set());

  readonly statusOptions: string[] = [
    'Login',
    'Agreement',
    'Dispatched',
    'Installation',
    'Inspection',
    'Connection',
    'Subsidy'
  ];

  // Customer Edit Modal State
  isEditModalOpen = false;
  selectedCustomerForEdit: InstallmentRow | null = null;

  // Customer Workflow & Payment Modal State
  isWorkflowModalOpen = false;
  selectedCustomerForWorkflow: InstallmentRow | null = null;
  workflowModalTab: 'process' | 'payment' = 'process';

  // Customer Status & Payment History Modal State
  isHistoryModalOpen = false;
  selectedRowForHistory: SummaryTableRow | null = null;

  // Payment History Edit Modal State (opened from Paid column edit icon)
  isPaymentHistoryModalOpen = false;
  selectedRowForPaymentHistory: SummaryTableRow | null = null;

  openPaymentHistory(item: SummaryTableRow): void {
    this.selectedRowForPaymentHistory = item;
    this.isPaymentHistoryModalOpen = true;
  }

  closePaymentHistory(): void {
    this.isPaymentHistoryModalOpen = false;
    this.selectedRowForPaymentHistory = null;
  }

  onPaymentHistoryUpdated(): void {
    if (this.selectedRowForPaymentHistory) {
      const slNo = this.selectedRowForPaymentHistory.slNo;
      const updated = this.summaryService.filteredRows().find(r => r.slNo === slNo);
      if (updated) {
        this.selectedRowForPaymentHistory = updated;
      }
    }
  }

  openCustomerHistory(item: SummaryTableRow): void {
    this.selectedRowForHistory = item;
    this.isHistoryModalOpen = true;
  }

  closeCustomerHistory(): void {
    this.isHistoryModalOpen = false;
    this.selectedRowForHistory = null;
  }

  // Collapse / Expand helpers - Accordion behavior (only one section open at a time)
  toggleGroupCollapse(groupName: string): void {
    if (this.activeOpenGroup() === groupName) {
      this.activeOpenGroup.set(null); // click currently open group to collapse it
    } else {
      this.activeOpenGroup.set(groupName); // open only this group, automatically closing others
    }
  }

  isGroupCollapsed(groupName: string): boolean {
    return this.activeOpenGroup() !== groupName;
  }

  markRow(slNo: number): void {
    this.markedRowSlNo.set(slNo);
  }

  get isAllSelected(): boolean {
    const rows = this.summaryService.filteredRows();
    if (rows.length === 0) return false;
    const selected = this.selectedSlNos();
    return rows.every(r => selected.has(r.slNo));
  }

  toggleSelectAll(checked: boolean): void {
    if (checked) {
      const allIds = this.summaryService.filteredRows().map(r => r.slNo);
      this.selectedSlNos.set(new Set(allIds));
    } else {
      this.selectedSlNos.set(new Set());
    }
  }

  toggleGroupSelect(grp: SummaryGroup, checked: boolean): void {
    const current = new Set(this.selectedSlNos());
    grp.list.forEach(item => {
      if (checked) current.add(item.slNo);
      else current.delete(item.slNo);
    });
    this.selectedSlNos.set(current);
  }

  isGroupAllSelected(grp: SummaryGroup): boolean {
    if (grp.list.length === 0) return false;
    const selected = this.selectedSlNos();
    return grp.list.every(item => selected.has(item.slNo));
  }

  toggleRowSelection(slNo: number, event: Event): void {
    event.stopPropagation();
    const current = new Set(this.selectedSlNos());
    if (current.has(slNo)) {
      current.delete(slNo);
    } else {
      current.add(slNo);
    }
    this.selectedSlNos.set(current);
  }

  isRowSelected(slNo: number): boolean {
    return this.selectedSlNos().has(slNo);
  }

  excludeSelected(): void {
    const ids = Array.from(this.selectedSlNos());
    if (ids.length > 0) {
      this.summaryService.excludeRows(ids);
      this.selectedSlNos.set(new Set());
      this.toastService.show('Selected customer(s) excluded from summary.', 'info');
    }
  }

  restoreRow(slNo: number): void {
    this.summaryService.restoreRow(slNo);
    this.toastService.show('Customer returned to summary table.', 'success');
  }

  restoreAllExcluded(): void {
    this.summaryService.restoreAllExcluded();
    this.isExcludedMenuOpen = false;
    this.toastService.show('All excluded customers returned to summary table.', 'success');
  }

  isColumnVisible(key: string): boolean {
    if (key === 'customer') return true;
    const col = this.summaryService.columns().find(c => c.key === key);
    return col?.visible ?? false;
  }

  get visibleColumnsCount(): number {
    let count = 2; // SL. + Customer: Status are always visible
    if (this.isColumnVisible('status')) count += 2; // Delayed from Login Date (Days), StatusEdit
    if (this.summaryService.showNetMeterColumn()) count += 1;
    if (this.isColumnVisible('payments')) count += 1; // Customer Cost (visible when Payment is checked)
    count += 1; // Paid / Pending (always visible)
    if (this.isColumnVisible('setDetails')) count += 2; // Panel Name, Inverter Name
    if (this.isColumnVisible('brokerName')) count += 1; // Broker Name
    if (this.isColumnVisible('contactNumber')) count += 1; // Contact Number
    if (this.isColumnVisible('excelStatus')) count += 1; // ExcelStatus (read-only)
    return count;
  }

  // Status Edit column helpers
  isStatusEditing(slNo: number): boolean {
    return this.editingStatusSlNo() === slNo;
  }

  isSavingStatus(slNo: number): boolean {
    return this.savingStatusSlNos().has(slNo);
  }

  getStatusDraftValue(item: SummaryTableRow): string {
    const draft = this.statusEditDrafts[item.slNo];
    if (draft) return draft;
    return item.stageName;
  }

  onStatusSelectChange(slNo: number, newStatus: string): void {
    this.statusEditDrafts[slNo] = newStatus;
  }

  startStatusEdit(item: SummaryTableRow): void {
    this.statusEditDrafts[item.slNo] = item.stageName;
    this.editingStatusSlNo.set(item.slNo);
  }

  cancelStatusEdit(slNo: number): void {
    delete this.statusEditDrafts[slNo];
    if (this.editingStatusSlNo() === slNo) {
      this.editingStatusSlNo.set(null);
    }
  }

  saveStatusEdit(item: SummaryTableRow): void {
    const slNo = item.slNo;
    const newStatus = this.statusEditDrafts[slNo];
    if (!newStatus) return;

    const currentSaving = new Set(this.savingStatusSlNos());
    currentSaving.add(slNo);
    this.savingStatusSlNos.set(currentSaving);

    this.summaryService.updateWorkflowStatus(slNo, newStatus).subscribe({
      next: () => {
        const saving = new Set(this.savingStatusSlNos());
        saving.delete(slNo);
        this.savingStatusSlNos.set(saving);

        this.cancelStatusEdit(slNo);
        const d = new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const dateStr = `${day}-${month}-${year}`;
        this.toastService.success(`Status updated to "${newStatus}" with date (${dateStr}) successfully!`);
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingStatusSlNos());
        saving.delete(slNo);
        this.savingStatusSlNos.set(saving);
        this.toastService.error('Error updating status: ' + (err.message || 'Server error'));
      }
    });
  }

  trackBySlNo(_index: number, item: SummaryTableRow): number {
    return item.slNo;
  }

  // Customer Cost + Amount Input helpers
  getCostInputValue(item: SummaryTableRow): number | string {
    if (Object.prototype.hasOwnProperty.call(this.costInputDrafts, item.slNo)) {
      return this.costInputDrafts[item.slNo];
    }
    return item.fin.turnover;
  }

  onCostInputChange(slNo: number, val: number | string): void {
    this.costInputDrafts[slNo] = val;
  }

  onAmountInputChange(slNo: number, val: number | string): void {
    this.amountInputDrafts[slNo] = val;
  }

  getLivePending(item: SummaryTableRow): number {
    const hasCostDraft = Object.prototype.hasOwnProperty.call(this.costInputDrafts, item.slNo);
    const rawCost = hasCostDraft ? this.costInputDrafts[item.slNo] : item.fin.turnover;
    const cost = (rawCost === '' || rawCost === null || rawCost === undefined) ? 0 : Number(rawCost);

    const rawAmt = this.amountInputDrafts[item.slNo];
    const addedAmt = (rawAmt === '' || rawAmt === null || rawAmt === undefined) ? 0 : Number(rawAmt);

    const effectiveCost = isNaN(cost) ? Number(item.fin.turnover || 0) : cost;
    const effectiveAdded = isNaN(addedAmt) ? 0 : addedAmt;
    return Math.max(0, Math.round((effectiveCost - (Number(item.fin.paid || 0) + effectiveAdded)) * 100) / 100);
  }

  isSavingCostAmount(slNo: number): boolean {
    return this.savingCostAmountSlNos().has(slNo);
  }

  saveCostAndAmount(item: SummaryTableRow): void {
    const slNo = item.slNo;
    if (this.isSavingCostAmount(slNo)) return;

    const rawCost = this.getCostInputValue(item);
    const newCost = (rawCost === '' || rawCost === null || rawCost === undefined) ? 0 : Number(rawCost);
    if (isNaN(newCost) || newCost < 0) {
      this.toastService.warning('Please enter a valid Customer Cost amount.');
      return;
    }

    const rawAmt = this.amountInputDrafts[slNo];
    const addedAmount = (rawAmt === '' || rawAmt === null || rawAmt === undefined) ? 0 : Number(rawAmt);
    if (isNaN(addedAmount) || addedAmount < 0) {
      this.toastService.warning('Please enter a valid payment amount.');
      return;
    }

    const costChanged = newCost !== Number(item.fin.turnover || 0);
    const hasAddedAmount = addedAmount > 0;
    if (!costChanged && !hasAddedAmount) {
      this.toastService.info('No changes to save.');
      return;
    }

    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const today = `${year}-${month}-${day}`;

    const currentSaving = new Set(this.savingCostAmountSlNos());
    currentSaving.add(slNo);
    this.savingCostAmountSlNos.set(currentSaving);

    const save$ = (costChanged && hasAddedAmount)
      ? this.summaryService.saveCustomerCost(slNo, newCost).pipe(
          switchMap(() => this.summaryService.addCustomerPaymentTxn(slNo, addedAmount, today, 'Customer Payment (Summary)', false))
        )
      : costChanged
        ? this.summaryService.saveCustomerCost(slNo, newCost)
        : this.summaryService.addCustomerPaymentTxn(slNo, addedAmount, today, 'Customer Payment (Summary)', false);

    save$.subscribe({
      next: () => {
        const saving = new Set(this.savingCostAmountSlNos());
        saving.delete(slNo);
        this.savingCostAmountSlNos.set(saving);

        delete this.costInputDrafts[slNo];
        delete this.amountInputDrafts[slNo];

        if (costChanged && hasAddedAmount) {
          this.toastService.success(`Customer Cost (${this.fmtCurr(newCost)}) & Payment (${this.fmtCurr(addedAmount)}) saved!`);
        } else if (costChanged) {
          this.toastService.success(`Customer Cost updated to ${this.fmtCurr(newCost)}!`);
        } else {
          this.toastService.success(`Payment of ${this.fmtCurr(addedAmount)} saved!`);
        }
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingCostAmountSlNos());
        saving.delete(slNo);
        this.savingCostAmountSlNos.set(saving);
        this.toastService.error('Error saving Customer Cost / Payment: ' + (err.message || 'Server error'));
      }
    });
  }

  // NetMeter inline column helpers
  isNetMeterEditing(slNo: number): boolean {
    return this.editingNetMeterSlNo() === slNo;
  }

  isSavingNetMeter(slNo: number): boolean {
    return this.savingNetMeterSlNos().has(slNo);
  }

  startNetMeterEdit(item: SummaryTableRow): void {
    this.netMeterDrafts[item.slNo] = item.fin.meter;
    this.editingNetMeterSlNo.set(item.slNo);
  }

  cancelNetMeterEdit(slNo: number): void {
    delete this.netMeterDrafts[slNo];
    if (this.editingNetMeterSlNo() === slNo) {
      this.editingNetMeterSlNo.set(null);
    }
  }

  saveNetMeterRow(item: SummaryTableRow): void {
    const slNo = item.slNo;
    const rawVal = this.netMeterDrafts[slNo];
    const amount = (rawVal === '' || rawVal === null || rawVal === undefined) ? 0 : Number(rawVal);
    if (isNaN(amount) || amount < 0) {
      this.toastService.warning('Please enter a valid NetMeter amount.');
      return;
    }

    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const today = `${year}-${month}-${day}`;

    const isPaid = amount > 0;
    const dateVal = isPaid ? (item.row.NetMeterDate || today) : '';

    const currentSaving = new Set(this.savingNetMeterSlNos());
    currentSaving.add(slNo);
    this.savingNetMeterSlNos.set(currentSaving);

    this.summaryService.saveNetMeter(slNo, amount, dateVal, isPaid).subscribe({
      next: () => {
        const saving = new Set(this.savingNetMeterSlNos());
        saving.delete(slNo);
        this.savingNetMeterSlNos.set(saving);

        this.cancelNetMeterEdit(slNo);
        this.toastService.success(`NetMeter updated to ${this.fmtCurr(amount)} successfully!`);
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingNetMeterSlNos());
        saving.delete(slNo);
        this.savingNetMeterSlNos.set(saving);
        this.toastService.error('Error updating NetMeter: ' + (err.message || 'Server error'));
      }
    });
  }

  // Panel Name Edit helpers
  isPanelEditing(slNo: number): boolean {
    return this.editingPanelSlNo() === slNo;
  }

  isSavingPanel(slNo: number): boolean {
    return this.savingPanelSlNos().has(slNo);
  }

  startPanelEdit(item: SummaryTableRow): void {
    const val = (!item.pvModuleMake || item.pvModuleMake === '—' || item.pvModuleMake === '-') ? '' : item.pvModuleMake;
    this.panelEditDrafts[item.slNo] = val;
    this.editingPanelSlNo.set(item.slNo);
  }

  cancelPanelEdit(slNo: number): void {
    delete this.panelEditDrafts[slNo];
    if (this.editingPanelSlNo() === slNo) {
      this.editingPanelSlNo.set(null);
    }
  }

  savePanelEdit(item: SummaryTableRow): void {
    const slNo = item.slNo;
    const panelMake = (this.panelEditDrafts[slNo] || '').trim();
    const currentSaving = new Set(this.savingPanelSlNos());
    currentSaving.add(slNo);
    this.savingPanelSlNos.set(currentSaving);

    this.summaryService.saveBrandSpecs(slNo, { panelMake }).subscribe({
      next: () => {
        const saving = new Set(this.savingPanelSlNos());
        saving.delete(slNo);
        this.savingPanelSlNos.set(saving);

        this.cancelPanelEdit(slNo);
        this.toastService.success(`Panel Name updated for "${item.name}".`);
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingPanelSlNos());
        saving.delete(slNo);
        this.savingPanelSlNos.set(saving);
        this.toastService.error('Error updating Panel Name: ' + (err.message || 'Server error'));
      }
    });
  }

  // Inverter Name Edit helpers
  isInverterEditing(slNo: number): boolean {
    return this.editingInverterSlNo() === slNo;
  }

  isSavingInverter(slNo: number): boolean {
    return this.savingInverterSlNos().has(slNo);
  }

  startInverterEdit(item: SummaryTableRow): void {
    const val = (!item.inverterMake || item.inverterMake === '—' || item.inverterMake === '-') ? '' : item.inverterMake;
    this.inverterEditDrafts[item.slNo] = val;
    this.editingInverterSlNo.set(item.slNo);
  }

  cancelInverterEdit(slNo: number): void {
    delete this.inverterEditDrafts[slNo];
    if (this.editingInverterSlNo() === slNo) {
      this.editingInverterSlNo.set(null);
    }
  }

  saveInverterEdit(item: SummaryTableRow): void {
    const slNo = item.slNo;
    const inverterMake = (this.inverterEditDrafts[slNo] || '').trim();
    const currentSaving = new Set(this.savingInverterSlNos());
    currentSaving.add(slNo);
    this.savingInverterSlNos.set(currentSaving);

    this.summaryService.saveBrandSpecs(slNo, { inverterMake }).subscribe({
      next: () => {
        const saving = new Set(this.savingInverterSlNos());
        saving.delete(slNo);
        this.savingInverterSlNos.set(saving);

        this.cancelInverterEdit(slNo);
        this.toastService.success(`Inverter Name updated for "${item.name}".`);
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingInverterSlNos());
        saving.delete(slNo);
        this.savingInverterSlNos.set(saving);
        this.toastService.error('Error updating Inverter Name: ' + (err.message || 'Server error'));
      }
    });
  }

  // Broker Name Edit helpers
  isBrokerEditing(slNo: number): boolean {
    return this.editingBrokerSlNo() === slNo;
  }

  isSavingBroker(slNo: number): boolean {
    return this.savingBrokerSlNos().has(slNo);
  }

  getBrokerDraftValue(item: SummaryTableRow): string {
    if (this.isBrokerEditing(item.slNo)) {
      return this.brokerEditDrafts[item.slNo] ?? '';
    }
    return (item.brokerName || '').trim();
  }

  onBrokerSelectChange(slNo: number, newBroker: string): void {
    this.brokerEditDrafts[slNo] = newBroker;
  }

  getBrokerOptions(item: SummaryTableRow): string[] {
    const list = this.summaryService.partnerList();
    const current = (item.brokerName || '').trim();
    if (current && !list.includes(current)) {
      return [current, ...list];
    }
    return list;
  }

  startBrokerEdit(item: SummaryTableRow): void {
    this.brokerEditDrafts[item.slNo] = (item.brokerName || '').trim();
    this.editingBrokerSlNo.set(item.slNo);
  }

  cancelBrokerEdit(slNo: number): void {
    delete this.brokerEditDrafts[slNo];
    if (this.editingBrokerSlNo() === slNo) {
      this.editingBrokerSlNo.set(null);
    }
  }

  saveBrokerEdit(item: SummaryTableRow): void {
    const slNo = item.slNo;
    const newBroker = (this.brokerEditDrafts[slNo] || '').trim();

    const currentSaving = new Set(this.savingBrokerSlNos());
    currentSaving.add(slNo);
    this.savingBrokerSlNos.set(currentSaving);

    this.summaryService.updateCustomer(slNo, { BrokerName: newBroker }).subscribe({
      next: () => {
        const saving = new Set(this.savingBrokerSlNos());
        saving.delete(slNo);
        this.savingBrokerSlNos.set(saving);

        this.summaryService.patchRawInstallment(slNo, { BrokerName: newBroker });
        this.cancelBrokerEdit(slNo);
        this.toastService.success(`Broker updated to "${newBroker || '(No Broker)'}" for "${item.name}".`);
        this.summaryService.loadAllData().subscribe();
      },
      error: (err) => {
        const saving = new Set(this.savingBrokerSlNos());
        saving.delete(slNo);
        this.savingBrokerSlNos.set(saving);
        this.toastService.error('Error updating Broker: ' + (err.message || 'Server error'));
      }
    });
  }

  openEditCustomer(row: InstallmentRow): void {
    if (!this.authService.isAdmin() && !this.rolePermissionService.isSummaryActionPopup()) return;
    this.markedRowSlNo.set(row.SlNo);
    this.selectedCustomerForEdit = row;
    this.isEditModalOpen = true;
  }

  closeEditModal(): void {
    this.isEditModalOpen = false;
    this.selectedCustomerForEdit = null;
  }

  onCustomerSaved(savedRow: InstallmentRow): void {
    this.closeEditModal();
  }

  openWorkflowModal(row: InstallmentRow, tab: 'process' | 'payment' = 'process'): void {
    if (!this.authService.isAdmin()) return;
    this.markedRowSlNo.set(row.SlNo);
    this.selectedCustomerForWorkflow = row;
    this.workflowModalTab = tab;
    this.isWorkflowModalOpen = true;
  }

  closeWorkflowModal(): void {
    this.isWorkflowModalOpen = false;
    this.selectedCustomerForWorkflow = null;
    // Note: markedRowSlNo is intentionally NOT cleared, so the row remains marked after popup closes
  }

  onWorkflowModalUpdated(): void {
    if (this.selectedCustomerForWorkflow) {
      const slNo = this.selectedCustomerForWorkflow.SlNo;
      const found = this.summaryService.rawInstallments().find(r => Number(r.SlNo) === Number(slNo));
      if (found) {
        this.selectedCustomerForWorkflow = { ...found };
      }
    }
  }

  deactivateCustomer(row: InstallmentRow): void {
    const desc = row.Name ? `${row.Name}${row.District ? ' (' + row.District + ')' : ''}` : `Sl No. ${row.SlNo}`;
    this.confirmDialogService.confirm({
      title: 'Confirm Deactivation',
      message: `Are you sure you want to deactivate customer ${desc}?`,
      confirmText: 'Deactivate',
      isDanger: true
    }).then(confirmed => {
      if (confirmed) {
        this.summaryService.deactivateCustomer(row.SlNo).subscribe({
          next: () => {
            this.toastService.success('Customer deactivated successfully.');
            this.summaryService.loadAllData().subscribe();
          },
          error: (err) => {
            this.toastService.error('Error deactivating customer: ' + (err.message || 'Server error'));
          }
        });
      }
    });
  }

  removeCustomer(row: InstallmentRow): void {
    const desc = row.Name ? `${row.Name}${row.District ? ' (' + row.District + ')' : ''}` : `Sl No. ${row.SlNo}`;
    this.confirmDialogService.confirm({
      title: 'Confirm Customer Removal',
      message: `Are you sure you want to permanently delete customer ${desc}? This action cannot be undone.`,
      confirmText: 'Delete Permanently',
      isDanger: true
    }).then(confirmed => {
      if (confirmed) {
        this.summaryService.deleteCustomer(row.SlNo).subscribe({
          next: () => {
            this.toastService.success('Customer deleted successfully.');
            this.summaryService.loadAllData().subscribe();
          },
          error: (err) => {
            this.toastService.error('Error deleting customer: ' + (err.message || 'Server error'));
          }
        });
      }
    });
  }

  toggleColumn(key: string, checked: boolean): void {
    this.summaryService.toggleColumn(key, checked);
  }

  selectAllColumns(): void {
    this.summaryService.setAllColumns(true);
  }

  deselectAllColumns(): void {
    this.summaryService.setAllColumns(false);
  }

  resetDefaultColumns(): void {
    this.summaryService.resetDefaultColumns();
  }

  onCommentChange(slNo: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input) {
      this.summaryService.saveComment(slNo, input.value).subscribe({
        error: () => this.toastService.error('Failed to save comment.')
      });
    }
  }

  copyFormattedSummary(): void {
    const groups = this.summaryService.groupedRows();
    const filteredList = this.summaryService.filteredRows();
    if (filteredList.length === 0) {
      this.toastService.show('No customers to copy.', 'warning');
      return;
    }

    const activeGroups = groups.filter(grp => grp.list.length > 0);
    const hasMultipleGroups = activeGroups.length > 1;
    let serialNo = 1;

    type TableRowData =
      | { type: 'group'; title: string }
      | { type: 'data'; cells: [string, string, string, string, string, string]; highlight: 'installation' | 'uploadAgreement' | null };

    const bodyRows: TableRowData[] = [];

    activeGroups.forEach(grp => {
      if (hasMultipleGroups) {
        bodyRows.push({ type: 'group', title: `${grp.name} (${grp.list.length})` });
      }

      grp.list.forEach(item => {
        const custName = item.name || 'Unnamed';
        const delay = this.getDelayInfo(item);
        const delayText = delay
          ? `${delay.totalDays} ${delay.totalDays === 1 ? 'Day' : 'Days'} (${delay.dateStr})`
          : '—';
        const statusDelay = `(${item.stageName || 'N/A'} - ${delayText})`;
        const excelStatus = item.excelStatus || '—';
        const pendingAmt = this.fmtCurr(item.fin.unpaid);
        const mobileNo = item.mobile || '—';

        const normExcelStatus = excelStatus.toLowerCase();
        let highlight: 'installation' | 'uploadAgreement' | null = null;
        if (normExcelStatus.includes('installation') && normExcelStatus.includes('pending')) {
          highlight = 'installation';
        } else if (normExcelStatus.includes('upload agreement') && normExcelStatus.includes('pending')) {
          highlight = 'uploadAgreement';
        }

        bodyRows.push({
          type: 'data',
          cells: [`${serialNo}`, custName, statusDelay, excelStatus, pendingAmt, mobileNo],
          highlight
        });
        serialNo++;
      });
    });

    const tot = this.summaryService.totals();
    const totalPendingText = this.fmtCurr(tot.unpaid);

    const headers = ['#', 'Customer Name', 'Status - Delayed from Login Date', 'ExcelStatus', 'Pending', 'Mobile Number'];
    const fontRegular = '600 18px "Segoe UI", Arial, sans-serif';
    const fontBold = 'bold 18px "Segoe UI", Arial, sans-serif';
    const fontHeader = 'bold 19px "Segoe UI", Arial, sans-serif';

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) {
      this.toastService.error('Could not generate table image.');
      return;
    }

    const padX = 18;
    const colWidths = headers.map((h) => {
      mCtx.font = fontHeader;
      return mCtx.measureText(h).width + padX * 2;
    });

    mCtx.font = fontRegular;
    bodyRows.forEach(r => {
      if (r.type === 'data') {
        r.cells.forEach((cell, idx) => {
          mCtx.font = (idx === 4 || (idx === 3 && r.highlight)) ? fontBold : fontRegular;
          const w = mCtx.measureText(cell).width + padX * 2;
          if (w > colWidths[idx]) colWidths[idx] = w;
        });
      }
    });

    mCtx.font = fontBold;
    const totalValWidth = mCtx.measureText(totalPendingText).width + padX * 2;
    if (totalValWidth > colWidths[4]) colWidths[4] = totalValWidth;
    colWidths[0] = Math.max(colWidths[0], 56);

    const tableWidth = Math.ceil(colWidths.reduce((a, b) => a + b, 0));
    const rowHeight = 44;
    const headerHeight = 50;
    const groupHeight = 38;
    const footerHeight = 48;
    const outerPad = 16;

    const totalRowsHeight = bodyRows.reduce((sum, r) => sum + (r.type === 'group' ? groupHeight : rowHeight), 0);
    const canvasWidth = tableWidth + outerPad * 2;
    const canvasHeight = headerHeight + totalRowsHeight + footerHeight + outerPad * 2;

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth * scale;
    canvas.height = canvasHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.toastService.error('Could not generate table image.');
      return;
    }

    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';

    // Outer white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const startX = outerPad;
    let curY = outerPad;

    // Draw Header Row
    ctx.fillStyle = '#182113';
    ctx.fillRect(startX, curY, tableWidth, headerHeight);
    ctx.font = fontHeader;
    ctx.fillStyle = '#ffffff';

    let curX = startX;
    headers.forEach((h, idx) => {
      const w = colWidths[idx];
      if (idx === 0) {
        ctx.textAlign = 'center';
        ctx.fillText(h, curX + w / 2, curY + headerHeight / 2);
      } else if (idx === 4) {
        ctx.textAlign = 'right';
        ctx.fillText(h, curX + w - padX, curY + headerHeight / 2);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(h, curX + padX, curY + headerHeight / 2);
      }
      curX += w;
    });

    // Header vertical dividers
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    curX = startX;
    for (let i = 0; i < colWidths.length - 1; i++) {
      curX += colWidths[i];
      ctx.beginPath();
      ctx.moveTo(curX + 0.5, curY);
      ctx.lineTo(curX + 0.5, curY + headerHeight);
      ctx.stroke();
    }
    curY += headerHeight;

    // Draw Body Rows
    let dataIdx = 0;
    bodyRows.forEach(r => {
      if (r.type === 'group') {
        ctx.fillStyle = '#e8efe2';
        ctx.fillRect(startX, curY, tableWidth, groupHeight);
        ctx.font = fontBold;
        ctx.fillStyle = '#182113';
        ctx.textAlign = 'left';
        ctx.fillText(r.title, startX + padX, curY + groupHeight / 2);

        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(startX + 0.5, curY + 0.5, tableWidth - 1, groupHeight);
        curY += groupHeight;
        return;
      }

      if (r.highlight === 'installation') {
        ctx.fillStyle = '#fef3c7';
      } else if (r.highlight === 'uploadAgreement') {
        ctx.fillStyle = '#dbeafe';
      } else {
        ctx.fillStyle = dataIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
      }
      ctx.fillRect(startX, curY, tableWidth, rowHeight);

      if (r.highlight === 'installation') {
        ctx.fillStyle = '#d97706';
        ctx.fillRect(startX, curY, 6, rowHeight);
      } else if (r.highlight === 'uploadAgreement') {
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(startX, curY, 6, rowHeight);
      }

      curX = startX;
      r.cells.forEach((cell, idx) => {
        const w = colWidths[idx];
        const isBoldCell = idx === 4 || (idx === 3 && r.highlight !== null);
        ctx.font = isBoldCell ? fontBold : fontRegular;
        if (idx === 4) {
          ctx.fillStyle = '#991b1b';
        } else if (idx === 3 && r.highlight === 'installation') {
          ctx.fillStyle = '#92400e';
        } else if (idx === 3 && r.highlight === 'uploadAgreement') {
          ctx.fillStyle = '#1e40af';
        } else {
          ctx.fillStyle = '#0f172a';
        }

        if (idx === 0) {
          ctx.textAlign = 'center';
          ctx.fillText(cell, curX + w / 2, curY + rowHeight / 2);
        } else if (idx === 4) {
          ctx.textAlign = 'right';
          ctx.fillText(cell, curX + w - padX, curY + rowHeight / 2);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(cell, curX + padX, curY + rowHeight / 2);
        }
        curX += w;
      });

      // Cell borders
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(startX, curY + rowHeight + 0.5);
      ctx.lineTo(startX + tableWidth, curY + rowHeight + 0.5);
      ctx.stroke();

      curX = startX;
      for (let i = 0; i < colWidths.length - 1; i++) {
        curX += colWidths[i];
        ctx.beginPath();
        ctx.moveTo(curX + 0.5, curY);
        ctx.lineTo(curX + 0.5, curY + rowHeight);
        ctx.stroke();
      }

      curY += rowHeight;
      dataIdx++;
    });

    // Draw Footer Row: Only Total Pending
    ctx.fillStyle = '#e8efe2';
    ctx.fillRect(startX, curY, tableWidth, footerHeight);

    ctx.font = fontBold;
    ctx.fillStyle = '#182113';
    const pendingColStartX = startX + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3];
    const pendingColEndX = pendingColStartX + colWidths[4];
    ctx.textAlign = 'right';
    ctx.fillText('Total Pending:', pendingColStartX - padX, curY + footerHeight / 2);

    ctx.fillStyle = '#b91c1c';
    ctx.fillText(totalPendingText, pendingColEndX - padX, curY + footerHeight / 2);

    // Outer Table Border
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(startX + 0.5, outerPad + 0.5, tableWidth - 1, headerHeight + totalRowsHeight + footerHeight - 1);

    const blobPromise = new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/png');
    });

    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]).then(() => {
        this.toastService.show('Table image copied to clipboard!', 'success');
      }).catch(() => {
        blobPromise.then(blob => {
          this.downloadTableImage(blob);
          this.toastService.show('Clipboard image blocked; downloaded table image instead.', 'info');
        });
      });
    } else {
      blobPromise.then(blob => {
        this.downloadTableImage(blob);
        this.toastService.show('Table image downloaded!', 'success');
      });
    }
  }

  private downloadTableImage(blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Summary_Pending_${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private getColumnValue(item: SummaryTableRow, key: string): string {
    switch (key) {
      case 'customer':
        return `${item.name || 'Unnamed'} (${item.stageName || 'N/A'})`;
      case 'delayedLogin': {
        const delay = this.getDelayInfo(item);
        if (!delay) return '—';
        return `${delay.totalDays} ${delay.totalDays === 1 ? 'Day' : 'Days'} (${delay.dateStr})`;
      }
      case 'statusEdit':
        return this.getStatusDraftValue(item) || item.stageName || '';
      case 'netmeter':
        return this.fmtCurr(item.fin.meter);
      case 'customerCost':
        return this.fmtCurr(item.fin.turnover);
      case 'pendingAmount':
        return this.fmtCurr(item.fin.unpaid);
      case 'paidAmount':
        return this.fmtCurr(item.fin.paid);
      case 'pvmodule':
        return item.pvModuleMake || '—';
      case 'inverter':
        return item.inverterMake || '—';
      case 'brokerName':
        return item.brokerName || '—';
      case 'contactNumber':
        return item.mobile || '—';
      case 'excelStatus':
        return item.excelStatus || '—';
      default:
        return '';
    }
  }

  fmtCurr(n: number): string {
    return '₹' + (Number(n) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  parseDate(dStr?: string | null): Date | null {
    if (!dStr) return null;
    const str = String(dStr).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const parts = str.substring(0, 10).split('-');
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }
    const m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (m) {
      return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    }
    const dt = new Date(str);
    return isNaN(dt.getTime()) ? null : dt;
  }

  formatDisplayDate(dt: Date): string {
    const day = String(dt.getDate()).padStart(2, '0');
    const month = String(dt.getMonth() + 1).padStart(2, '0');
    const year = dt.getFullYear();
    return `${day}-${month}-${year}`;
  }

  getDelayInfo(item: SummaryTableRow): { text: string; colorType: 'red' | 'yellow' | 'normal'; totalDays: number; dateStr: string } | null {
    let rawDate = item.row?.LoginDate;
    if (!rawDate && item.row?.BrokerNumber && item.row.BrokerNumber.includes('|work:')) {
      try {
        const workObj = JSON.parse(item.row.BrokerNumber.split('|work:')[1].split('|')[0]);
        rawDate = workObj?.LoginDate;
      } catch (e) {}
    }
    rawDate = rawDate || item.row?.CreatedAt;
    if (!rawDate) return null;
    const d = this.parseDate(rawDate);
    if (!d) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);

    const diffMs = today.getTime() - d.getTime();
    const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (totalDays < 0) return { totalDays: 0, text: '0D', colorType: 'normal', dateStr: this.formatDisplayDate(d) };

    let y = today.getFullYear() - d.getFullYear();
    let m = today.getMonth() - d.getMonth();
    let day = today.getDate() - d.getDate();

    if (day < 0) {
      m -= 1;
      const prevMonthDays = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
      day += prevMonthDays;
    }
    if (m < 0) {
      y -= 1;
      m += 12;
    }

    const parts: string[] = [];
    if (y > 0) parts.push(`${y}Y`);
    if (m > 0) parts.push(`${m}M`);
    if (day > 0 || parts.length === 0) parts.push(`${day}D`);

    const text = parts.join(' ');
    let colorType: 'red' | 'yellow' | 'normal' = 'normal';
    if (totalDays > 90) {
      colorType = 'red';
    } else if (totalDays > 60) {
      colorType = 'yellow';
    }

    return { totalDays, text, colorType, dateStr: this.formatDisplayDate(d) };
  }
}
