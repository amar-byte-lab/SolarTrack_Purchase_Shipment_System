import {
  Component,
  Input,
  Output,
  EventEmitter,
  inject,
  OnChanges,
  SimpleChanges,
  signal,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventoryService } from '../../services/inventory.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { InventoryItemWithStock, GroupedInwardConsignment } from '../../models/inventory.model';
import { ItemTreeSelectComponent } from '../item-tree-select/item-tree-select.component';

export interface StockInUploadedDoc {
  id: string;
  name: string;
  originalName: string;
  data: string;
  sizeFormatted: string;
  isEditingName?: boolean;
  tempName?: string;
}

export interface InwardRowForm {
  itemCode: string;
  qty: number;
  unitPrice: number;
  gstRate: number;
  totalExclGst: number;
  costWithGst: number;
  totalWithGst: number;
  deliveryShare: number;
  deliveryPercent: number;
  isDeliveryManual?: boolean;
  costPerUnit: number;
  priceInputMode?: 'unit' | 'totalWithGst' | 'totalExclGst';
  showBreakdown?: boolean;
}

@Component({
  selector: 'app-stock-in-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, ItemTreeSelectComponent],
  templateUrl: './stock-in-modal.component.html',
  styleUrls: ['./stock-in-modal.component.scss']
})
export class StockInModalComponent implements OnChanges {
  private inventoryService = inject(InventoryService);
  private toastService = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  @Input() isOpen = false;
  @Input() initialItemCodes: string[] = [];
  @Input() initialItemCode?: string;
  @Input() editConsignment?: GroupedInwardConsignment | null = null;

  @Output() close = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  date = '';
  supplier = '';
  location = 'Main Godown';
  transportCost = 0;
  remarks = '';

  // Multiple Uploaded Documents with Rename & Delete (Reactive Signal)
  readonly uploadedDocs = signal<StockInUploadedDoc[]>([]);

  itemsList: InwardRowForm[] = [];
  isSubmitting = false;

  // Mobile-only guided step & accordion state (< 768px)
  mobileStep: 'details' | 'items' | 'review' = 'details';
  expandedMobileIdx = 0;

  // Row Drag-and-Drop Reorder state
  dragArmedIdx: number | null = null;
  dragSourceIdx: number | null = null;
  dragOverIdx: number | null = null;

  readonly gstOptions = [0, 5, 12, 18, 28];

  get availableItemsWithStock(): InventoryItemWithStock[] {
    return this.inventoryService.itemsWithStock();
  }

