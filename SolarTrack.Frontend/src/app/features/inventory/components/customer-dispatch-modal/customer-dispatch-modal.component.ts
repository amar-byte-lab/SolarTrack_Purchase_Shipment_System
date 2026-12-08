import { Component, Input, Output, EventEmitter, inject, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventoryService } from '../../services/inventory.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { CustomerSelectComponent } from '../customer-select/customer-select.component';
import { CustomerAllocationEntry, GroupedDispatchConsignment } from '../../models/inventory.model';
import { InstallmentRow } from '../../../../core/models/summary.model';

@Component({
  selector: 'app-customer-dispatch-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, CustomerSelectComponent],
  templateUrl: './customer-dispatch-modal.component.html'
})
export class CustomerDispatchModalComponent implements OnChanges {
  private inventoryService = inject(InventoryService);
  private toastService = inject(ToastService);

  @Input() isOpen = false;
  @Input() editConsignment: GroupedDispatchConsignment | null = null;

  @Output() close = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  selectedConsignmentKey = '';
  standaloneDate = new Date().toISOString().split('T')[0];
  standaloneSiteName = '';
  manualDeliveryCharge = 0;
  customerAllocations: CustomerAllocationEntry[] = [];
  customerRemarks = '';
  isSubmitting = false;

  get dispatchesList(): GroupedDispatchConsignment[] {
    return this.inventoryService.groupedDispatches()
      .filter(d => d.items && d.items.length > 0)
      .sort((a, b) => {
        const tA = a.date ? new Date(a.date).getTime() : 0;
        const tB = b.date ? new Date(b.date).getTime() : 0;
        return tB - tA;
      });
  }

  get activeConsignment(): GroupedDispatchConsignment | null {
    if (this.editConsignment) return this.editConsignment;
    if (!this.selectedConsignmentKey) return null;
    return this.dispatchesList.find(d => d.key === this.selectedConsignmentKey) || null;
  }

  get hasLinkedSiteDispatch(): boolean {
    return !!(this.activeConsignment && this.activeConsignment.items && this.activeConsignment.items.length > 0);
  }

  get customersList(): InstallmentRow[] {
    return this.inventoryService.rawInstallments();
  }

  get totalMaterialCost(): number {
    return this.activeConsignment?.totalMaterialCost || 0;
  }

  get deliveryCharge(): number {
    if (this.hasLinkedSiteDispatch) {
      return this.activeConsignment?.transportCost || 0;
    }
    return Number(this.manualDeliveryCharge) || 0;
  }

  get perCustomerAvgMaterialCost(): number {
    const count = this.customerAllocations.length;
    if (count <= 0) return 0;
    return Math.round((this.totalMaterialCost / count) * 100) / 100;
  }

