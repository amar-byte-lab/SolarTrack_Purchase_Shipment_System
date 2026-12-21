import { Component, inject, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { SummaryService } from '../../../../core/services/summary.service';

@Component({
  selector: 'app-summary-toolbar',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  templateUrl: './summary-toolbar.component.html',
  styleUrls: ['./summary-toolbar.component.scss']
})
export class SummaryToolbarComponent {
  summaryService = inject(SummaryService);

  isPartnerMenuOpen = false;
  isExcelStatusMenuOpen = false;
  isFiltersCollapsed = signal<boolean>(false);

  toggleFiltersCollapse(): void {
    this.isPartnerMenuOpen = false;
    this.isExcelStatusMenuOpen = false;
    this.isFiltersCollapsed.update(v => !v);
  }

  get hasActiveFilters(): boolean {
    return Boolean(
      this.summaryService.searchText().trim() ||
      this.summaryService.selectedPartners().length > 0 ||
      this.summaryService.selectedExcelStatuses().length > 0 ||
      this.summaryService.selectedDistricts().length > 0 ||
      this.summaryService.selectedStage() !== 'ALL' ||
      this.summaryService.selectedPaymentFilters().length > 0 ||
      this.summaryService.showNetMeterColumn()
    );
  }

  onSearchChange(val: string): void {
    this.summaryService.searchText.set(val);
  }

  togglePartnerDropdown(): void {
    this.isExcelStatusMenuOpen = false;
    this.isPartnerMenuOpen = !this.isPartnerMenuOpen;
  }

  closePartnerDropdown(): void {
    this.isPartnerMenuOpen = false;
  }

  toggleExcelStatusDropdown(): void {
    this.isPartnerMenuOpen = false;
    this.isExcelStatusMenuOpen = !this.isExcelStatusMenuOpen;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.sum-partner-dropdown-container')) {
      this.isPartnerMenuOpen = false;
    }
    if (!target.closest('.sum-excelstatus-dropdown-container')) {
      this.isExcelStatusMenuOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isPartnerMenuOpen = false;
    this.isExcelStatusMenuOpen = false;
  }

  isPartnerSelected(partner: string): boolean {
    return this.summaryService.selectedPartners().includes(partner);
  }

  togglePartner(partner: string): void {
    const current = this.summaryService.selectedPartners();
    if (current.includes(partner)) {
      this.summaryService.selectedPartners.set(current.filter(p => p !== partner));
    } else {
      this.summaryService.selectedPartners.set([...current, partner]);
    }
  }

  get partnerDropdownLabel(): string {
    const sel = this.summaryService.selectedPartners();
    if (sel.length === 0) return 'All Partners';
    if (sel.length === 1) return sel[0];
    return `${sel.length} Partners`;
  }

  isExcelStatusSelected(status: string): boolean {
    return this.summaryService.selectedExcelStatuses().includes(status);
  }

  toggleExcelStatus(status: string): void {
    const current = this.summaryService.selectedExcelStatuses();
    if (current.includes(status)) {
      this.summaryService.selectedExcelStatuses.set(current.filter(s => s !== status));
    } else {
      this.summaryService.selectedExcelStatuses.set([...current, status]);
    }
  }

  get excelStatusDropdownLabel(): string {
    const sel = this.summaryService.selectedExcelStatuses();
    if (sel.length === 0) return 'All ExcelStatus';
    if (sel.length === 1) return sel[0];
    return `${sel.length} ExcelStatus`;
  }

  toggleDistrict(distVal: string): void {
    if (distVal === 'ALL') {
      this.summaryService.selectedDistricts.set([]);
      return;
    }
    const current = this.summaryService.selectedDistricts();
    if (current.includes(distVal)) {
      this.summaryService.selectedDistricts.set(current.filter(d => d !== distVal));
    } else {
      this.summaryService.selectedDistricts.set([...current, distVal]);
    }
  }

  selectStage(stVal: string): void {
    const current = this.summaryService.selectedStage();
    if (stVal === 'ALL' || current === stVal) {
      this.summaryService.selectedStage.set('ALL');
    } else {
      this.summaryService.selectedStage.set(stVal);
    }
  }

  togglePaymentFilter(payVal: string): void {
    if (payVal === 'ALL') {
      this.summaryService.selectedPaymentFilters.set([]);
      return;
    }
    const current = this.summaryService.selectedPaymentFilters();
    if (current.includes(payVal)) {
      this.summaryService.selectedPaymentFilters.set(current.filter(k => k !== payVal));
    } else {
      this.summaryService.selectedPaymentFilters.set([...current, payVal]);
    }
  }

  toggleNetMeterColumn(checked: boolean): void {
    this.summaryService.showNetMeterColumn.set(checked);
  }

  clearFilters(): void {
    this.summaryService.searchText.set('');
    this.summaryService.selectedPartners.set([]);
    this.summaryService.selectedExcelStatuses.set([]);
    this.summaryService.selectedDistricts.set([]);
    this.summaryService.selectedStage.set('ALL');
    this.summaryService.selectedPaymentFilters.set([]);
    this.summaryService.showNetMeterColumn.set(false);
  }
}
