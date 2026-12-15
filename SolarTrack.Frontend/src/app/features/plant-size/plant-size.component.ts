import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export type PlantType = 'Ongrid' | 'Offgrid' | 'Hybrid';

export interface LoadItem {
  id: string;
  name: string;
  capacityW: number;
  quantity: number;
  selected: boolean;
}

@Component({
  selector: 'app-plant-size',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './plant-size.component.html',
  styleUrls: ['./plant-size.component.scss']
})
export class PlantSizeComponent {
  plantType = signal<PlantType>('Ongrid');
  dailyUnits = signal<number>(10);
  backupUnits = signal<number>(5);
  voltage = signal<number>(48);
  isLoadModalOpen = signal<boolean>(false);

  readonly voltageOptions = [12, 24, 48, 72, 96, 120, 240];

  loadItems = signal<LoadItem[]>([
    { id: 'refrigerator', name: 'Refrigerator', capacityW: 250, quantity: 1, selected: false },
    { id: 'pump', name: 'Pump', capacityW: 750, quantity: 1, selected: false },
    { id: 'fan', name: 'Fan', capacityW: 75, quantity: 2, selected: false },
    { id: 'grinder', name: 'Grinder', capacityW: 500, quantity: 1, selected: false },
    { id: 'ac', name: 'AC', capacityW: 1500, quantity: 1, selected: false },
    { id: 'cooler', name: 'Cooler', capacityW: 200, quantity: 1, selected: false },
    { id: 'tv', name: 'TV', capacityW: 100, quantity: 1, selected: false },
    { id: 'bulb', name: 'Bulb', capacityW: 15, quantity: 4, selected: false },
    { id: 'iron', name: 'Iron', capacityW: 1000, quantity: 1, selected: false },
    { id: 'guizer', name: 'Guizer', capacityW: 2000, quantity: 1, selected: false }
  ]);

  // Solar Plant Capacity = Daily Units / 3.1
  plantCapacityKw = computed(() => {
    const units = Number(this.dailyUnits()) || 0;
    return units > 0 ? units / 3.1 : 0;
  });

  // Ongrid / Hybrid Inverter = Plant capacity * 0.8 to 1.0
  inverterMinKw = computed(() => this.plantCapacityKw() * 0.8);
  inverterMaxKw = computed(() => this.plantCapacityKw() * 1.0);

  // Battery calculations (Hybrid & Offgrid use Backup Units * Days * factor)
  showBattery = computed(() => this.plantType() === 'Hybrid' || this.plantType() === 'Offgrid');

  lithiumKwh = computed(() => {
    const bUnits = Number(this.backupUnits()) || 0;
    return bUnits > 0 ? bUnits * 1 * 1.36 : 0;
  });

  tubularKwh = computed(() => {
    const bUnits = Number(this.backupUnits()) || 0;
    return bUnits > 0 ? bUnits * 1 * 2.17 : 0;
  });

  lithiumAh = computed(() => {
    const v = Number(this.voltage()) || 0;
    return v > 0 ? (this.lithiumKwh() * 1000) / v : 0;
  });

  tubularAh = computed(() => {
    const v = Number(this.voltage()) || 0;
    return v > 0 ? (this.tubularKwh() * 1000) / v : 0;
  });

  // Offgrid simultaneous load & inverter capacity
  totalSimultaneousLoadW = computed(() => {
    return this.loadItems().reduce((sum, item) => {
      if (!item.selected) return sum;
      const cap = Math.max(0, Number(item.capacityW) || 0);
      const qty = Math.max(0, Number(item.quantity) || 0);
      return sum + cap * qty;
    }, 0);
  });

  totalSimultaneousLoadKw = computed(() => this.totalSimultaneousLoadW() / 1000);

  // Recommended Offgrid Inverter capacity (kVA at 0.8 PF)
  offgridInverterKva = computed(() => this.totalSimultaneousLoadKw() / 0.8);

  toggleItem(id: string): void {
    this.loadItems.update(items =>
      items.map(item => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  }

  updateItemCapacity(id: string, value: number): void {
    const cap = Math.max(0, Number(value) || 0);
    this.loadItems.update(items =>
      items.map(item => (item.id === id ? { ...item, capacityW: cap } : item))
    );
  }

  updateItemQuantity(id: string, value: number): void {
    const qty = Math.max(1, Number(value) || 1);
    this.loadItems.update(items =>
      items.map(item => (item.id === id ? { ...item, quantity: qty } : item))
    );
  }

  openLoadModal(): void {
    this.isLoadModalOpen.set(true);
  }

  closeLoadModal(): void {
    this.isLoadModalOpen.set(false);
  }
}