  get totalCustomerAllocatedCost(): number {
    return this.customerAllocations.reduce((sum, ca) => sum + (Number(ca.total) || 0), 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['isOpen'] && this.isOpen) || (changes['editConsignment'] && this.isOpen)) {
      this.isSubmitting = false;
      if (this.editConsignment) {
        this.selectedConsignmentKey = this.editConsignment.key;
        this.standaloneDate = this.editConsignment.date || new Date().toISOString().split('T')[0];
        this.standaloneSiteName = this.editConsignment.siteName || '';
        this.manualDeliveryCharge = Number(this.editConsignment.transportCost) || 0;
        this.loadFromConsignment(this.editConsignment);
      } else {
        this.selectedConsignmentKey = '';
        this.standaloneDate = new Date().toISOString().split('T')[0];
        this.standaloneSiteName = '';
        this.manualDeliveryCharge = 0;
        this.customerAllocations = [];
        this.customerRemarks = '';
        this.addCustomerAllocation();
      }
    }
  }

  onConsignmentSelectChange(key: string): void {
    this.selectedConsignmentKey = key;
    const found = this.dispatchesList.find(d => d.key === key) || null;
    if (found) {
      this.loadFromConsignment(found, true);
    } else {
      this.standaloneDate = new Date().toISOString().split('T')[0];
      this.standaloneSiteName = '';
      this.manualDeliveryCharge = 0;
      this.customerAllocations = [];
      this.customerRemarks = '';
      this.addCustomerAllocation();
    }
  }

  private loadFromConsignment(c: GroupedDispatchConsignment, addBlankIfEmpty = false): void {
    this.customerRemarks = c.customerNotes || '';
    if (c.customerAllocations && c.customerAllocations.length > 0) {
      this.customerAllocations = c.customerAllocations.map(ca => ({
        ...ca,
        description: ca.description || ca.remark || ''
      }));
    } else {
      this.customerAllocations = [];
      if (addBlankIfEmpty) {
        this.addCustomerAllocation();
      }
    }
    if (this.hasLinkedSiteDispatch) {
      this.distributeDeliveryCharges();
    } else {
      this.customerAllocations.forEach(ca => this.recalcCustomerTotal(ca));
    }
  }

  onClose(): void {
    this.close.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal')) {
      this.onClose();
    }
  }

  addCustomerAllocation(): void {
    this.customerAllocations.push({
      slNo: this.customerAllocations.length + 1,
      customerName: '',
      setCost: 0,
      installCost: 0,
      deliveryCost: 0,
      otherCost: 0,
      remark: '',
      description: '',
      total: 0
    });
    if (this.hasLinkedSiteDispatch || (Number(this.manualDeliveryCharge) || 0) > 0) {
      this.distributeDeliveryCharges();
    }
  }

  removeCustomerAllocation(index: number): void {
    this.customerAllocations.splice(index, 1);
    this.customerAllocations.forEach((ca, idx) => {
      ca.slNo = idx + 1;
    });
    if (this.hasLinkedSiteDispatch || (Number(this.manualDeliveryCharge) || 0) > 0) {
      this.distributeDeliveryCharges();
    }
  }

  onCustomerSelected(ca: CustomerAllocationEntry, cust?: InstallmentRow): void {
    const found = cust || this.customersList.find(c => c.Name === ca.customerName);
    if (found) {
      ca.slNo = found.SlNo;
      ca.customerName = found.Name || '';
    }
  }

  onCustomerSetCostChange(ca: CustomerAllocationEntry): void {
    if (this.hasLinkedSiteDispatch || (Number(this.manualDeliveryCharge) || 0) > 0) {
      this.distributeDeliveryCharges();
    }
    this.recalcCustomerTotal(ca);
  }

  onManualDeliveryChargeChange(): void {
    this.distributeDeliveryCharges();
  }

  onRowDeliveryChange(ca: CustomerAllocationEntry): void {
    this.recalcCustomerTotal(ca);
    if (!this.hasLinkedSiteDispatch) {
      this.manualDeliveryCharge = Math.round(
        this.customerAllocations.reduce((sum, r) => sum + (Number(r.deliveryCost) || 0), 0) * 100
      ) / 100;
    }
  }

  distributeDeliveryCharges(): void {
    const totalDelivery = Number(this.deliveryCharge) || 0;
    const totalSetCost = this.customerAllocations.reduce((sum, ca) => sum + (Number(ca.setCost) || 0), 0);

    if (totalSetCost > 0) {
      for (const ca of this.customerAllocations) {
        const setC = Number(ca.setCost) || 0;
        ca.deliveryCost = Math.round(((setC / totalSetCost) * totalDelivery) * 100) / 100;
        this.recalcCustomerTotal(ca);
      }
    } else if (this.customerAllocations.length > 0 && totalDelivery > 0) {
      const equalShare = Math.round((totalDelivery / this.customerAllocations.length) * 100) / 100;
      for (const ca of this.customerAllocations) {
        ca.deliveryCost = equalShare;
        this.recalcCustomerTotal(ca);
      }
    } else {
      for (const ca of this.customerAllocations) {
        ca.deliveryCost = 0;
        this.recalcCustomerTotal(ca);
      }
    }
  }

  recalcCustomerTotal(ca: CustomerAllocationEntry): void {
    ca.total = Math.round(((Number(ca.setCost) || 0) + (Number(ca.deliveryCost) || 0)) * 100) / 100;
  }

  saveCustomerDispatch(): void {
    if (this.customerAllocations.length === 0) {
      this.toastService.warning('Please add at least one customer allocation.');
      return;
    }

    const emptyCustomer = this.customerAllocations.some(ca => !(ca.customerName || '').trim());
    if (emptyCustomer) {
      this.toastService.warning('Please select a Customer Name for all rows (or remove empty rows).');
      return;
    }

    const consignment = this.activeConsignment;
    this.isSubmitting = true;

    const customerAllocationsPayload = this.customerAllocations.map((ca, idx) => ({
      ...ca,
      slNo: idx + 1,
      description: (ca.description || '').trim(),
      remark: (ca.description || ca.remark || '').trim()
    }));

    if (consignment && consignment.dispatchIds?.length) {
      const docsPayload = (consignment.documents || []).map(d => ({
        name: d.name,
        data: d.data || ''
      }));

      const totalManualDel = this.customerAllocations.reduce((sum, ca) => sum + (Number(ca.deliveryCost) || 0), 0);

      const header = {
        siteName: this.hasLinkedSiteDispatch
          ? consignment.siteName
          : ((this.standaloneSiteName || '').trim() || consignment.siteName || 'Customer Dispatch'),
        date: this.hasLinkedSiteDispatch
          ? consignment.date
          : (this.standaloneDate || consignment.date),
        vehicle: consignment.vehicle || '',
        transportCost: this.hasLinkedSiteDispatch
          ? (Number(consignment.transportCost) || 0)
          : (Number(this.manualDeliveryCharge) || totalManualDel || 0),
        distanceKm: consignment.distanceKm,
        chargePerKm: consignment.chargePerKm,
        customerNotes: this.customerRemarks ? this.customerRemarks.trim() : undefined,
        extraDeliveryCost: consignment.extraDeliveryCost || 0,
        extraDeliveryComment: consignment.extraDeliveryComment || '',
        remarks: consignment.remarks || '',
        isOurProject: consignment.isOurProject ?? true,
        customerAllocations: customerAllocationsPayload,
        docName: docsPayload[0]?.name || undefined,
        docData: docsPayload[0]?.data || undefined,
        documents: docsPayload,
        challanNo: consignment.challanNo || undefined
      };

      const itemsPayload = (consignment.items || []).map(it => ({
        itemCode: it.itemCode,
        qty: Number(it.qty) || 0,
        unitBuyingPrice: Number(it.unitBuyingPrice) || 0,
        dispatchedCost: Number(it.dispatchedCost) || 0
      }));

      this.inventoryService.updateSiteDispatchConsignment(consignment.dispatchIds, header, itemsPayload).subscribe({
        next: () => {
          this.toastService.success(`Customer dispatch saved successfully.`);
          this.saved.emit();
          this.onClose();
        },
        error: (err) => {
          this.toastService.error('Error saving customer dispatch: ' + (err.message || 'Server error'));
          this.isSubmitting = false;
        }
      });
    } else {
      const totalManualDel = this.customerAllocations.reduce((sum, ca) => sum + (Number(ca.deliveryCost) || 0), 0);
      const header = {
        siteName: (this.standaloneSiteName || '').trim() || 'Customer Dispatch',
        date: this.standaloneDate || new Date().toISOString().split('T')[0],
        vehicle: '',
        transportCost: Number(this.manualDeliveryCharge) || totalManualDel || 0,
        customerNotes: this.customerRemarks ? this.customerRemarks.trim() : undefined,
        remarks: '',
        isOurProject: true,
        customerAllocations: customerAllocationsPayload
      };

      this.inventoryService.saveSiteDispatchConsignment(header, []).subscribe({
        next: () => {
          this.toastService.success(`Customer dispatch saved successfully.`);
          this.saved.emit();
          this.onClose();
        },
        error: (err) => {
          this.toastService.error('Error saving customer dispatch: ' + (err.message || 'Server error'));
          this.isSubmitting = false;
        }
      });
    }
  }
}
