import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export type PlantType = 'Ongrid' | 'Offgrid' | 'Hybrid';
export type PlantSizeTab = 'note' | 'specs';

export interface StandardSpecRow {
  kw: number;
  panels550W: number;
  dailyUnits: number;
  ongridInverterKw: number;
  offgridInverterKva: number;
  phase: string;
  batteryVoltage: string;
  batteryVoltageNum: number;
  lithiumKwh: number;
  lithiumAh: number;
  lithiumNos: number;
  tubularKwh: number;
  tubularAh: number;
  tubularNos: number;
}

export interface MonthlyGenPoint {
  month: string;
  days: number;
  kwhPerKwDay: number;
  kwh: number;
}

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
  activeTab = signal<PlantSizeTab>('note');
  specPlantType = signal<PlantType>('Ongrid');
  specSearch = signal<string>('');
  specLimit = signal<number>(50);

  // Popups for Standard Specs tab
  selectedMonthlySpec = signal<StandardSpecRow | null>(null);
  selectedBackupSpec = signal<StandardSpecRow | null>(null);
  backupGraphLoadPct = signal<number>(50);

  // Odisha real-world rooftop AC metered yield (kWh / kWp / day) — accounts for heat derating, dust & monsoon (~3.42 avg)
  readonly odishaMonthlyYield: { month: string; days: number; factor: number }[] = [
    { month: 'Jan', days: 31, factor: 3.5 },
    { month: 'Feb', days: 28, factor: 4.0 },
    { month: 'Mar', days: 31, factor: 4.3 },
    { month: 'Apr', days: 30, factor: 4.4 },
    { month: 'May', days: 31, factor: 4.1 },
    { month: 'Jun', days: 30, factor: 2.9 },
    { month: 'Jul', days: 31, factor: 2.3 },
    { month: 'Aug', days: 31, factor: 2.4 },
    { month: 'Sep', days: 30, factor: 2.8 },
    { month: 'Oct', days: 31, factor: 3.4 },
    { month: 'Nov', days: 30, factor: 3.6 },
    { month: 'Dec', days: 31, factor: 3.4 }
  ];

  readonly allStandardSpecs: StandardSpecRow[] = Array.from({ length: 1000 }, (_, idx) => {
    const kw = idx + 1;
    const panels550W = Math.ceil((kw * 1000) / 550);
    const dailyUnits = Math.round(kw * 3.5);
    const ongridInverterKw = kw;
    const offgridInverterKva = Math.ceil((kw / 0.8) * 10) / 10;
    const phase = kw <= 5 ? '1-Phase (230V)' : kw <= 100 ? '3-Phase (415V)' : '3-Phase (HT/LT)';
    const batteryVoltageNum =
      kw === 1 ? 12 :
      kw === 2 ? 24 :
      kw <= 5 ? 48 :
      kw <= 10 ? 96 :
      kw <= 15 ? 120 :
      kw <= 30 ? 240 : 384;
    const batteryVoltage = kw <= 30 ? `${batteryVoltageNum}V` : `${batteryVoltageNum}V HV`;
    // Standard 50% daily backup (2 kWh usable per kW): Lithium * 1.36, Tubular * 2.17
    const lithiumKwh = Math.round(kw * 2 * 1.36 * 10) / 10;
    const tubularKwh = Math.round(kw * 2 * 2.17 * 10) / 10;
    const lithiumAh = Math.round((lithiumKwh * 1000) / batteryVoltageNum);
    const tubularAh = Math.round((tubularKwh * 1000) / batteryVoltageNum);
    const lithiumNos = Math.ceil(lithiumAh / 100);
    const tubularNos = Math.max(1, Math.round(batteryVoltageNum / 12)) * Math.ceil(tubularAh / 100);
    return {
      kw,
      panels550W,
      dailyUnits,
      ongridInverterKw,
      offgridInverterKva,
      phase,
      batteryVoltage,
      batteryVoltageNum,
      lithiumKwh,
      lithiumAh,
      lithiumNos,
      tubularKwh,
      tubularAh,
      tubularNos
    };
  });

  filteredSpecs = computed(() => {
    const q = this.specSearch().trim().toLowerCase();
    if (!q) {
      return this.allStandardSpecs.slice(0, this.specLimit());
    }
    const cleanNum = q.replace(/[^0-9]/g, '');
    return this.allStandardSpecs.filter(row => {
      if (cleanNum && String(row.kw) === cleanNum) return true;
      return (
        String(row.kw).includes(q) ||
        `${row.kw}kw`.includes(q.replace(/\s+/g, '')) ||
        row.phase.toLowerCase().includes(q) ||
        row.batteryVoltage.toLowerCase().includes(q)
      );
    }).slice(0, 100);
  });

  totalMatchingSpecs = computed(() => {
    const q = this.specSearch().trim().toLowerCase();
    if (!q) return this.allStandardSpecs.length;
    const cleanNum = q.replace(/[^0-9]/g, '');
    return this.allStandardSpecs.filter(row => {
      if (cleanNum && String(row.kw) === cleanNum) return true;
      return (
        String(row.kw).includes(q) ||
        `${row.kw}kw`.includes(q.replace(/\s+/g, '')) ||
        row.phase.toLowerCase().includes(q) ||
        row.batteryVoltage.toLowerCase().includes(q)
      );
    }).length;
  });

  specYieldRatio = computed(() => {
    switch (this.specPlantType()) {
      case 'Ongrid':
        return 1.0; // 4.0 kWh/kWp/day
      case 'Hybrid':
        return 0.9; // 3.6 kWh/kWp/day
      case 'Offgrid':
        return 0.8; // 3.2 kWh/kWp/day
    }
  });

  monthlyGenerationData = computed<MonthlyGenPoint[]>(() => {
    const spec = this.selectedMonthlySpec();
    if (!spec) return [];
    const ratio = this.specYieldRatio();
    return this.odishaMonthlyYield.map(m => {
      const rate = Math.round(m.factor * ratio * 10) / 10;
      return {
        month: m.month,
        days: m.days,
        kwhPerKwDay: rate,
        kwh: Math.round(spec.kw * rate * m.days)
      };
    });
  });

  maxMonthlyKwh = computed(() => {
    const data = this.monthlyGenerationData();
    return data.length ? Math.max(...data.map(d => d.kwh), 1) : 1;
  });

  annualGenerationKwh = computed(() =>
    this.monthlyGenerationData().reduce((sum, m) => sum + m.kwh, 0)
  );

  // Backup time graph calculations for selected row
  backupLoadKw = computed(() => {
    const spec = this.selectedBackupSpec();
    if (!spec) return 0;
    return (spec.kw * this.backupGraphLoadPct()) / 100;
  });

  lithiumBackupHours = computed(() => {
    const spec = this.selectedBackupSpec();
    const load = this.backupLoadKw();
    if (!spec || load <= 0) return 0;
    const usableKwh = spec.lithiumKwh * 0.8 * 0.92;
    return usableKwh / load;
  });

  tubularBackupHours = computed(() => {
    const spec = this.selectedBackupSpec();
    const load = this.backupLoadKw();
    if (!spec || load <= 0) return 0;
    const usableKwh = spec.tubularKwh * 0.5 * 0.92;
    return usableKwh / load;
  });

  // SVG polyline points for remaining battery % over time (X: 0..240, Y: 0..100)
  backupGraphMaxHours = computed(() => {
    const maxH = Math.max(this.lithiumBackupHours(), this.tubularBackupHours(), 1);
    return Math.ceil(maxH);
  });

  lithiumCurvePoints = computed(() => {
    const h = this.lithiumBackupHours();
    const maxH = this.backupGraphMaxHours();
    if (h <= 0 || maxH <= 0) return '0,10 240,10';
    const xEnd = Math.min(240, (h / maxH) * 240);
    // Remaining SoC drops linearly from 100% (y=10) to 20% (y=90)
    return `20,10 ${(20 + xEnd * 0.9).toFixed(1)},82`;
  });

  tubularCurvePoints = computed(() => {
    const h = this.tubularBackupHours();
    const maxH = this.backupGraphMaxHours();
    if (h <= 0 || maxH <= 0) return '0,10 240,10';
    const xEnd = Math.min(240, (h / maxH) * 240);
    // Remaining SoC drops linearly from 100% (y=10) to 50% (y=55)
    return `20,10 ${(20 + xEnd * 0.9).toFixed(1)},55`;
  });

  plantType = signal<PlantType>('Ongrid');
  dailyUnits = signal<number>(10);
  backupUnits = signal<number>(5);
  // Note tab: separate Voltage & Ah for Lithium and Tubular
  lithiumVoltage = signal<number>(48);
  lithiumBatteryAh = signal<number>(100);
  tubularVoltage = signal<number>(48);
  tubularBatteryAh = signal<number>(100);
  backupDays = signal<number>(1);
  isLoadModalOpen = signal<boolean>(false);
  copied = signal<boolean>(false);

  readonly voltageOptions = [12, 24, 48, 72, 96, 120, 240];
  readonly specVoltageOptions = [12, 24, 48, 72, 96, 120, 240, 384];
  readonly standardPanelWp = 550; // Standard Odisha DCR panel wattage (540-580 Wp)

  // Standard Specs tab: per-row Voltage & Ah overrides for Lithium and Tubular
  specBatteryOverrides = signal<Record<number, { liV?: number; liAh?: number; tubV?: number; tubAh?: number }>>({});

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

  // Odisha real-world rooftop usable daily generation per kWp:
  // Ongrid: 3.5 units/kWp/day (~105 units/kW/month)
  // Hybrid: 3.2 units/kWp/day (includes battery conversion loss)
  // Offgrid: 2.9 units/kWp/day (battery loss + no grid export)
  generationFactor = computed(() => {
    switch (this.plantType()) {
      case 'Ongrid':
        return 3.5;
      case 'Hybrid':
        return 3.2;
      case 'Offgrid':
        return 2.9;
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

  // Inverter Sizing:
  // Ongrid: 0.80 - 1.00 * Plant kWp (DC:AC 1.0 - 1.25)
  // Hybrid: 0.90 - 1.00 * Plant kWp (sized to handle both PV array & battery charge/discharge)
  inverterMinFactor = computed(() => (this.plantType() === 'Hybrid' ? 0.9 : 0.8));
  inverterMinKw = computed(() => this.plantCapacityKw() * this.inverterMinFactor());
  inverterMaxKw = computed(() => this.plantCapacityKw() * 1.0);

  // Standard Indian/Odisha Ongrid & Hybrid inverter sizes (kW)
  standardGridInverterKw = computed(() => {
    const minReq = this.plantCapacityKw() * (this.plantType() === 'Hybrid' ? 0.95 : 0.85);
    if (minReq <= 0) return 0;
    const slabs =
      this.plantType() === 'Hybrid'
        ? [2, 3, 3.6, 5, 6, 8, 10, 12, 15, 20, 25, 30]
        : [1, 2, 3, 3.3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 50];
    return slabs.find(s => s >= minReq) ?? Math.ceil(minReq);
  });

  // Inverter type descriptions for Odisha market
  inverterTypeLabel = computed(() => {
    switch (this.plantType()) {
      case 'Ongrid':
        return 'Grid-Tied String Inverter (Net Metering, No Battery)';
      case 'Offgrid':
        return 'Offgrid Solar PCU (MPPT Inverter + Battery Charger)';
      case 'Hybrid':
        return 'Hybrid Bi-Directional Inverter (Solar + Battery + Grid)';
    }
  });

  specInverterTypeLabel = computed(() => {
    switch (this.specPlantType()) {
      case 'Ongrid':
        return 'Grid-Tied String Inverter';
      case 'Offgrid':
        return 'Offgrid Solar PCU (MPPT)';
      case 'Hybrid':
        return 'Hybrid Bi-Directional Inverter';
    }
  });

  // Odisha DISCOM (TPCODL/TPNODL/TPWODL/TPSODL) phase guideline: <= 5 kW 1-Phase, > 5 kW 3-Phase
  phaseLabel = computed(() => (this.standardGridInverterKw() > 5 ? '3-Phase (415V)' : '1-Phase (230V)'));

  // Offgrid: Solar array support requires ~1 kVA per kWp; Load requires Load(kW) / 0.8 PF
  offgridMinInverterKva = computed(() => this.plantCapacityKw());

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
    const v = Number(this.lithiumVoltage()) || 0;
    return v > 0 ? (this.lithiumKwh() * 1000) / v : 0;
  });

  tubularAh = computed(() => {
    const v = Number(this.tubularVoltage()) || 0;
    return v > 0 ? (this.tubularKwh() * 1000) / v : 0;
  });

  // Number of 12V Tubular batteries in series for selected DC bus voltage
  tubularBatteryCount12V = computed(() => Math.max(1, Math.round((Number(this.tubularVoltage()) || 12) / 12)));

  // Battery counts based on user-entered Ah (default 100Ah)
  lithiumBatteryCount = computed(() => {
    const ah = Math.max(0, Number(this.lithiumBatteryAh()) || 0);
    return ah > 0 && this.lithiumAh() > 0 ? Math.ceil(this.lithiumAh() / ah) : 0;
  });

  tubularParallelStrings = computed(() => {
    const ah = Math.max(0, Number(this.tubularBatteryAh()) || 0);
    return ah > 0 && this.tubularAh() > 0 ? Math.ceil(this.tubularAh() / ah) : 0;
  });

  tubularTotalBatteryCount = computed(() =>
    this.tubularBatteryCount12V() * this.tubularParallelStrings()
  );

  // Actual installed battery bank capacity (kWh) & usable backup (kWh)
  lithiumInstalledKwh = computed(() => {
    const ah = Math.max(0, Number(this.lithiumBatteryAh()) || 0);
    const v = Number(this.lithiumVoltage()) || 0;
    return (this.lithiumBatteryCount() * v * ah) / 1000;
  });

  lithiumUsableKwh = computed(() => this.lithiumInstalledKwh() * 0.8 * 0.92);

  tubularInstalledKwh = computed(() => {
    const ah = Math.max(0, Number(this.tubularBatteryAh()) || 0);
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

  showMoreSpecs(): void {
    this.specLimit.update(v => Math.min(1000, v + 50));
  }

  openMonthlyModal(row: StandardSpecRow): void {
    this.selectedMonthlySpec.set(row);
  }

  closeMonthlyModal(): void {
    this.selectedMonthlySpec.set(null);
  }

  openBackupModal(row: StandardSpecRow): void {
    this.backupGraphLoadPct.set(50);
    this.selectedBackupSpec.set(row);
  }

  closeBackupModal(): void {
    this.selectedBackupSpec.set(null);
  }

  getSpecLiV(row: StandardSpecRow): number {
    return this.specBatteryOverrides()[row.kw]?.liV ?? row.batteryVoltageNum;
  }

  getSpecLiAh(row: StandardSpecRow): number {
    return this.specBatteryOverrides()[row.kw]?.liAh ?? 100;
  }

  getSpecLiTotalAh(row: StandardSpecRow): number {
    const v = this.getSpecLiV(row);
    return v > 0 ? Math.round((row.lithiumKwh * 1000) / v) : 0;
  }

  getSpecLiNos(row: StandardSpecRow): number {
    const ah = this.getSpecLiAh(row);
    const totalAh = this.getSpecLiTotalAh(row);
    return ah > 0 && totalAh > 0 ? Math.ceil(totalAh / ah) : 0;
  }

  getSpecTubV(row: StandardSpecRow): number {
    return this.specBatteryOverrides()[row.kw]?.tubV ?? row.batteryVoltageNum;
  }

  getSpecTubAh(row: StandardSpecRow): number {
    return this.specBatteryOverrides()[row.kw]?.tubAh ?? 100;
  }

  getSpecTubTotalAh(row: StandardSpecRow): number {
    const v = this.getSpecTubV(row);
    return v > 0 ? Math.round((row.tubularKwh * 1000) / v) : 0;
  }

  getSpecTubNos(row: StandardSpecRow): number {
    const v = this.getSpecTubV(row);
    const ah = this.getSpecTubAh(row);
    const totalAh = this.getSpecTubTotalAh(row);
    if (ah <= 0 || totalAh <= 0) return 0;
    const series = Math.max(1, Math.round(v / 12));
    const parallel = Math.ceil(totalAh / ah);
    return series * parallel;
  }

  updateSpecBattery(kw: number, patch: { liV?: number; liAh?: number; tubV?: number; tubAh?: number }): void {
    this.specBatteryOverrides.update(map => ({
      ...map,
      [kw]: { ...map[kw], ...patch }
    }));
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
      lines.push(`2. Inverter Capacity: ${this.offgridStandardKva()} kVA (Req: ${this.offgridRecommendedKva().toFixed(2)} kVA)`);
      lines.push(`   - Solar Min: ${this.offgridMinInverterKva().toFixed(2)} kVA`);
      if (this.totalSimultaneousLoadW() > 0) {
        lines.push(`   - Simultaneous Load: ${Math.round(this.totalSimultaneousLoadW())} W (${this.totalSimultaneousLoadKw().toFixed(2)} kW) -> ${this.offgridInverterKva().toFixed(2)} kVA (0.8 PF)`);
      }
    } else {
      lines.push(`2. Inverter Capacity: ${this.standardGridInverterKw()} kW (${this.phaseLabel()})`);
      lines.push(`   - Sizing Range: ${this.inverterMinKw().toFixed(2)} - ${this.inverterMaxKw().toFixed(2)} kW`);
    }

    if (this.showBattery()) {
      const liAh = Number(this.lithiumBatteryAh()) || 100;
      const tubAh = Number(this.tubularBatteryAh()) || 100;
      const days = Math.max(1, Number(this.backupDays()) || 1);
      lines.push(`3. Battery (${days} Day):`);
      lines.push(`   - Lithium (${this.lithiumVoltage()}V, ${liAh}Ah): ${this.lithiumKwh().toFixed(2)} kWh / ${Math.round(this.lithiumAh())} Ah -> ${this.lithiumBatteryCount()} Nos. (Bank: ${this.lithiumInstalledKwh().toFixed(2)} kWh)`);
      lines.push(`   - Tubular (${this.tubularVoltage()}V, ${tubAh}Ah): ${this.tubularKwh().toFixed(2)} kWh / ${Math.round(this.tubularAh())} Ah -> ${this.tubularTotalBatteryCount()} Nos. (12V ${tubAh}Ah, Bank: ${this.tubularInstalledKwh().toFixed(2)} kWh)`);
    }

    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    });
  }
}