  get recentSuppliers(): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    const consignments = this.inventoryService.groupedInwards();
    for (const c of consignments) {
      const s = (c.supplier || '').trim();
      if (s && s !== 'Unknown Supplier' && !seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        result.push(s);
        if (result.length >= 6) break;
      }
    }
    return result;
  }

  get totalMaterialCost(): number {
    return this.itemsList.reduce((s, r) => s + (Number(r.totalExclGst) || 0), 0);
  }

  get totalGst(): number {
    return this.itemsList.reduce((s, r) => s + ((Number(r.totalWithGst) || 0) - (Number(r.totalExclGst) || 0)), 0);
  }

  get totalWithGstAll(): number {
    return this.itemsList.reduce((s, r) => s + (Number(r.totalWithGst) || 0), 0);
  }

  get grandInwardTotal(): number {
    return this.totalWithGstAll + (Math.max(0, Number(this.transportCost)) || 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      if (this.editConsignment) {
        this.loadEditConsignment(this.editConsignment);
      } else {
        this.resetForm();
      }
    }
  }

  loadEditConsignment(c: GroupedInwardConsignment): void {
    this.date = c.date || new Date().toISOString().slice(0, 10);
    this.supplier = c.supplier || '';
    this.location = c.location || 'Main Godown';
    this.transportCost = c.transportCost || 0;
    this.remarks = c.remarks || '';
    this.isSubmitting = false;
    this.mobileStep = 'details';
    this.expandedMobileIdx = 0;

    if (c.documents && c.documents.length > 0) {
      this.uploadedDocs.set(
        c.documents.map(d => ({
          id: 'doc_' + Math.random().toString(36).substring(2, 7),
          name: d.name,
          originalName: d.name,
          data: d.data || '',
          sizeFormatted: d.data ? this.formatFileSize(Math.round((d.data.length * 3) / 4)) : 'File',
          isEditingName: false,
          tempName: d.name
        }))
      );
    } else {
      this.uploadedDocs.set([]);
    }

    if (c.items && c.items.length > 0) {
      this.itemsList = c.items.map(it => {
        const q = Number(it.qty) || 0;
        const up = Number(it.unitPrice) || 0;
        const gst = Number(it.gstRate ?? 18);
        const totExcl = Number(it.totalCost) || (q * up);
        const lineGst = Math.round(totExcl * (gst / 100) * 100) / 100;
        const totWithGst = Math.round((totExcl + lineGst) * 100) / 100;
        return {
          itemCode: it.itemCode,
          qty: q,
          unitPrice: up,
          gstRate: gst,
          totalExclGst: totExcl,
          costWithGst: q > 0 ? Math.round((totWithGst / q) * 100) / 100 : Math.round(up * (1 + gst / 100) * 100) / 100,
          totalWithGst: totWithGst,
          deliveryShare: 0,
          deliveryPercent: 0,
          isDeliveryManual: false,
          costPerUnit: Number(it.costPerUnit) || up
        };
      });
    } else {
      this.itemsList = [];
    }
    this.recalculateDeliveryShares();
  }

  resetForm(): void {
    this.date = new Date().toISOString().slice(0, 10);
    this.supplier = '';
    this.location = 'Main Godown';
    this.transportCost = 0;
    this.remarks = '';
    this.uploadedDocs.set([]);
    this.isSubmitting = false;
    this.mobileStep = 'details';
    this.expandedMobileIdx = 0;

    this.itemsList = [];

    // Support multiple selected items from ledger checkboxes or single initial code
    const codesToLoad = (this.initialItemCodes && this.initialItemCodes.length > 0)
      ? this.initialItemCodes
      : (this.initialItemCode ? [this.initialItemCode] : []);

    if (codesToLoad.length > 0) {
      codesToLoad.forEach(code => {
        const itm = this.availableItemsWithStock.find(
          i => (i.ItemCode || '').toLowerCase() === code.toLowerCase()
        );
        if (itm) {
          const bp = Number(itm.BuyingPrice) || 0;
          this.itemsList.push({
            itemCode: itm.ItemCode,
            qty: 1,
            unitPrice: bp,
            gstRate: 18,
            totalExclGst: bp,
            costWithGst: Math.round(bp * 1.18 * 100) / 100,
            totalWithGst: Math.round(bp * 1.18 * 100) / 100,
            deliveryShare: 0,
            deliveryPercent: 0,
            isDeliveryManual: false,
            costPerUnit: Math.round(bp * 1.18 * 100) / 100
          });
        }
      });
    }

    if (this.itemsList.length === 0 && this.availableItemsWithStock.length > 0) {
      this.addItemRow();
    }
    this.recalculateDeliveryShares();
  }

  onClose(): void {
    this.close.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal')) {
      this.onClose();
    }
  }

  addItemRow(): void {
    const defaultItem = this.availableItemsWithStock.length > 0 ? this.availableItemsWithStock[0] : null;
    const bp = Number(defaultItem?.BuyingPrice) || 0;
    this.itemsList.push({
      itemCode: defaultItem?.ItemCode || '',
      qty: 1,
      unitPrice: bp,
      gstRate: 18,
      totalExclGst: bp,
      costWithGst: Math.round(bp * 1.18 * 100) / 100,
      totalWithGst: Math.round(bp * 1.18 * 100) / 100,
      deliveryShare: 0,
      deliveryPercent: 0,
      isDeliveryManual: false,
      costPerUnit: Math.round(bp * 1.18 * 100) / 100,
      priceInputMode: 'unit',
      showBreakdown: false
    });
    this.expandedMobileIdx = this.itemsList.length - 1;
    this.recalculateDeliveryShares();
  }

  removeItemRow(index: number): void {
    this.itemsList.splice(index, 1);
    if (this.expandedMobileIdx >= this.itemsList.length) {
      this.expandedMobileIdx = Math.max(0, this.itemsList.length - 1);
    }
    this.recalculateDeliveryShares();
  }

  // --- Row Drag-and-Drop / Reordering ---
  moveItemRow(fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= this.itemsList.length || toIdx >= this.itemsList.length) {
      return;
    }
    const [moved] = this.itemsList.splice(fromIdx, 1);
    this.itemsList.splice(toIdx, 0, moved);
    if (this.expandedMobileIdx === fromIdx) {
      this.expandedMobileIdx = toIdx;
    }
  }

  onRowDragStart(idx: number, event: DragEvent): void {
    if (this.dragArmedIdx !== idx) {
      event.preventDefault();
      return;
    }
    this.dragSourceIdx = idx;
    this.dragOverIdx = idx;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(idx));
    }
  }

  onRowDragOver(idx: number, event: DragEvent): void {
    if (this.dragSourceIdx === null) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverIdx = idx;
  }

  onRowDrop(idx: number, event: DragEvent): void {
    event.preventDefault();
    if (this.dragSourceIdx !== null && this.dragSourceIdx !== idx) {
      this.moveItemRow(this.dragSourceIdx, idx);
    }
    this.onRowDragEnd();
  }

  onRowDragEnd(): void {
    this.dragArmedIdx = null;
    this.dragSourceIdx = null;
    this.dragOverIdx = null;
  }

  // --- Mobile UX Helpers ---
  selectSupplier(name: string): void {
    this.supplier = name;
  }

  getItemName(itemCode: string): string {
    if (!itemCode) return 'Select Item';
    const found = this.availableItemsWithStock.find(
      i => (i.ItemCode || '').toLowerCase() === itemCode.toLowerCase()
    );
    return found?.ItemName || itemCode;
  }

  getItemUnit(itemCode: string): string {
    if (!itemCode) return 'Nos';
    const found = this.availableItemsWithStock.find(
      i => (i.ItemCode || '').toLowerCase() === itemCode.toLowerCase()
    );
    return found?.Unit || 'Nos';
  }

  stepQty(row: InwardRowForm, delta: number): void {
    const current = Number(row.qty) || 0;
    const next = Math.max(1, current + delta);
    row.qty = next;
    this.onPriceOrQtyChanged(row);
  }

  setPriceMode(row: InwardRowForm, mode: 'unit' | 'totalWithGst' | 'totalExclGst'): void {
    row.priceInputMode = mode;
  }

  toggleMobileCard(idx: number): void {
    this.expandedMobileIdx = this.expandedMobileIdx === idx ? -1 : idx;
  }

  goToMobileStep(step: 'details' | 'items' | 'review', validateCurrent = false): void {
    if (validateCurrent && this.mobileStep === 'details' && !this.supplier.trim()) {
      this.toastService.warning('Please enter or select Supplier name first.');
      return;
    }
    if (validateCurrent && this.mobileStep === 'items' && step === 'review') {
      if (this.itemsList.length === 0) {
        this.toastService.warning('Please add at least one item.');
        return;
      }
      const invalid = this.itemsList.some(r => !r.itemCode || r.qty <= 0);
      if (invalid) {
        this.toastService.warning('Please select a valid item and quantity > 0.');
        return;
      }
    }
    this.mobileStep = step;
  }

  nextMobileStep(): void {
    if (this.mobileStep === 'details') {
      this.goToMobileStep('items', true);
    } else if (this.mobileStep === 'items') {
      this.goToMobileStep('review', true);
    }
  }

  prevMobileStep(): void {
    if (this.mobileStep === 'review') {
      this.mobileStep = 'items';
    } else if (this.mobileStep === 'items') {
      this.mobileStep = 'details';
    }
  }

  onItemSelected(row: InwardRowForm, item: InventoryItemWithStock): void {
    row.itemCode = item.ItemCode;
    row.unitPrice = Number(item.BuyingPrice) || 0;
    this.onPriceOrQtyChanged(row);
  }

  // --- Bidirectional Automatic Calculations ---

  // 1. User changes Qty or Unit Price or GST %
  onPriceOrQtyChanged(row: InwardRowForm): void {
    const q = Math.max(0, Number(row.qty) || 0);
    const up = Math.max(0, Number(row.unitPrice) || 0);
    const gst = Number(row.gstRate) || 0;

    row.totalExclGst = Math.round(q * up * 100) / 100;
    const lineGst = Math.round(row.totalExclGst * (gst / 100) * 100) / 100;
    row.totalWithGst = Math.round((row.totalExclGst + lineGst) * 100) / 100;
    row.costWithGst = q > 0 ? Math.round((row.totalWithGst / q) * 100) / 100 : Math.round(up * (1 + gst / 100) * 100) / 100;

    this.recalculateDeliveryShares();
  }

  // 2. User edits TOTAL (Pre-tax line total)
  onTotalExclGstChanged(row: InwardRowForm): void {
    const tot = Math.max(0, Number(row.totalExclGst) || 0);
    const q = Math.max(0, Number(row.qty) || 0);
    const gst = Number(row.gstRate) || 0;

    row.unitPrice = q > 0 ? Math.round((tot / q) * 100) / 100 : 0;
    const lineGst = Math.round(tot * (gst / 100) * 100) / 100;
    row.totalWithGst = Math.round((tot + lineGst) * 100) / 100;
    row.costWithGst = q > 0 ? Math.round((row.totalWithGst / q) * 100) / 100 : Math.round(row.unitPrice * (1 + gst / 100) * 100) / 100;

    this.recalculateDeliveryShares();
  }

  // 3. User edits TOTAL+GST (Tax-inclusive line total)
  onTotalWithGstChanged(row: InwardRowForm): void {
    const totGst = Math.max(0, Number(row.totalWithGst) || 0);
    const q = Math.max(0, Number(row.qty) || 0);
    const gst = Number(row.gstRate) || 0;
    const gstFactor = 1 + (gst / 100);

    row.totalExclGst = Math.round((totGst / (gstFactor || 1)) * 100) / 100;
    row.unitPrice = q > 0 ? Math.round((row.totalExclGst / q) * 100) / 100 : 0;
    row.costWithGst = q > 0 ? Math.round((totGst / q) * 100) / 100 : Math.round(row.unitPrice * gstFactor * 100) / 100;

    this.recalculateDeliveryShares();
  }

  // 4. User manually inputs an item's DELIVERY cost share
  onDeliveryShareInput(row: InwardRowForm): void {
    row.isDeliveryManual = true;
    this.recalculateDeliveryShares();
  }

  // Reset a manually overridden row delivery share back to auto proportionate
  resetRowDeliveryToAuto(row: InwardRowForm): void {
    row.isDeliveryManual = false;
    this.recalculateDeliveryShares();
  }

  // Main Consignment Delivery Cost changed by user
  onConsignmentTransportCostChanged(): void {
    this.recalculateDeliveryShares();
  }

  // Core distribution logic:
  // Proportionate to Total+GST, adjusting remaining delivery cost among rest of the items
  recalculateDeliveryShares(): void {
    const tCost = Math.max(0, Number(this.transportCost) || 0);

    const manualItems = this.itemsList.filter(r => r.isDeliveryManual);
    const autoItems = this.itemsList.filter(r => !r.isDeliveryManual);

    const manualTotal = manualItems.reduce((s, r) => s + (Number(r.deliveryShare) || 0), 0);

    // If manual shares exceed consignment transport cost, adjust transport cost to avoid negative remaining
    let remainingCost = tCost - manualTotal;
    if (remainingCost < 0) {
      this.transportCost = Math.round(manualTotal * 100) / 100;
      remainingCost = 0;
    }

    // Sum of Total+GST among the remaining auto items
    const autoSumTotalWithGst = autoItems.reduce((s, r) => s + (Number(r.totalWithGst) || 0), 0);

    // Distribute remaining delivery cost proportionately among auto items
    autoItems.forEach(r => {
      let share = 0;
      if (autoSumTotalWithGst > 0) {
        const ratio = (Number(r.totalWithGst) || 0) / autoSumTotalWithGst;
        share = Math.round(remainingCost * ratio * 100) / 100;
      } else if (autoItems.length > 0) {
        share = Math.round((remainingCost / autoItems.length) * 100) / 100;
      }
      r.deliveryShare = share;
    });

    // Compute deliveryPercent and effective costPerUnit for all items
    const currentTotalDelivery = Math.max(1, Number(this.transportCost) || 1);
    this.itemsList.forEach(r => {
      const q = Math.max(0, Number(r.qty) || 0);
      r.deliveryPercent = Math.round(((Number(r.deliveryShare) || 0) / currentTotalDelivery) * 1000) / 10;
      if (q > 0) {
        r.costPerUnit = Math.round(((Number(r.totalWithGst) + (Number(r.deliveryShare) || 0)) / q) * 100) / 100;
      } else {
        r.costPerUnit = Number(r.costWithGst) || 0;
      }
    });
  }

  // Alias for backward compatibility
  recalculateCosts(): void {
    this.recalculateDeliveryShares();
  }

  // --- Multiple File Upload Handling (Immediate Reactive Reflection) ---
  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const files = Array.from(input.files);
    let remaining = files.length;
    const newDocs: StockInUploadedDoc[] = [];

    files.forEach(f => {
      const reader = new FileReader();
      reader.onload = () => {
        newDocs.push({
          id: 'doc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
          name: f.name,
          originalName: f.name,
          data: reader.result as string,
          sizeFormatted: this.formatFileSize(f.size),
          isEditingName: false,
          tempName: f.name
        });
        remaining--;
        if (remaining === 0) {
          this.uploadedDocs.update(docs => [...docs, ...newDocs]);
          this.cdr.markForCheck();
        }
      };
      reader.onerror = () => {
        remaining--;
        if (remaining === 0) {
          this.uploadedDocs.update(docs => [...docs, ...newDocs]);
          this.cdr.markForCheck();
        }
      };
      reader.readAsDataURL(f);
    });

    // Reset input value so same files can be selected again
    input.value = '';
  }

  startRenameDoc(doc: StockInUploadedDoc, event?: Event): void {
    if (event) event.stopPropagation();
    doc.tempName = doc.name;
    doc.isEditingName = true;
    this.cdr.markForCheck();
  }

  saveRenameDoc(doc: StockInUploadedDoc, event?: Event): void {
    if (event) event.stopPropagation();
    const newName = (doc.tempName || '').trim();
    if (newName) {
      doc.name = newName;
      doc.isEditingName = false;
      this.uploadedDocs.update(docs => [...docs]);
      this.toastService.info(`File renamed to "${newName}"`);
    } else {
      this.toastService.warning('File name cannot be empty.');
    }
    this.cdr.markForCheck();
  }

  cancelRenameDoc(doc: StockInUploadedDoc, event?: Event): void {
    if (event) event.stopPropagation();
    doc.tempName = doc.name;
    doc.isEditingName = false;
    this.cdr.markForCheck();
  }

  removeDoc(index: number, event?: Event): void {
    if (event) event.stopPropagation();
    const docs = this.uploadedDocs();
    const removed = docs[index];
    this.uploadedDocs.update(list => list.filter((_, i) => i !== index));
    if (removed) {
      this.toastService.info(`Document "${removed.name}" removed.`);
    }
    this.cdr.markForCheck();
  }

  previewDoc(doc: StockInUploadedDoc, event?: Event): void {
    if (event) event.stopPropagation();
    if (!doc.data) return;

    const win = window.open();
    if (win) {
      if (doc.data.startsWith('data:image/') || doc.data.startsWith('data:application/pdf')) {
        win.document.write(
          `<html><head><title>${doc.name}</title></head><body style="margin:0;background:#1e1e1e;display:flex;align-items:center;justify-content:center;"><iframe src="${doc.data}" style="border:none;width:100%;height:100vh;"></iframe></body></html>`
        );
      } else {
        const link = document.createElement('a');
        link.href = doc.data;
        link.download = doc.name;
        link.click();
      }
    }
  }

  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  submitStockIn(): void {
    if (!this.supplier.trim()) {
      this.mobileStep = 'details';
      this.toastService.warning('Please enter the Supplier / Vendor name.');
      return;
    }
    if (this.itemsList.length === 0) {
      this.mobileStep = 'items';
      this.toastService.warning('Please add at least one item to stock in.');
      return;
    }

    const invalidIdx = this.itemsList.findIndex(r => !r.itemCode || r.qty <= 0);
    if (invalidIdx !== -1) {
      this.mobileStep = 'items';
      this.expandedMobileIdx = invalidIdx;
      this.toastService.warning('Please ensure all items have a valid product selected and quantity > 0.');
      return;
    }

    this.isSubmitting = true;

    // Prepare documents payload
    const docsPayload = this.uploadedDocs().map(d => ({
      name: d.name,
      data: d.data
    }));

    const header = {
      date: this.date || new Date().toISOString().slice(0, 10),
      supplier: this.supplier.trim(),
      location: this.location.trim() || 'Main Godown',
      transportCost: Number(this.transportCost) || 0,
      remarks: this.remarks.trim(),
      docName: docsPayload[0]?.name || undefined,
      docData: docsPayload[0]?.data || undefined,
      documents: docsPayload
    };

    const itemsPayload = this.itemsList.map(r => ({
      itemCode: r.itemCode,
      qty: Number(r.qty) || 0,
      unitPrice: Number(r.unitPrice) || 0,
      gstRate: Number(r.gstRate) || 0,
      costPerUnit: Number(r.costPerUnit) || 0,
      totalCost: Number(r.totalExclGst) || 0,
      deliveryShare: Number(r.deliveryShare) || 0
    }));

    const obs = (this.editConsignment && this.editConsignment.inwardIds?.length > 0)
      ? this.inventoryService.updateStockInConsignment(this.editConsignment.inwardIds, header, itemsPayload)
      : this.inventoryService.saveStockInConsignment(header, itemsPayload);

    obs.subscribe({
      next: () => {
        const msg = this.editConsignment
          ? `Inward purchase consignment updated successfully.`
          : `Stock In consignment from "${header.supplier}" recorded successfully.`;
        this.toastService.success(msg);
        this.saved.emit();
        this.onClose();
      },
      error: (err) => {
        this.toastService.error('Error saving stock in: ' + (err.message || 'Server error'));
        this.isSubmitting = false;
      }
    });
  }
}
