import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GroupedDispatchConsignment, GroupedInwardConsignment } from '../../models/inventory.model';
import { IconComponent } from '../../../../shared/components/icon/icon.component';

@Component({
  selector: 'app-consignment-summary-modal',
  standalone: true,
  imports: [CommonModule, IconComponent],
  templateUrl: './consignment-summary-modal.component.html',
  styleUrls: ['./consignment-summary-modal.component.scss']
})
export class ConsignmentSummaryModalComponent {
  @Input() inward: GroupedInwardConsignment | null = null;
  @Input() dispatch: GroupedDispatchConsignment | null = null;
  @Output() close = new EventEmitter<void>();

  getLineGst(totalCost: number, gstRate: number): number {
    return Math.round((Number(totalCost) || 0) * ((Number(gstRate) || 0) / 100) * 100) / 100;
  }

  getLineTotalWithGst(totalCost: number, gstRate: number): number {
    return Math.round(((Number(totalCost) || 0) + this.getLineGst(totalCost, gstRate)) * 100) / 100;
  }

  formatDate(d?: string): string {
    if (!d) return '-';
    const parts = d.split('-');
    if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
    return d;
  }
}
