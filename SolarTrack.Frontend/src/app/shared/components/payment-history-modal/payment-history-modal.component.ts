import { Component, Input, Output, EventEmitter, inject, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SummaryService } from '../../../core/services/summary.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { IconComponent } from '../icon/icon.component';
import { InstallmentTxnRow, SummaryTableRow } from '../../../core/models/summary.model';

@Component({
  selector: 'app-payment-history-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  templateUrl: './payment-history-modal.component.html',
  styleUrls: ['./payment-history-modal.component.scss']
})
export class PaymentHistoryModalComponent implements OnChanges {
  summaryService = inject(SummaryService);
  toastService = inject(ToastService);
  confirmDialogService = inject(ConfirmDialogService);

  @Input() isOpen = false;
  @Input() summaryRow: SummaryTableRow | null = null;
  @Output() close = new EventEmitter<void>();
  @Output() updated = new EventEmitter<void>();

  // New payment form
  newDate = '';
  newAmount: number | string = '';
  newRemark = '';
  isAdding = false;

  // Inline edit state for existing transactions
  editingTxnId: string | null = null;
  editDate = '';
  editAmount: number | string = '';
  editRemark = '';
  savingTxnId: string | null = null;

  get todayISO(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  get slNo(): number {
    return this.summaryRow?.slNo || 0;
  }

  get customerName(): string {
    return this.summaryRow?.name || this.summaryRow?.row?.Name || 'Customer';
  }

  get consumerNo(): string {
    return this.summaryRow?.consumerNo || this.summaryRow?.row?.ConsumerNo || '—';
  }

  get customerCost(): number {
    if (!this.slNo) return 0;
    const liveRow = this.summaryService.rawInstallments().find(r => Number(r.SlNo) === Number(this.slNo));
    return Number(liveRow?.CommittedPrice ?? this.summaryRow?.fin?.turnover ?? 0);
  }

  get txns(): InstallmentTxnRow[] {
    if (!this.slNo) return [];
    return [...this.summaryService.getTxnsForCustomer(this.slNo)].sort((a, b) => {
      const ta = new Date(a.TxnDate || a.CreatedAt || 0).getTime();
      const tb = new Date(b.TxnDate || b.CreatedAt || 0).getTime();
      return tb - ta;
    });
  }

  get totalPaid(): number {
    const list = this.txns;
    if (list.length > 0) {
      return list.reduce((sum, t) => sum + (Number(t.Amount) || 0), 0);
    }
    const liveRow = this.summaryService.rawInstallments().find(r => Number(r.SlNo) === Number(this.slNo));
    return Number(liveRow?.Total ?? this.summaryRow?.fin?.paid ?? 0);
  }

  get pendingAmount(): number {
    return Math.max(0, Math.round((this.customerCost - this.totalPaid) * 100) / 100);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.resetForm();
    }
  }

  private resetForm(): void {
    this.newDate = this.todayISO;
    this.newAmount = '';
    this.newRemark = '';
    this.isAdding = false;
    this.editingTxnId = null;
    this.savingTxnId = null;
  }

  onClose(): void {
    this.editingTxnId = null;
    this.close.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal')) {
      this.onClose();
    }
  }

  fmtCurr(n: number): string {
    return '₹' + (Number(n) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  formatDisplayDate(dStr?: string): string {
    if (!dStr) return '—';
    const clean = String(dStr).slice(0, 10);
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return clean;
  }

  addPayment(): void {
    if (!this.slNo || this.isAdding) return;
    const amt = Number(this.newAmount);
    if (!amt || isNaN(amt) || amt <= 0) {
      this.toastService.warning('Please enter a valid payment amount greater than 0.');
      return;
    }
    const payDate = this.newDate || this.todayISO;
    const remark = (this.newRemark || '').trim() || 'Customer Payment (Summary)';

    this.isAdding = true;
    this.summaryService.addCustomerPaymentTxn(this.slNo, amt, payDate, remark).subscribe({
      next: () => {
        this.isAdding = false;
        this.newAmount = '';
        this.newRemark = '';
        this.newDate = this.todayISO;
        this.toastService.success(`Payment of ${this.fmtCurr(amt)} added.`);
        this.summaryService.loadAllData().subscribe(() => this.updated.emit());
      },
      error: (err) => {
        this.isAdding = false;
        this.toastService.error('Error adding payment: ' + (err.message || 'Server error'));
      }
    });
  }

  startEditTxn(t: InstallmentTxnRow): void {
    this.editingTxnId = t.TxnID;
    this.editDate = t.TxnDate ? String(t.TxnDate).slice(0, 10) : this.todayISO;
    this.editAmount = Number(t.Amount) || 0;
    this.editRemark = t.Remark || '';
  }

  cancelEditTxn(): void {
    this.editingTxnId = null;
  }

  saveEditTxn(t: InstallmentTxnRow): void {
    if (!this.slNo || this.savingTxnId) return;
    const amt = Number(this.editAmount);
    if (isNaN(amt) || amt < 0) {
      this.toastService.warning('Please enter a valid payment amount.');
      return;
    }
    const payDate = this.editDate || this.todayISO;
    const remark = (this.editRemark || '').trim();

    this.savingTxnId = t.TxnID;
    this.summaryService.updateCustomerPaymentTxn(t.TxnID, this.slNo, amt, payDate, remark).subscribe({
      next: () => {
        this.savingTxnId = null;
        this.editingTxnId = null;
        this.toastService.success('Payment transaction updated.');
        this.summaryService.loadAllData().subscribe(() => this.updated.emit());
      },
      error: (err) => {
        this.savingTxnId = null;
        this.toastService.error('Error updating payment: ' + (err.message || 'Server error'));
      }
    });
  }

  deleteTxn(t: InstallmentTxnRow): void {
    if (!this.slNo || this.savingTxnId) return;
    this.confirmDialogService.confirm({
      title: 'Delete Payment Transaction',
      message: `Delete payment of ${this.fmtCurr(t.Amount)} dated ${this.formatDisplayDate(t.TxnDate)} for "${this.customerName}"?`,
      confirmText: 'Delete',
      isDanger: true
    }).then(confirmed => {
      if (!confirmed) return;
      this.savingTxnId = t.TxnID;
      this.summaryService.deleteCustomerPaymentTxn(t.TxnID, this.slNo).subscribe({
        next: () => {
          this.savingTxnId = null;
          if (this.editingTxnId === t.TxnID) {
            this.editingTxnId = null;
          }
          this.toastService.success('Payment transaction deleted.');
          this.summaryService.loadAllData().subscribe(() => this.updated.emit());
        },
        error: (err) => {
          this.savingTxnId = null;
          this.toastService.error('Error deleting payment: ' + (err.message || 'Server error'));
        }
      });
    });
  }
}
