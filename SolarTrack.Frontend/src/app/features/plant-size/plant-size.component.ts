import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export type PlantType = 'Ongrid' | 'Offgrid' | 'Hybrid';
export type PlantSizeTab = 'note' | 'specs' | 'daily-units';
export type BatteryType = 'lithium' | 'tubular';

export interface DailyApplianceSpec {
  label: string;
  watts: number;
  dutyFactor: number;
}

export interface DailyApplianceItem {
  id: string;
  name: string;
  category: string;
  selected: boolean;
  quantity: number;
  watts: number;
  hoursPerDay: number;
  dutyFactor: number;
  selectedSpecIndex: number;
  specs: DailyApplianceSpec[];
}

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
  selectedBackupBatteryType = signal<BatteryType>('lithium');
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

  // Backup time graph calculations for selected row & battery type (uses current V & Ah inputs)
  backupLoadKw = computed(() => {
    const spec = this.selectedBackupSpec();
    if (!spec) return 0;
    return (spec.kw * this.backupGraphLoadPct()) / 100;
  });

  selectedBackupVoltage = computed(() => {
    const spec = this.selectedBackupSpec();
    if (!spec) return 0;
    const v = this.selectedBackupBatteryType() === 'lithium' ? this.getSpecLiV(spec) : this.getSpecTubV(spec);
    return Number(v) || 0;
  });

  selectedBackupAh = computed(() => {
    const spec = this.selectedBackupSpec();
    if (!spec) return 0;
    const ah = this.selectedBackupBatteryType() === 'lithium' ? this.getSpecLiAh(spec) : this.getSpecTubAh(spec);
    return Number(ah) || 0;
  });

  selectedBackupKwh = computed(() => {
    const spec = this.selectedBackupSpec();
    if (!spec) return 0;
    const v = this.selectedBackupVoltage();
    const ah = this.selectedBackupAh();
    if (v > 0 && ah > 0) {
      return this.round2((v * ah) / 1000);
    }
    return this.selectedBackupBatteryType() === 'lithium' ? spec.lithiumKwh : spec.tubularKwh;
  });

  selectedBackupHours = computed(() => {
    const spec = this.selectedBackupSpec();
    const load = this.backupLoadKw();
    if (!spec || load <= 0) return 0;
    const dod = this.selectedBackupBatteryType() === 'lithium' ? 0.8 : 0.5;
    const usableKwh = this.selectedBackupKwh() * dod * 0.92;
    return usableKwh / load;
  });

  // SVG polyline points for remaining battery % over time (X: 0..240, Y: 0..100)
  backupGraphMaxHours = computed(() => {
    return Math.ceil(Math.max(this.selectedBackupHours(), 1));
  });

  selectedBackupCurvePoints = computed(() => {
    const h = this.selectedBackupHours();
    const maxH = this.backupGraphMaxHours();
    if (h <= 0 || maxH <= 0) return '20,10 236,10';
    const xEnd = Math.min(240, (h / maxH) * 240);
    // Lithium drops 100% (y=10) -> 20% (y=82); Tubular drops 100% (y=10) -> 50% (y=55)
    const yEnd = this.selectedBackupBatteryType() === 'lithium' ? 82 : 55;
    return `20,10 ${(20 + xEnd * 0.9).toFixed(1)},${yEnd}`;
  });

  plantType = signal<PlantType>('Ongrid');
  dailyUnits = signal<number>(10);
  backupUnits = signal<number>(5);
  // Note tab: separate Voltage & Ah for Lithium and Tubular (coupled via kWh)
  lithiumVoltage = signal<number | null>(48);
  lithiumAh = signal<number | null>(141.67);
  tubularVoltage = signal<number | null>(48);
  tubularAh = signal<number | null>(226.04);
  backupDays = signal<number>(1);
  isLoadModalOpen = signal<boolean>(false);
  copied = signal<boolean>(false);

  readonly standardPanelWp = 550; // Standard Odisha DCR panel wattage (540-580 Wp)

  // Standard Specs tab: per-row Battery Type, Voltage & Ah overrides for Lithium and Tubular
  specBatteryOverrides = signal<Record<number, { type?: BatteryType; liV?: number | null; liAh?: number | null; tubV?: number | null; tubAh?: number | null }>>({});

  constructor() {
    // Keep Note tab Ah in sync when kWh (backupUnits / backupDays) changes
    effect(() => {
      const kwh = this.lithiumKwh();
      const v = untracked(() => Number(this.lithiumVoltage()) || 0);
      if (kwh <= 0) {
        this.lithiumAh.set(0);
      } else if (v > 0) {
        this.lithiumAh.set(this.round2((kwh * 1000) / v));
      }
    });

    effect(() => {
      const kwh = this.tubularKwh();
      const v = untracked(() => Number(this.tubularVoltage()) || 0);
      if (kwh <= 0) {
        this.tubularAh.set(0);
      } else if (v > 0) {
        this.tubularAh.set(this.round2((kwh * 1000) / v));
      }
    });
  }

  private round2(val: number): number {
    return Math.round(val * 100) / 100;
  }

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

  onLithiumVoltageChange(val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    this.lithiumVoltage.set(parsed);
    const v = parsed ?? 0;
    const kwh = this.lithiumKwh();
    if (v > 0 && kwh > 0) {
      this.lithiumAh.set(this.round2((kwh * 1000) / v));
    }
  }

  onLithiumAhChange(val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    this.lithiumAh.set(parsed);
    const ah = parsed ?? 0;
    const kwh = this.lithiumKwh();
    if (ah > 0 && kwh > 0) {
      this.lithiumVoltage.set(this.round2((kwh * 1000) / ah));
    }
  }

  onTubularVoltageChange(val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    this.tubularVoltage.set(parsed);
    const v = parsed ?? 0;
    const kwh = this.tubularKwh();
    if (v > 0 && kwh > 0) {
      this.tubularAh.set(this.round2((kwh * 1000) / v));
    }
  }

  onTubularAhChange(val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    this.tubularAh.set(parsed);
    const ah = parsed ?? 0;
    const kwh = this.tubularKwh();
    if (ah > 0 && kwh > 0) {
      this.tubularVoltage.set(this.round2((kwh * 1000) / ah));
    }
  }

  // Number of 12V Tubular batteries in series for entered DC bus voltage
  tubularBatteryCount12V = computed(() => {
    const v = Number(this.tubularVoltage()) || 0;
    return v > 0 ? Math.max(1, Math.round(v / 12)) : 0;
  });

  // Calculated bank kWh from current Volt & Ah inputs
  lithiumCalculatedKwh = computed(() => {
    const v = Number(this.lithiumVoltage()) || 0;
    const ah = Number(this.lithiumAh()) || 0;
    return (v * ah) / 1000;
  });

  tubularCalculatedKwh = computed(() => {
    const v = Number(this.tubularVoltage()) || 0;
    const ah = Number(this.tubularAh()) || 0;
    return (v * ah) / 1000;
  });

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

  openBackupModal(row: StandardSpecRow, batteryType: BatteryType): void {
    this.backupGraphLoadPct.set(50);
    this.selectedBackupBatteryType.set(batteryType);
    this.selectedBackupSpec.set(row);
  }

  closeBackupModal(): void {
    this.selectedBackupSpec.set(null);
  }

  getSpecLiV(row: StandardSpecRow): number | null {
    const override = this.specBatteryOverrides()[row.kw];
    return override && override.liV !== undefined ? override.liV : row.batteryVoltageNum;
  }

  getSpecLiAh(row: StandardSpecRow): number | null {
    const override = this.specBatteryOverrides()[row.kw];
    return override && override.liAh !== undefined ? override.liAh : row.lithiumAh;
  }

  getSpecTubV(row: StandardSpecRow): number | null {
    const override = this.specBatteryOverrides()[row.kw];
    return override && override.tubV !== undefined ? override.tubV : row.batteryVoltageNum;
  }

  getSpecTubAh(row: StandardSpecRow): number | null {
    const override = this.specBatteryOverrides()[row.kw];
    return override && override.tubAh !== undefined ? override.tubAh : row.tubularAh;
  }

  getSpecTubNos(row: StandardSpecRow): number {
    const v = Number(this.getSpecTubV(row)) || 0;
    return v > 0 ? Math.max(1, Math.round(v / 12)) : 0;
  }

  updateSpecLiV(row: StandardSpecRow, val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    const v = parsed ?? 0;
    const patch: { liV?: number | null; liAh?: number | null } = { liV: parsed };
    if (v > 0 && row.lithiumKwh > 0) {
      patch.liAh = this.round2((row.lithiumKwh * 1000) / v);
    }
    this.updateSpecBattery(row.kw, patch);
  }

  updateSpecLiAh(row: StandardSpecRow, val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    const ah = parsed ?? 0;
    const patch: { liV?: number | null; liAh?: number | null } = { liAh: parsed };
    if (ah > 0 && row.lithiumKwh > 0) {
      patch.liV = this.round2((row.lithiumKwh * 1000) / ah);
    }
    this.updateSpecBattery(row.kw, patch);
  }

  updateSpecTubV(row: StandardSpecRow, val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    const v = parsed ?? 0;
    const patch: { tubV?: number | null; tubAh?: number | null } = { tubV: parsed };
    if (v > 0 && row.tubularKwh > 0) {
      patch.tubAh = this.round2((row.tubularKwh * 1000) / v);
    }
    this.updateSpecBattery(row.kw, patch);
  }

  updateSpecTubAh(row: StandardSpecRow, val: number | string | null): void {
    const parsed = val === '' || val === null ? null : Number(val);
    const ah = parsed ?? 0;
    const patch: { tubV?: number | null; tubAh?: number | null } = { tubAh: parsed };
    if (ah > 0 && row.tubularKwh > 0) {
      patch.tubV = this.round2((row.tubularKwh * 1000) / ah);
    }
    this.updateSpecBattery(row.kw, patch);
  }

  getSpecBatteryType(row: StandardSpecRow): BatteryType {
    return this.specBatteryOverrides()[row.kw]?.type ?? 'lithium';
  }

  updateSpecBatteryType(row: StandardSpecRow, type: BatteryType): void {
    this.updateSpecBattery(row.kw, { type });
  }

  updateSpecBattery(kw: number, patch: { type?: BatteryType; liV?: number | null; liAh?: number | null; tubV?: number | null; tubAh?: number | null }): void {
    this.specBatteryOverrides.update(map => ({
      ...map,
      [kw]: { ...map[kw], ...patch }
    }));
  }

  // Daily Unit Calculation tab state
  dailyAppliances = signal<DailyApplianceItem[]>([
    {
      id: 'ac-1.5t',
      name: 'AC (1.5 Ton)',
      category: 'Cooling',
      selected: false,
      quantity: 1,
      watts: 1450,
      hoursPerDay: 8,
      dutyFactor: 0.65,
      selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1450W, 65% duty)', watts: 1450, dutyFactor: 0.65 },
        { label: '3-Star Inverter (1600W, 75% duty)', watts: 1600, dutyFactor: 0.75 },
        { label: 'Non-Inverter / Fixed (1800W, 85% duty)', watts: 1800, dutyFactor: 0.85 }
      ]
    },
    {
      id: 'ac-1t',
      name: 'AC (1.0 Ton)',
      category: 'Cooling',
      selected: false,
      quantity: 1,
      watts: 1000,
      hoursPerDay: 8,
      dutyFactor: 0.65,
      selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1000W, 65% duty)', watts: 1000, dutyFactor: 0.65 },
        { label: '3-Star Inverter (1150W, 75% duty)', watts: 1150, dutyFactor: 0.75 }
      ]
    },
    {
      id: 'ac-2t',
      name: 'AC (2.0 Ton)',
      category: 'Cooling',
      selected: false,
      quantity: 1,
      watts: 1950,
      hoursPerDay: 8,
      dutyFactor: 0.65,
      selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1950W, 65% duty)', watts: 1950, dutyFactor: 0.65 },
        { label: '3-Star Inverter (2200W, 75% duty)', watts: 2200, dutyFactor: 0.75 }
      ]
    },
    {
      id: 'fridge',
      name: 'Refrigerator',
      category: 'Kitchen',
      selected: false,
      quantity: 1,
      watts: 120,
      hoursPerDay: 24,
      dutyFactor: 0.4,
      selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter ~200L (120W, 40% duty)', watts: 120, dutyFactor: 0.4 },
        { label: '3-Star Double Door ~260L (180W, 50% duty)', watts: 180, dutyFactor: 0.5 },
        { label: 'Large / Side-by-Side 400L+ (280W, 55% duty)', watts: 280, dutyFactor: 0.55 }
      ]
    },
    {
      id: 'led-bulb',
      name: 'LED Bulb',
      category: 'Lighting',
      selected: false,
      quantity: 6,
      watts: 9,
      hoursPerDay: 6,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: '9W LED Bulb (100% eff)', watts: 9, dutyFactor: 1.0 },
        { label: '12W LED Bulb (100% eff)', watts: 12, dutyFactor: 1.0 },
        { label: '15W LED Bulb (100% eff)', watts: 15, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'tube-light',
      name: 'LED Tube Light',
      category: 'Lighting',
      selected: false,
      quantity: 4,
      watts: 20,
      hoursPerDay: 6,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: '20W LED Batten (100% eff)', watts: 20, dutyFactor: 1.0 },
        { label: '24W LED Batten (100% eff)', watts: 24, dutyFactor: 1.0 },
        { label: '40W Conventional Tube (100% eff)', watts: 40, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'ceiling-fan',
      name: 'Ceiling Fan',
      category: 'Cooling',
      selected: false,
      quantity: 4,
      watts: 28,
      hoursPerDay: 12,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: 'BLDC 5-Star Fan (28W)', watts: 28, dutyFactor: 1.0 },
        { label: 'Standard Induction Fan (75W)', watts: 75, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'cooler',
      name: 'Air Cooler',
      category: 'Cooling',
      selected: false,
      quantity: 1,
      watts: 200,
      hoursPerDay: 8,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: 'Desert Cooler (200W)', watts: 200, dutyFactor: 1.0 },
        { label: 'Room / Personal Cooler (140W)', watts: 140, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'tv',
      name: 'Television (LED TV)',
      category: 'Entertainment',
      selected: false,
      quantity: 1,
      watts: 95,
      hoursPerDay: 5,
      dutyFactor: 1.0,
      selectedSpecIndex: 1,
      specs: [
        { label: '32" LED TV (60W)', watts: 60, dutyFactor: 1.0 },
        { label: '43" Smart LED TV (95W)', watts: 95, dutyFactor: 1.0 },
        { label: '55" 4K LED TV (140W)', watts: 140, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'water-pump',
      name: 'Water Pump / Motor',
      category: 'Utility',
      selected: false,
      quantity: 1,
      watts: 750,
      hoursPerDay: 1,
      dutyFactor: 1.0,
      selectedSpecIndex: 1,
      specs: [
        { label: '0.5 HP Motor (375W)', watts: 375, dutyFactor: 1.0 },
        { label: '1.0 HP Submersible / Monoblock (750W)', watts: 750, dutyFactor: 1.0 },
        { label: '1.5 HP Borewell Pump (1120W)', watts: 1120, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'washing-machine',
      name: 'Washing Machine',
      category: 'Utility',
      selected: false,
      quantity: 1,
      watts: 550,
      hoursPerDay: 1,
      dutyFactor: 0.8,
      selectedSpecIndex: 1,
      specs: [
        { label: 'Semi-Automatic (400W, 80% duty)', watts: 400, dutyFactor: 0.8 },
        { label: 'Automatic Top/Front Load (550W, 80% duty)', watts: 550, dutyFactor: 0.8 },
        { label: 'With In-built Heater (1800W, 60% duty)', watts: 1800, dutyFactor: 0.6 }
      ]
    },
    {
      id: 'mixer-grinder',
      name: 'Mixer / Grinder',
      category: 'Kitchen',
      selected: false,
      quantity: 1,
      watts: 500,
      hoursPerDay: 0.5,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: '500W Mixer Grinder', watts: 500, dutyFactor: 1.0 },
        { label: '750W Heavy Duty Mixer', watts: 750, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'induction-microwave',
      name: 'Induction / Microwave',
      category: 'Kitchen',
      selected: false,
      quantity: 1,
      watts: 1600,
      hoursPerDay: 1,
      dutyFactor: 0.75,
      selectedSpecIndex: 0,
      specs: [
        { label: 'Induction Cooktop (1600W, 75% duty)', watts: 1600, dutyFactor: 0.75 },
        { label: 'Microwave Oven (1200W, 80% duty)', watts: 1200, dutyFactor: 0.8 }
      ]
    },
    {
      id: 'iron',
      name: 'Electric Iron',
      category: 'Utility',
      selected: false,
      quantity: 1,
      watts: 1000,
      hoursPerDay: 0.5,
      dutyFactor: 0.7,
      selectedSpecIndex: 0,
      specs: [
        { label: '1000W Dry Iron (70% thermostat)', watts: 1000, dutyFactor: 0.7 },
        { label: '1200W Steam Iron (70% thermostat)', watts: 1200, dutyFactor: 0.7 }
      ]
    },
    {
      id: 'geyser',
      name: 'Water Geyser',
      category: 'Utility',
      selected: false,
      quantity: 1,
      watts: 2000,
      hoursPerDay: 1,
      dutyFactor: 0.8,
      selectedSpecIndex: 0,
      specs: [
        { label: '15L Storage Geyser (2000W, 80% thermostat)', watts: 2000, dutyFactor: 0.8 },
        { label: '3L Instant Geyser (3000W)', watts: 3000, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'pc-wifi',
      name: 'Wi-Fi / Laptop / PC',
      category: 'Electronics',
      selected: false,
      quantity: 1,
      watts: 65,
      hoursPerDay: 8,
      dutyFactor: 1.0,
      selectedSpecIndex: 1,
      specs: [
        { label: 'Wi-Fi Router (12W)', watts: 12, dutyFactor: 1.0 },
        { label: 'Laptop Charger (65W)', watts: 65, dutyFactor: 1.0 },
        { label: 'Desktop PC + Monitor (250W)', watts: 250, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'ro-purifier',
      name: 'RO Water Purifier',
      category: 'Kitchen',
      selected: false,
      quantity: 1,
      watts: 50,
      hoursPerDay: 2,
      dutyFactor: 1.0,
      selectedSpecIndex: 0,
      specs: [
        { label: 'RO + UV Purifier (50W)', watts: 50, dutyFactor: 1.0 }
      ]
    }
  ]);

  dailyCalcSelectedCount = computed(() =>
    this.dailyAppliances().filter(a => a.selected).length
  );

  isDailyTableScrolled = signal<boolean>(false);

  onDailyTableScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el) return;
    const scrolled = el.scrollLeft > 4;
    if (this.isDailyTableScrolled() !== scrolled) {
      this.isDailyTableScrolled.set(scrolled);
    }
  }

  dailyCalcTotalConnectedW = computed(() =>
    this.dailyAppliances().reduce((sum, a) => {
      if (!a.selected) return sum;
      return sum + Math.max(0, a.watts) * Math.max(0, a.quantity);
    }, 0)
  );

  dailyCalcTotalUnits = computed(() =>
    this.dailyAppliances().reduce((sum, a) => sum + this.getApplianceDailyKwh(a), 0)
  );

  dailyCalcMonthlyUnits = computed(() => this.dailyCalcTotalUnits() * 30);

  getApplianceDailyKwh(item: DailyApplianceItem): number {
    if (!item.selected) return 0;
    const w = Math.max(0, Number(item.watts) || 0);
    const qty = Math.max(0, Number(item.quantity) || 0);
    const hrs = Math.max(0, Number(item.hoursPerDay) || 0);
    const duty = Math.min(1, Math.max(0.1, Number(item.dutyFactor) || 1));
    return (w * qty * hrs * duty) / 1000;
  }

  toggleDailyAppliance(id: string): void {
    this.dailyAppliances.update(items =>
      items.map(item => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  }

  updateDailyApplianceSpec(id: string, specIndex: number): void {
    const idx = Math.max(0, Number(specIndex) || 0);
    this.dailyAppliances.update(items =>
      items.map(item => {
        if (item.id !== id) return item;
        const spec = item.specs[idx] ?? item.specs[0];
        return {
          ...item,
          selectedSpecIndex: idx,
          watts: spec.watts,
          dutyFactor: spec.dutyFactor
        };
      })
    );
  }

  updateDailyApplianceField(
    id: string,
    field: 'quantity' | 'watts' | 'hoursPerDay' | 'dutyFactor',
    value: number
  ): void {
    let num = Math.max(0, Number(value) || 0);
    if (field === 'dutyFactor') {
      num = Math.min(1, Math.max(0.1, num));
    }
    this.dailyAppliances.update(items =>
      items.map(item => (item.id === id ? { ...item, [field]: num } : item))
    );
  }

  clearDailyAppliances(): void {
    this.dailyAppliances.update(items => items.map(item => ({ ...item, selected: false })));
  }

  applyDailyUnitsToNote(): void {
    const units = Math.round(this.dailyCalcTotalUnits() * 10) / 10;
    if (units > 0) {
      this.dailyUnits.set(units);
    }
    this.activeTab.set('note');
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
      const liV = Number(this.lithiumVoltage()) || 0;
      const liAh = Number(this.lithiumAh()) || 0;
      const tubV = Number(this.tubularVoltage()) || 0;
      const tubAh = Number(this.tubularAh()) || 0;
      const days = Math.max(1, Number(this.backupDays()) || 1);
      lines.push(`3. Battery (${days} Day):`);
      lines.push(`   - Lithium (${liV}V, ${liAh}Ah): ${this.lithiumKwh().toFixed(2)} kWh`);
      lines.push(`   - Tubular (${tubV}V, ${tubAh}Ah): ${this.tubularKwh().toFixed(2)} kWh (${this.tubularBatteryCount12V()} Nos. 12V ${tubAh}Ah)`);
    }

    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    });
  }
}
