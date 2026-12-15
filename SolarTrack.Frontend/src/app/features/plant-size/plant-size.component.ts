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
  batteryAh = signal<number>(100);
  backupDays = signal<number>(1);
  isLoadModalOpen = signal<boolean>(false);
  copied = signal<boolean>(false);

  readonly voltageOptions = [12, 24, 48, 72, 96, 120, 240];
  readonly standardPanelWp = 550; // Standard Odisha DCR panel wattage (540-580 Wp)

  loadItems = signal<LoadItem[]>([
    { id: 'refrigerator', name: 'Refrigerator', capacityW: 250, quantity: 1, selected: false },
    { id: 'pump', name: 'Pump (1 HP)', capacityW: 750, quantity: 1, selected: false },
    { id: 'fan', name: 'Fan', capacityW: 75, quantity: 2, selected: false },
    { id: 'grinder', name: 'Grinder', capacityW: 500, quantity: 1, selected: false },
    { id: 'ac', name: 'AC (1.5T)', capacityW: 1500, quantity: 1, selected: false },
    { id: 'cooler', name: 'Cooler', capacityW: 200, quantity: 1, selected: false },
    { id: 'tv', name: 'TV', capacityW: 100, quantity: 1, selected: false },
    { id: 'bulb', name: 'LED Bulb', capacityW: 15, quantity: 4, selected: false },
    { id: 'iron', name: 'Iron', capacityW: 1000, quantity: 1, selected: false },
    { id: 'geyser', name: 'Geyser', capacityW: 2000, quantity: 1, selected: false }
  ]);

  // Odisha average usable daily generation per kWp:
  // Ongrid: 4.0 units/kWp/day (~120 units/kW/month)
  // Hybrid: 3.6 units/kWp/day (includes battery conversion loss)
  // Offgrid: 3.2 units/kWp/day (battery loss + no grid export)
  generationFactor = computed(() => {
    switch (this.plantType()) {
      case 'Ongrid':
        return 4.0;
      case 'Hybrid':
        return 3.6;
      case 'Offgrid':
        return 3.2;
    }
  });

  // Solar Plant Capacity (kWp) = Daily Units / Odisha Generation Factor
  plantCapacityKw = computed(() => {
    const units = Math.max(0, Number(this.dailyUnits()) || 0);
    const factor = this.generationFactor();
    return units > 0 && factor > 0 ? units / factor : 0;
  });

  // Estimated Monthly Units in Odisha
  monthlyUnits = computed(() => this.plantCapacityKw() * this.generationFactor() * 30);

  // Panel count & actual DC kWp using standard 550 Wp Odisha DCR panels
  panelCount = computed(() => {
    const watts = this.plantCapacityKw() * 1000;
    return watts > 0 ? Math.ceil(watts / this.standardPanelWp) : 0;
  });

  actualPanelKw = computed(() => (this.panelCount() * this.standardPanelWp) / 1000);

  // Approx. shadow-free roof area (~95 sq.ft per kWp)
  roofAreaSqFt = computed(() => Math.round(this.actualPanelKw() * 95));

  // Ongrid / Hybrid Inverter = Plant capacity * 0.8 to 1.0 (DC:AC 1.0 - 1.25)
  inverterMinKw = computed(() => this.plantCapacityKw() * 0.8);
  inverterMaxKw = computed(() => this.plantCapacityKw() * 1.0);

  // Odisha DISCOM (TPCODL/TPNODL/TPWODL/TPSODL) phase guideline: <= 5 kW 1-Phase, > 5 kW 3-Phase
  phaseLabel = computed(() => (this.inverterMaxKw() > 5 ? '3-Phase (415V)' : '1-Phase (230V)'));

  // Offgrid minimum inverter in kVA (at 0.8 PF)
  offgridMinInverterKva = computed(() => this.plantCapacityKw() / 0.8);

  // Battery calculations (Hybrid & Offgrid)
  showBattery = computed(() => this.plantType() === 'Hybrid' || this.plantType() === 'Offgrid');

  // Lithium (LiFePO4): 80% DoD, 92% inverter eff -> factor = 1 / (0.80 * 0.92) = 1.36
  lithiumKwh = computed(() => {
    const bUnits = Math.max(0, Number(this.backupUnits()) || 0);
    const days = Math.max(1, Number(this.backupDays()) || 1);
    return bUnits > 0 ? bUnits * days * 1.36 : 0;
  });

  // Tubular (Lead-Acid): 50% DoD, 92% inverter eff -> factor = 1 / (0.50 * 0.92) = 2.17
  tubularKwh = computed(() => {
    const bUnits = Math.max(0, Number(this.backupUnits()) || 0);
    const days = Math.max(1, Number(this.backupDays()) || 1);
    return bUnits > 0 ? bUnits * days * 2.17 : 0;
  });

  lithiumAh = computed(() => {
    const v = Number(this.voltage()) || 0;
    return v > 0 ? (this.lithiumKwh() * 1000) / v : 0;
  });

  tubularAh = computed(() => {
    const v = Number(this.voltage()) || 0;
    return v > 0 ? (this.tubularKwh() * 1000) / v : 0;
  });

  // Number of 12V Tubular batteries in series for selected DC bus voltage
  tubularBatteryCount12V = computed(() => Math.max(1, Math.round((Number(this.voltage()) || 12) / 12)));

  // Battery counts based on user-entered Ah (default 100Ah)
  lithiumBatteryCount = computed(() => {
    const ah = Math.max(0, Number(this.batteryAh()) || 0);
    return ah > 0 && this.lithiumAh() > 0 ? Math.ceil(this.lithiumAh() / ah) : 0;
  });

  tubularParallelStrings = computed(() => {
    const ah = Math.max(0, Number(this.batteryAh()) || 0);
    return ah > 0 && this.tubularAh() > 0 ? Math.ceil(this.tubularAh() / ah) : 0;
  });

  tubularTotalBatteryCount = computed(() =>
    this.tubularBatteryCount12V() * this.tubularParallelStrings()
  );

  // Actual installed battery bank capacity (kWh) & usable backup (kWh)
  lithiumInstalledKwh = computed(() => {
    const ah = Math.max(0, Number(this.batteryAh()) || 0);
    const v = Number(this.voltage()) || 0;
    return (this.lithiumBatteryCount() * v * ah) / 1000;
  });

  lithiumUsableKwh = computed(() => this.lithiumInstalledKwh() * 0.8 * 0.92);

  tubularInstalledKwh = computed(() => {
    const ah = Math.max(0, Number(this.batteryAh()) || 0);
    return (this.tubularTotalBatteryCount() * 12 * ah) / 1000;
  });

  tubularUsableKwh = computed(() => this.tubularInstalledKwh() * 0.5 * 0.92);

  // Solar-to-Battery energy balance check (accounting for round-trip charging/inverter losses)
  // Lithium ~85% round-trip efficiency, Tubular ~78% round-trip efficiency
  solarNeededForLithium = computed(() => {
    const backup = Math.max(0, Number(this.backupUnits()) || 0);
    return backup > 0 ? backup / 0.85 : 0;
  });

  solarNeededForTubular = computed(() => {
    const backup = Math.max(0, Number(this.backupUnits()) || 0);
    return backup > 0 ? backup / 0.78 : 0;
  });

  maxLithiumBackupFromSolar = computed(() => Math.max(0, Number(this.dailyUnits()) || 0) * 0.85);
  maxTubularBackupFromSolar = computed(() => Math.max(0, Number(this.dailyUnits()) || 0) * 0.78);

  isBackupExceedingSolar = computed(() => {
    const daily = Math.max(0, Number(this.dailyUnits()) || 0);
    return this.solarNeededForLithium() > daily;
  });

  daytimeBalanceKwh = computed(() => {
    const daily = Math.max(0, Number(this.dailyUnits()) || 0);
    return Math.max(0, daily - this.solarNeededForLithium());
  });

  // Days required to charge the battery from Daily Solar (with zero daytime load)
  chargeDaysNeeded = computed(() => {
    const daily = Math.max(0, Number(this.dailyUnits()) || 0);
    return daily > 0 ? this.solarNeededForLithium() / daily : 0;
  });

  // Minimum solar plant kWp needed to generate enough energy in 1 day for this backup
  minSolarForBackupKw = computed(() => {
    const factor = this.generationFactor();
    return this.solarNeededForLithium() > 0 && factor > 0 ? this.solarNeededForLithium() / factor : 0;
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

  // Recommended Offgrid Inverter capacity (kVA at 0.8 PF) from simultaneous load
  offgridInverterKva = computed(() => this.totalSimultaneousLoadKw() / 0.8);

  // Final Offgrid Inverter recommendation: must cover both solar array & simultaneous load
  offgridRecommendedKva = computed(() =>
    Math.max(this.offgridMinInverterKva(), this.offgridInverterKva())
  );

  // Standard Indian/Odisha Offgrid Inverter kVA ratings
  offgridStandardKva = computed(() => {
    const req = this.offgridRecommendedKva();
    if (req <= 0) return 0;
    const slabs = [1, 1.5, 2, 2.5, 3, 3.75, 5, 6, 7.5, 10, 12.5, 15, 20];
    return slabs.find(s => s >= req) ?? Math.ceil(req);
  });

  selectedLoadCount = computed(() => this.loadItems().filter(i => i.selected).length);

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
    const qty = Math.max(0, Number(value) || 0);
    this.loadItems.update(items =>
      items.map(item => (item.id === id ? { ...item, quantity: qty } : item))
    );
  }

  clearLoadSelection(): void {
    this.loadItems.update(items => items.map(item => ({ ...item, selected: false })));
  }

  openLoadModal(): void {
    this.isLoadModalOpen.set(true);
  }

  closeLoadModal(): void {
    this.isLoadModalOpen.set(false);
  }

  copyNote(): void {
    const lines: string[] = [
      `Plant Size Note - Odisha (${this.plantType()})`,
      `• Daily Units: ${this.dailyUnits() || 0} kWh (~${Math.round(this.monthlyUnits())} units/month)`,
    ];
    if (this.showBattery()) {
      lines.push(`• Backup Units: ${this.backupUnits() || 0} kWh`);
    }
    lines.push('');
    lines.push(`1. Plant Capacity: ${this.plantCapacityKw().toFixed(2)} kWp`);
    lines.push(`   - Odisha Yield (${this.plantType()}): ${this.dailyUnits() || 0} / ${this.generationFactor().toFixed(1)} = ${this.plantCapacityKw().toFixed(2)} kWp`);
    lines.push(`   - Panels (${this.standardPanelWp}Wp): ${this.panelCount()} Nos. (${this.actualPanelKw().toFixed(2)} kWp) | Roof: ~${this.roofAreaSqFt()} sq.ft`);

    if (this.plantType() === 'Offgrid') {
      lines.push(`2. Inverter Capacity: ${this.plantCapacityKw().toFixed(2)} kW / ${this.offgridMinInverterKva().toFixed(2)} kVA (Min)`);
      if (this.totalSimultaneousLoadW() > 0) {
        lines.push(`   - Simultaneous Load: ${Math.round(this.totalSimultaneousLoadW())} W (${this.totalSimultaneousLoadKw().toFixed(2)} kW)`);
        lines.push(`   - Recommended Inverter (0.8 PF): ${this.offgridInverterKva().toFixed(2)} kVA`);
      }
    } else {
      lines.push(`2. Inverter Capacity: ${this.inverterMinKw().toFixed(2)} - ${this.inverterMaxKw().toFixed(2)} kW (${this.phaseLabel()})`);
      lines.push(`   - DC:AC Sizing: ${this.plantCapacityKw().toFixed(2)} × 0.8 to 1.0`);
    }

    if (this.showBattery()) {
      const ah = Number(this.batteryAh()) || 100;
      const days = Math.max(1, Number(this.backupDays()) || 1);
      lines.push(`3. Battery (${days} Day, ${this.voltage()}V, ${ah}Ah):`);
      lines.push(`   - Lithium (80% DoD): ${this.lithiumKwh().toFixed(2)} kWh / ${Math.round(this.lithiumAh())} Ah -> ${this.lithiumBatteryCount()} Nos. (${this.voltage()}V ${ah}Ah, Bank: ${this.lithiumInstalledKwh().toFixed(2)} kWh)`);
      lines.push(`   - Tubular (50% DoD): ${this.tubularKwh().toFixed(2)} kWh / ${Math.round(this.tubularAh())} Ah -> ${this.tubularTotalBatteryCount()} Nos. (12V ${ah}Ah, Bank: ${this.tubularInstalledKwh().toFixed(2)} kWh)`);
    }

    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    });
  }
}
