import { Injectable, computed, signal, inject } from '@angular/core';
import { CalculatorDbService } from './calculator-db.service';
import {
  SystemType,
  SupplyPhase,
  BatteryChemistry,
  SizingBasis,
  ApplianceItem,
  FullSizingResult,
  InverterSelectionResult,
  BatterySelectionResult,
  SolarCalculationResult,
  TariffAndPaybackResult,
  SystemValidation,
  BosChecklistResult,
  BldcOptimizationTip,
  OperatingAdvisory,
  BatteryReserveAdvisory,
  SystemCostEstimation,
  SizingCalculationDetail
} from '../models/calculator.model';

@Injectable({
  providedIn: 'root'
})
export class CalculatorService {
  private db = inject(CalculatorDbService);

  // User input signals
  readonly systemType = signal<SystemType>('on-grid');
  readonly connectionPhase = signal<SupplyPhase>('1-Phase');
  readonly sanctionedLoadKw = signal<number>(3);
  readonly selectedBatteryType = signal<BatteryChemistry>('lithium');
  readonly backupHours = signal<number>(4);
  readonly dayBackupHours = signal<number>(3); // Daytime (9 AM to 4 PM, max 7 hrs)
  readonly nightBackupHours = signal<number>(8); // Nighttime (5 PM to 8 AM, max 15 hrs)

  toOdiaNum(val: number | string | undefined | null): string {
    if (val === undefined || val === null) return '';
    const odiaDigits = ['୦', '୧', '୨', '୩', '୪', '୫', '୬', '୭', '୮', '୯'];
    return val.toString().replace(/\d/g, d => odiaDigits[parseInt(d, 10)]);
  }

  getAppDefaultDayHours(app: ApplianceItem): number {
    if (app.dayBackupHours !== undefined) return Number(app.dayBackupHours);
    const id = (app.id || '').toLowerCase();
    const name = (app.name || '').toLowerCase();
    if (id.includes('pump') || name.includes('pump')) return 1;
    if (id.includes('geyser') || name.includes('geyser')) return 1;
    if (id.includes('wm') || name.includes('washing')) return 1;
    if (id.includes('iron') || name.includes('iron')) return 0.5;
    if (id.includes('laptop') || id.includes('comp') || name.includes('laptop') || name.includes('computer')) return 6;
    if (id.includes('bulb') || id.includes('led') || name.includes('bulb') || name.includes('light')) return 3;
    if (id.includes('fan') || name.includes('fan')) return 5;
    if (id.includes('tv') || name.includes('tv')) return 4;
    if (id.includes('fridge') || name.includes('refrigerator')) return 7;
    return Math.min(7, Math.max(0, Number(app.defaultHours) || this.dayBackupHours()));
  }

  getAppDefaultNightHours(app: ApplianceItem): number {
    if (app.nightBackupHours !== undefined) return Number(app.nightBackupHours);
    const id = (app.id || '').toLowerCase();
    const name = (app.name || '').toLowerCase();
    if (id.includes('pump') || name.includes('pump')) return 0;
    if (id.includes('geyser') || name.includes('geyser')) return 0;
    if (id.includes('wm') || name.includes('washing')) return 0;
    if (id.includes('iron') || name.includes('iron')) return 0;
    if (id.includes('laptop') || id.includes('comp') || name.includes('laptop') || name.includes('computer')) return 2;
    if (id.includes('bulb') || id.includes('led') || name.includes('bulb') || name.includes('light')) return 6;
    if (id.includes('fan') || name.includes('fan')) return 8;
    if (id.includes('tv') || name.includes('tv')) return 5;
    if (id.includes('fridge') || name.includes('refrigerator')) return 17;
    return Math.min(17, Math.max(0, Number(app.backupHours) || this.nightBackupHours()));
  }

  setDayBackupHours(hrs: number) {
    const val = Math.max(0, Math.min(7, Number(hrs) || 0));
    this.dayBackupHours.set(val);
  }

  setNightBackupHours(hrs: number) {
    const val = Math.max(0, Math.min(15, Number(hrs) || 0));
    this.nightBackupHours.set(val);
  }

  readonly energyCalculationBasis = signal<SizingBasis>('monthly_units');
  readonly monthlyUnits = signal<number>(300);
  readonly appliances = signal<ApplianceItem[]>(JSON.parse(JSON.stringify(this.db.COMMON_APPLIANCES)));

  // Custom user-edited energy overrides (kWh/day)
  readonly customBackupEnergyKwh = signal<number | null>(null);
  readonly customDailyDemandKwh = signal<number | null>(null);

  // Custom user-edited Normal Watts & Motor Watts overrides
  readonly customNormalWatts = signal<number | null>(null);
  readonly customMotorWatts = signal<number | null>(null);

  setCustomNormalWatts(val: number | null) {
    const num = val !== null && !isNaN(Number(val)) && Number(val) >= 0 ? Number(val) : null;
    this.customNormalWatts.set(num);
  }

  setCustomMotorWatts(val: number | null) {
    const num = val !== null && !isNaN(Number(val)) && Number(val) >= 0 ? Number(val) : null;
    this.customMotorWatts.set(num);
  }

  toggleApplianceLoadType(appId: string) {
    this.appliances.update(arr => arr.map(a => {
      if (a.id === appId) {
        const current = a.loadType || 'normal';
        return { ...a, loadType: current === 'normal' ? 'motor' : 'normal' };
      }
      return a;
    }));
  }

  setApplianceLoadType(appId: string, type: 'normal' | 'motor') {
    this.appliances.update(arr => arr.map(a => {
      if (a.id === appId) {
        return { ...a, loadType: type };
      }
      return a;
    }));
  }

  setCustomBackupEnergy(val: number | null) {
    const num = val !== null && !isNaN(Number(val)) && Number(val) > 0 ? Number(val) : null;
    this.customBackupEnergyKwh.set(num);
  }

  setCustomDailyDemand(val: number | null) {
    const num = val !== null && !isNaN(Number(val)) && Number(val) > 0 ? Number(val) : null;
    this.customDailyDemandKwh.set(num);
  }

  resetCustomEnergy() {
    this.customBackupEnergyKwh.set(null);
    this.customDailyDemandKwh.set(null);
  }

  // Heavy load configs
  readonly acConfig = signal({
    ton: '1.5',
    acType: 'inverter' as 'inverter' | 'non-inverter',
    actualWatts: 0
  });
  readonly pumpConfig = signal({
    pumpHp: '1'
  });

  // Cost recovery inputs
  readonly enableCostRecovery = signal<boolean>(false);
  readonly discomId = signal<string>('odisha_oerc');
  readonly recoverySpend = signal<number>(150000);
  readonly financingType = signal<string>('0');
  readonly customInterest = signal<number>(0);

  // Main computed sizing result
  readonly result = computed<FullSizingResult>(() => {
    return this.calculateSystem({
      systemType: this.systemType(),
      connectionPhase: this.connectionPhase(),
      sanctionedLoadKw: this.sanctionedLoadKw(),
      selectedBatteryType: this.selectedBatteryType(),
      backupHours: this.backupHours(),
      dayBackupHours: this.dayBackupHours(),
      nightBackupHours: this.nightBackupHours(),
      energyCalculationBasis: this.energyCalculationBasis(),
      monthlyUnits: this.monthlyUnits(),
      appliances: this.appliances()
    });
  });

  // Dynamic system capital cost estimation following sizing-calculation benchmark
  readonly estimatedSystemCost = computed<number>(() => {
    return this.result().costEstimation?.totalCost || 150000;
  });

  // Computed tariff & payback result
  readonly costRecoveryResult = computed<TariffAndPaybackResult>(() => {
    const units = this.monthlyUnits() || 300;
    const spend = this.recoverySpend() || 150000;
    const loadKw = this.sanctionedLoadKw() || 3;
    const fin = this.financingType();
    const rate = fin === 'custom' ? (this.customInterest() || 0) : Number(fin) || 0;

    return this.calculateTariffAndPayback({
      monthlyUnits: units,
      capitalSpend: spend,
      sanctionedLoadKw: loadKw,
      annualInterestRate: rate,
      discomId: this.discomId()
    });
  });

  // System type metadata
  readonly SYSTEM_TYPE_MAP: Record<SystemType, { label: string; inverterType: string; dbType: string; requiresBattery: boolean; requiresSolar: boolean }> = {
    'on-grid': {
      label: 'On-Grid Solar',
      inverterType: 'GTI / Grid-Tied Inverter',
      dbType: 'GTI',
      requiresBattery: false,
      requiresSolar: true
    },
    'off-grid': {
      label: 'Off-Grid Solar',
      inverterType: 'PCU / Solar PCU',
      dbType: 'PCU',
      requiresBattery: true,
      requiresSolar: true
    },
    'hybrid': {
      label: 'Hybrid Solar',
      inverterType: 'Bi-Directional / Hybrid Inverter',
      dbType: 'Hybrid',
      requiresBattery: true,
      requiresSolar: true
    },
    'without-solar': {
      label: 'Without Solar / Battery Backup',
      inverterType: 'Home UPS / Digital UPS / Pure Sine Wave UPS',
      dbType: 'UPS',
      requiresBattery: true,
      requiresSolar: false
    }
  };

  /**
   * Main calculation engine matching sizing-calc.js
   */
  calculateSystem(input: {
    systemType: SystemType;
    connectionPhase: SupplyPhase;
    sanctionedLoadKw: number;
    selectedBatteryType: BatteryChemistry;
    backupHours: number;
    dayBackupHours?: number;
    nightBackupHours?: number;
    energyCalculationBasis: SizingBasis;
    monthlyUnits: number;
    appliances: ApplianceItem[];
  }): FullSizingResult {
    const params = this.db.getParams();
    const sysTypeKey = input.systemType || 'on-grid';
    const sysMeta = this.SYSTEM_TYPE_MAP[sysTypeKey] || this.SYSTEM_TYPE_MAP['on-grid'];

    const rawAppliances = input.appliances || [];
    const backupHours = Math.max(0.5, Number(input.backupHours) || 4);
    const defaultBasis = sysTypeKey === 'on-grid' ? 'monthly_units' : 'backup_duration';
    const energyCalculationBasis = input.energyCalculationBasis || defaultBasis;
    const isMonthlyUnitsBasis = energyCalculationBasis === 'monthly_units';

    // 1. Audit & Sanitize Appliance Inputs
    let connectedLoadW = 0;
    let backupLoadW = 0;
    let dayBackupLoadW = 0;
    let nightBackupLoadW = 0;
    let estimatedDailyKwh = 0;
    let totalApplianceDailyWh = 0;
    let backupApplianceDailyWh = 0;
    const motorSurgeDeltas: number[] = [];

    const acWarnings: string[] = [];
    const pumpWarnings: string[] = [];

    rawAppliances.forEach(app => {
      if (app.checked === false) return;
      const qty = Math.max(0, Math.floor(Number(app.qty !== undefined ? app.qty : app.defaultQty) || 0));
      if (qty <= 0) return;

      let watts = Math.max(0, Number(app.watts) || 0);

      // Handle Heavy Load Overrides & Surge (AC)
      if (app.id === 'ac' || (app.isHeavy && app.name && app.name.toLowerCase().includes('ac'))) {
        const acTon = app.acTon || this.acConfig().ton || '1.5';
        if (app.acActualWatts && Number(app.acActualWatts) > 0) {
          watts = Math.max(1, Number(app.acActualWatts));
        } else if (!watts || watts === 0) {
          const tonWattsMap: Record<string, number> = { '0.5': 600, '1': 1200, '1.5': 1800, '2': 2400 };
          watts = tonWattsMap[acTon] || 1800;
        }
        const acType = app.acType || this.acConfig().acType || 'inverter';
        const surgeMultiplier = acType === 'inverter'
          ? (Number(params.acInverterSurgeFactor) || 1.5)
          : (Number(params.acNonInverterSurgeFactor) || 3.0);

        const isBackupApp = app.isBackup !== undefined ? !!app.isBackup : true;
        const surgeQty = app.backupQty !== undefined ? Math.max(0, Math.min(qty, Number(app.backupQty) || 0)) : (isBackupApp ? qty : 0);
        const affectsInverterSurge = (sysTypeKey === 'off-grid' ? qty > 0 : sysTypeKey !== 'on-grid' && surgeQty > 0);
        if (affectsInverterSurge) {
          const surgeCount = sysTypeKey === 'off-grid' ? qty : surgeQty;
          motorSurgeDeltas.push(Math.round(watts * (surgeMultiplier - 1) * surgeCount));
          acWarnings.push(`AC motor inrush surge (${acType === 'inverter' ? 'Inverter AC' : 'Non-Inverter AC'}, ${surgeMultiplier}x) factored into inverter peak rating.`);
        }
      }

      // Handle Heavy Load Overrides & Surge (Water Pump)
      if (app.id === 'pump' || (app.isHeavy && app.name && app.name.toLowerCase().includes('pump'))) {
        const pumpHp = app.pumpHp || this.pumpConfig().pumpHp || '1';
        if (!watts || watts === 0) {
          const hpWattsMap: Record<string, number> = { '0.5': 373, '1': 746, '1.5': 1119, '2': 1492 };
          watts = hpWattsMap[pumpHp] || 746;
        }
        const surgeMultiplier = Number(params.pumpSurgeFactor) || 3.5;
        const isBackupApp = app.isBackup !== undefined ? !!app.isBackup : true;
        const surgeQty = app.backupQty !== undefined ? Math.max(0, Math.min(qty, Number(app.backupQty) || 0)) : (isBackupApp ? qty : 0);
        const affectsInverterSurge = (sysTypeKey === 'off-grid' ? qty > 0 : sysTypeKey !== 'on-grid' && surgeQty > 0);
        if (affectsInverterSurge) {
          const surgeCount = sysTypeKey === 'off-grid' ? qty : surgeQty;
          motorSurgeDeltas.push(Math.round(watts * (surgeMultiplier - 1) * surgeCount));
          pumpWarnings.push(`Pump motor starting surge (${surgeMultiplier}x) factored into inverter peak rating.`);
        }
      }

      const runningWatts = watts;
      const ratedWatts = (app.ratedWatts !== undefined && Number(app.ratedWatts) > 0)
        ? Number(app.ratedWatts)
        : runningWatts;

      const totalConnectedAppWatts = ratedWatts * qty;
      connectedLoadW += totalConnectedAppWatts;

      const isOffGrid = sysTypeKey === 'off-grid';
      const isBackup = isOffGrid ? true : (app.isBackup !== undefined ? !!app.isBackup : true);
      const backupQty = isOffGrid
        ? qty
        : (app.backupQty !== undefined ? Math.max(0, Math.min(qty, Number(app.backupQty) || 0)) : (isBackup ? qty : 0));
      const totalBackupAppWatts = runningWatts * backupQty;

      if (isBackup && backupQty > 0) {
        backupLoadW += totalBackupAppWatts;

        const appId = (app.id || '').toLowerCase();
        const appName = (app.name || '').toLowerCase();
        const isDayOnly = appId.includes('pump') || appId.includes('motor') || appName.includes('pump') || 
                          appId.includes('wm') || appName.includes('washing') || 
                          appId.includes('geyser') || appName.includes('geyser');

        dayBackupLoadW += totalBackupAppWatts;
        if (!isDayOnly) {
          nightBackupLoadW += totalBackupAppWatts;
        }
      }

      const hours = Math.max(0.1, Number(app.hours !== undefined ? app.hours : app.defaultHours) || 4);
      const appDailyWh = (runningWatts * qty) * hours;
      totalApplianceDailyWh += appDailyWh;

      let appDayHours = app.dayBackupHours !== undefined ? Number(app.dayBackupHours) : 0;
      let appNightHours = app.nightBackupHours !== undefined ? Number(app.nightBackupHours) : 0;
      const hasSpecificDayNight = app.dayBackupHours !== undefined || app.nightBackupHours !== undefined;

      const appBackupHours = hasSpecificDayNight
        ? (appDayHours + appNightHours)
        : Math.max(0.1, Number(app.backupHours !== undefined ? app.backupHours : backupHours) || 4);

      const appBackupWh = totalBackupAppWatts * appBackupHours;
      if (isBackup && backupQty > 0) {
        backupApplianceDailyWh += appBackupWh;
      }
      estimatedDailyKwh += appDailyWh / 1000;
    });

    if (dayBackupLoadW === 0 && backupLoadW > 0) dayBackupLoadW = backupLoadW;
    if (nightBackupLoadW === 0 && backupLoadW > 0) nightBackupLoadW = backupLoadW;

    const isSolarWithBattery = sysTypeKey === 'off-grid' || sysTypeKey === 'hybrid';
    const dayBackupHours = Math.max(0, Math.min(7, Number(input.dayBackupHours !== undefined ? input.dayBackupHours : this.dayBackupHours()) || 3));
    const nightBackupHours = Math.max(0, Math.min(17, Number(input.nightBackupHours !== undefined ? input.nightBackupHours : this.nightBackupHours()) || 8));

    // Calculate Day (9 AM–4 PM) and Night (4 PM–9 AM) energy:
    let dayBackupEnergyWh = 0;
    let nightBackupEnergyWh = 0;

    rawAppliances.forEach(app => {
      const isOffGrid = sysTypeKey === 'off-grid';
      const isBackupApplicable = isOffGrid || app.isBackup !== false;
      if (app.checked && isBackupApplicable) {
        const qty = Math.max(0, Math.floor(Number(app.qty !== undefined ? app.qty : app.defaultQty) || 0));
        const bQty = isOffGrid
          ? qty
          : (app.backupQty !== undefined ? Math.max(0, Math.min(qty, Number(app.backupQty) || 0)) : (app.isBackup !== false ? qty : 0));
        if (bQty > 0) {
          const w = Math.max(0, Number(app.watts) || 0);
          const dHrs = app.dayBackupHours !== undefined ? Number(app.dayBackupHours) : this.getAppDefaultDayHours(app);
          const nHrs = app.nightBackupHours !== undefined ? Number(app.nightBackupHours) : this.getAppDefaultNightHours(app);
          dayBackupEnergyWh += w * bQty * dHrs;
          nightBackupEnergyWh += w * bQty * nHrs;
        }
      }
    });

    dayBackupEnergyWh = Math.round(dayBackupEnergyWh);
    nightBackupEnergyWh = Math.round(nightBackupEnergyWh);
    const dayNightSumWh = dayBackupEnergyWh + nightBackupEnergyWh;

    const maxMotorSurgeDeltaW = motorSurgeDeltas.length > 0 ? Math.max(...motorSurgeDeltas) : 0;

    // 2. Solar PV Sizing
    const sanctionedLoadKw = Math.max(0.5, Number(input.sanctionedLoadKw) || 3);
    const connectionPhase = input.connectionPhase || '1-Phase';
    const isSinglePhase = connectionPhase === '1-Phase';
    const SINGLE_PHASE_MAX_LIMIT_KW = 5.0;

    const activeBackupW = backupLoadW;
    let targetBackupEnergyWh = 0;
    let effectiveBackupHours = backupHours;

    const monthlyUnitsVal = Number(input.monthlyUnits) || 0;
    const dailyDemandFromMonthlyUnits = monthlyUnitsVal > 0 ? (monthlyUnitsVal / 30) : 0;

    let dailyDemandKwh = 0;
    if (isMonthlyUnitsBasis) {
      dailyDemandKwh = dailyDemandFromMonthlyUnits > 0 ? dailyDemandFromMonthlyUnits : (estimatedDailyKwh || 0);
    } else {
      dailyDemandKwh = estimatedDailyKwh > 0 ? estimatedDailyKwh : (dailyDemandFromMonthlyUnits || 0);
    }

    const userCustomDaily = this.customDailyDemandKwh();
    const userCustomBackup = this.customBackupEnergyKwh();

    if (userCustomBackup !== null && userCustomBackup > 0) {
      targetBackupEnergyWh = Math.round(userCustomBackup * 1000);
      effectiveBackupHours = backupLoadW > 0 ? Math.round((targetBackupEnergyWh / backupLoadW) * 10) / 10 : backupHours;
    } else if (sysTypeKey === 'off-grid') {
      // In Off-Grid:
      // Daytime load (dayBackupEnergyWh) is powered directly by solar PV during 9am–4pm (0 battery drain).
      // Battery bank is sized to supply Nighttime load (nightBackupEnergyWh, 4pm–9am)
      // plus ~45% Morning Reserve buffer so 35%–40% charge remains at sunrise for cloudy days & 10+ yr life!
      const baseNightWh = nightBackupEnergyWh > 0 ? nightBackupEnergyWh : (dayNightSumWh > 0 ? Math.round(dayNightSumWh * 0.65) : backupApplianceDailyWh);
      targetBackupEnergyWh = Math.round(baseNightWh * 1.45);
      effectiveBackupHours = nightBackupLoadW > 0 ? Math.round((baseNightWh / nightBackupLoadW) * 10) / 10 : 17;
    } else if (sysTypeKey === 'hybrid') {
      // In Hybrid:
      // Daytime load runs on PV/grid. Battery supplies night load or outage backup with 25% safety buffer.
      const baseNightWh = nightBackupEnergyWh > 0 ? nightBackupEnergyWh : (backupLoadW * backupHours);
      targetBackupEnergyWh = Math.round(baseNightWh * 1.25);
      effectiveBackupHours = backupLoadW > 0 ? Math.round((baseNightWh / backupLoadW) * 10) / 10 : backupHours;
    } else if (backupApplianceDailyWh > 0) {
      targetBackupEnergyWh = backupApplianceDailyWh;
      effectiveBackupHours = backupLoadW > 0 ? Math.round((targetBackupEnergyWh / backupLoadW) * 10) / 10 : backupHours;
    } else if (activeBackupW > 0) {
      targetBackupEnergyWh = Math.round(activeBackupW * backupHours);
      effectiveBackupHours = backupHours;
    } else {
      targetBackupEnergyWh = 0;
      effectiveBackupHours = backupHours;
    }

    if (isMonthlyUnitsBasis && sysTypeKey === 'off-grid' && backupApplianceDailyWh <= 0 && userCustomBackup === null) {
      const baseNightWh = Math.round(dailyDemandKwh * 1000 * (17 / 24));
      targetBackupEnergyWh = Math.round(baseNightWh * 1.45);
      effectiveBackupHours = 17;
    }

    const backupEnergyKwh = targetBackupEnergyWh / 1000;

    if (userCustomDaily !== null && userCustomDaily > 0) {
      dailyDemandKwh = userCustomDaily;
    } else if (sysTypeKey === 'off-grid' && userCustomBackup !== null) {
      dailyDemandKwh = Math.max(dailyDemandKwh, userCustomBackup);
    }

    // Solar PV Sizing (Daytime Direct Load + Battery Night Recharge):
    const chargeEff = ((Number(params.batteryChargingEffPct) || 88) / 100);
    // In Off-Grid & Hybrid, battery is only drained by Night consumption (nightBackupEnergyWh) each day:
    const dailyBatteryDischargeKwh = (sysTypeKey === 'off-grid' || sysTypeKey === 'hybrid')
      ? (nightBackupEnergyWh / 1000)
      : (targetBackupEnergyWh / 1000);
    const estBatteryRechargeKwh = dailyBatteryDischargeKwh / chargeEff;
    const daytimeDirectKwh = (sysTypeKey === 'off-grid' || sysTypeKey === 'hybrid')
      ? (dayBackupEnergyWh / 1000)
      : Math.max(0, dailyDemandKwh - (targetBackupEnergyWh / 1000));

    let solarResult: SolarCalculationResult | null = null;
    if (sysMeta.requiresSolar && sysTypeKey !== 'without-solar') {
      solarResult = this.calculateSolar({
        systemType: sysTypeKey,
        energyCalculationBasis,
        dailyDemandKwh,
        monthlyUnits: monthlyUnitsVal,
        dailyUsageKwh: dailyDemandKwh,
        batteryBackupKwh: backupEnergyKwh,
        batteryRechargeKwh: estBatteryRechargeKwh,
        daytimeDirectKwh,
        nightBackupKwh: dailyBatteryDischargeKwh,
        peakSunHours: Number(params.peakSunHours) || 5.0,
        pvSystemEfficiencyPct: Number(params.pvSystemEfficiencyPct) || 78,
        inverterLossPct: Number(params.inverterLossPct) || 4,
        dcAcCableLossPct: Number(params.dcAcCableLossPct) || 2,
        tempLossPct: Number(params.tempLossPct) || 7,
        soilingLossPct: Number(params.soilingLossPct) || 4,
        shadingOrientationLossPct: Number(params.shadingOrientationLossPct) || 3,
        sanctionedLoadKw
      });
    }

    // 3. Base Load & Continuous/Peak Requirements (System Specific Engineering Rules)
    const safetyMarginPct = Math.max(0, Number(params.safetyMarginPct) || 25);
    let requiredContinuousW = 0;

    // Normal & Motor Load Separation (for Load_Watt = Normal_Watt * 1.25 + Motor_Watt * 2.5)
    let autoNormalWatts = 0;
    let autoMotorWatts = 0;

    rawAppliances.forEach(app => {
      if (app.checked === false) return;
      const qty = Math.max(0, Math.floor(Number(app.qty !== undefined ? app.qty : app.defaultQty) || 0));
      if (qty <= 0) return;
      let watts = Math.max(0, Number(app.watts) || 0);
      if (app.id === 'ac' || (app.isHeavy && app.name && app.name.toLowerCase().includes('ac'))) {
        const acTon = app.acTon || this.acConfig().ton || '1.5';
        if (app.acActualWatts && Number(app.acActualWatts) > 0) {
          watts = Math.max(1, Number(app.acActualWatts));
        } else if (!watts || watts === 0) {
          const tonWattsMap: Record<string, number> = { '0.5': 600, '1': 1200, '1.5': 1800, '2': 2400 };
          watts = tonWattsMap[acTon] || 1800;
        }
      } else if (app.id === 'pump' || (app.isHeavy && app.name && app.name.toLowerCase().includes('pump'))) {
        const pumpHp = app.pumpHp || this.pumpConfig().pumpHp || '1';
        if (!watts || watts === 0) {
          const hpWattsMap: Record<string, number> = { '0.5': 373, '1': 746, '1.5': 1119, '2': 1492 };
          watts = hpWattsMap[pumpHp] || 746;
        }
      }
      const isMotor = app.loadType === 'motor' || (app.loadType === undefined && (app.isHeavy || app.id === 'pump' || app.id === 'ac' || app.id === 'fridge' || app.id === 'wm'));
      if (isMotor) {
        autoMotorWatts += watts * qty;
      } else {
        autoNormalWatts += watts * qty;
      }
    });

    const normalWatts = this.customNormalWatts() !== null ? this.customNormalWatts()! : autoNormalWatts;
    const motorWatts = this.customMotorWatts() !== null ? this.customMotorWatts()! : autoMotorWatts;
    const loadWatts = Math.round((normalWatts * 1.25) + (motorWatts * 2.5));
    const loadKw = Math.round((loadWatts / 1000) * 100) / 100;

    // Solar_kW = Monthly_Units / 120
    const solarKw = Math.round((monthlyUnitsVal / 120) * 100) / 100;

    let invKw = 0;
    let invKva = 0;
    let inverterFormulaTitle = '';
    let inverterFormulaDesc = '';
    let inverterCalculationStep = '';

    if (sysTypeKey === 'on-grid') {
      // Ongrid: Solar_kW = Monthly_Units / 120, Inv_kW = Solar_kW, Inv_kVA = Inv_kW / 0.8
      inverterFormulaTitle = 'Ongrid Inverter Sizing';
      inverterFormulaDesc = 'Solar_kW = Monthly_Units / 120, Inv_kW = Solar_kW, Inv_kVA = Inv_kW / 0.8';
      invKw = solarKw > 0 ? solarKw : Math.max(1.0, loadKw);
      invKva = Math.round((invKw / 0.8) * 100) / 100;
      inverterCalculationStep = `Solar_kW = ${monthlyUnitsVal} / 120 = ${solarKw} kW ➔ Inv_kW = ${invKw} kW ➔ Inv_kVA = ${invKw} / 0.8 = ${invKva} kVA`;
      requiredContinuousW = Math.round(invKw * 1000);
    } else if (sysTypeKey === 'without-solar') {
      // Without Solar: Load_Watt = (Normal_Watt * 1.25) + (Motor_Watt * 2.5), Load_kW = Load_Watt / 1000, Inv_kVA = Load_kW / 0.8
      inverterFormulaTitle = 'Without Solar (Home UPS) Inverter Sizing';
      inverterFormulaDesc = 'Load_Watt = (Normal_Watt * 1.25) + (Motor_Watt * 2.5), Load_kW = Load_Watt / 1000, Inv_kVA = Load_kW / 0.8';
      invKw = loadKw > 0 ? loadKw : 0.8;
      invKva = Math.round((invKw / 0.8) * 100) / 100;
      inverterCalculationStep = `Load_Watt = (${normalWatts}W × 1.25) + (${motorWatts}W × 2.5) = ${loadWatts}W (${loadKw} kW) ➔ Inv_kVA = ${invKw} / 0.8 = ${invKva} kVA (Inv_kW = ${invKw} kW)`;
      requiredContinuousW = loadWatts;
    } else {
      // Offgrid & Hybrid: Inv_kW = Higher of (Load_kW or Solar_kW), Inv_kVA = Inv_kW / 0.8
      inverterFormulaTitle = sysTypeKey === 'hybrid' ? 'Hybrid Inverter Sizing' : 'Offgrid Inverter Sizing';
      inverterFormulaDesc = 'Inv_kW = Higher of (Load_kW or Solar_kW), Inv_kVA = Inv_kW / 0.8';
      const effectiveSolarKw = solarKw > 0 ? solarKw : (solarResult ? solarResult.actualArrayKwp : 0);
      invKw = Math.round(Math.max(loadKw, effectiveSolarKw, 1.0) * 100) / 100;
      invKva = Math.round((invKw / 0.8) * 100) / 100;
      inverterCalculationStep = `Load_kW = ${loadKw} kW, Solar_kW = ${effectiveSolarKw} kW ➔ Inv_kW = Higher(${loadKw}, ${effectiveSolarKw}) = ${invKw} kW ➔ Inv_kVA = ${invKw} / 0.8 = ${invKva} kVA`;
      requiredContinuousW = Math.round(invKw * 1000);
    }

    // Inverter DC Voltage rule:
    // For Inv <= 1.5 kVA : Volt = 12V
    // For Inv 2 - 3 kVA  : Volt = 24V
    // For Inv 3 - 6 kVA  : Volt = 48V
    let systemDcVoltage = 48;
    let voltageRuleDesc = '';

    if (invKva <= 1.5) {
      systemDcVoltage = 12;
      voltageRuleDesc = 'For Inv <= 1.5 kVA : Volt = 12V';
    } else if (invKva <= 3.0) {
      systemDcVoltage = 24;
      voltageRuleDesc = 'For Inv 2 – 3 kVA : Volt = 24V';
    } else if (invKva <= 6.0) {
      systemDcVoltage = 48;
      voltageRuleDesc = 'For Inv 3 – 6 kVA : Volt = 48V';
    } else {
      systemDcVoltage = 48;
      voltageRuleDesc = 'For Inv > 6 kVA : Volt = 48V (Commercial High DC Bus)';
    }

    const standardKvaList = [0.9, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 5.0, 6.0, 7.5, 10.0, 12.0, 15.0, 20.0, 25.0];
    const recommendedInverterKva = standardKvaList.find(k => k >= invKva) || Math.ceil(invKva);
    const recommendedInverterKw = Math.round(recommendedInverterKva * 0.8 * 100) / 100;
    const recommendedInverterDesc = `${recommendedInverterKva} kVA / ${recommendedInverterKw} kW @ ${systemDcVoltage}V DC Pure Sine Wave Inverter`;

    // 1. Battery Specification Calculations:
    const eDayKwh = Math.round((dayBackupEnergyWh / 1000) * 100) / 100;
    const eNightKwh = Math.round((nightBackupEnergyWh / 1000) * 100) / 100;
    const eBackupKwh = Math.round(((backupLoadW > 0 ? backupLoadW : normalWatts) * backupHours / 1000) * 100) / 100;

    let eTotalKwh = 0;
    let batteryFormulaTitle = '';
    let batteryFormulaDesc = '';
    let batteryCalculationStep = '';

    if (sysTypeKey === 'hybrid') {
      batteryFormulaTitle = 'Hybrid Battery Specification';
      batteryFormulaDesc = 'Etotal = Eday (1 + 0.30) + Enight (1 + 0.20)';
      eTotalKwh = Math.round((eDayKwh * 1.30 + eNightKwh * 1.20) * 100) / 100;
      batteryCalculationStep = `Etotal = (${eDayKwh} × 1.30) + (${eNightKwh} × 1.20) = ${(eDayKwh * 1.30).toFixed(2)} + ${(eNightKwh * 1.20).toFixed(2)} = ${eTotalKwh} kWh`;
    } else if (sysTypeKey === 'off-grid') {
      batteryFormulaTitle = 'Offgrid Battery Specification';
      batteryFormulaDesc = 'Etotal = Eday (1 + 0.40) + Enight (1 + 0.20)';
      eTotalKwh = Math.round((eDayKwh * 1.40 + eNightKwh * 1.20) * 100) / 100;
      batteryCalculationStep = `Etotal = (${eDayKwh} × 1.40) + (${eNightKwh} × 1.20) = ${(eDayKwh * 1.40).toFixed(2)} + ${(eNightKwh * 1.20).toFixed(2)} = ${eTotalKwh} kWh`;
    } else if (sysTypeKey === 'without-solar') {
      batteryFormulaTitle = 'UPS / Normal Battery Specification';
      batteryFormulaDesc = 'Etotal = Ebackup * (1 + 0.20)';
      eTotalKwh = Math.round((eBackupKwh * 1.20) * 100) / 100;
      batteryCalculationStep = `Etotal = ${eBackupKwh} × 1.20 = ${eTotalKwh} kWh (Backup Duration: ${backupHours} hrs)`;
    } else {
      batteryFormulaTitle = 'Ongrid (No Battery)';
      batteryFormulaDesc = 'No Battery Required for On-Grid Net-Metering System';
      eTotalKwh = 0;
      batteryCalculationStep = 'Zero battery requirement (direct grid export & net-metering)';
    }

    // Lithium (Li): DOD = 0.9, Volt = 51.2
    const dodLi = 0.9;
    const voltLi = 51.2;
    const bCapacityLiKwh = eTotalKwh > 0 ? Math.round((eTotalKwh / (0.9 * dodLi)) * 100) / 100 : 0;
    const bSizeLiAh = bCapacityLiKwh > 0 ? Math.round(((bCapacityLiKwh * 1000) / voltLi) * 10) / 10 : 0;
    const standardLiAhList = [50, 100, 150, 200, 250, 300, 400];
    const recommendedLiAh = standardLiAhList.find(ah => ah >= bSizeLiAh) || (Math.ceil(bSizeLiAh / 50) * 50);
    const recommendedLiPack = `${voltLi}V ${recommendedLiAh}Ah LiFePO4 Pack (~${((voltLi * recommendedLiAh) / 1000).toFixed(1)} kWh)`;

    // Tubular: DOD = 0.6, Volt = 48
    const dodTubular = 0.6;
    const voltTubular = 48;
    const bCapacityTubularKwh = eTotalKwh > 0 ? Math.round((eTotalKwh / (0.9 * dodTubular)) * 100) / 100 : 0;
    const bSizeTubularAh = bCapacityTubularKwh > 0 ? Math.round(((bCapacityTubularKwh * 1000) / voltTubular) * 10) / 10 : 0;

    let tubularUnitAh = 150;
    if (bSizeTubularAh > 150 && bSizeTubularAh <= 200) tubularUnitAh = 200;
    else if (bSizeTubularAh > 200 && bSizeTubularAh <= 240) tubularUnitAh = 240;
    else if (bSizeTubularAh > 240) tubularUnitAh = 200;

    const tubularSeriesCount = systemDcVoltage / 12;
    const tubularParallelStrings = Math.max(1, Math.ceil(bSizeTubularAh / tubularUnitAh));
    const recommendedTubularUnits = tubularSeriesCount * tubularParallelStrings;
    const recommendedTubularAh = tubularUnitAh * tubularParallelStrings;
    const recommendedTubularBank = `${recommendedTubularUnits} Nos × 12V ${tubularUnitAh}Ah C10 (${systemDcVoltage}V Bank: ${tubularSeriesCount} in series × ${tubularParallelStrings} parallel)`;

    const requiredPeakSurgeW = (sysTypeKey === 'on-grid')
      ? requiredContinuousW // GTI does not handle motor starting inrush; grid absorbs it
      : Math.max(Math.round(requiredContinuousW * 1.5), Math.round((sysTypeKey === 'off-grid' ? (connectedLoadW + maxMotorSurgeDeltaW) : (backupLoadW + maxMotorSurgeDeltaW))));

    // 4. Validate Single-Phase Limit & Sanctioned Load
    const rawRequiredKw = Math.round((requiredContinuousW / 1000) * 10) / 10;
    const effectiveSolarKw = solarResult ? solarResult.actualArrayKwp : rawRequiredKw;

    let exceedsSinglePhase = false;
    let exceedsSanctionedLoad = false;

    if (sysTypeKey === 'on-grid' || sysTypeKey === 'hybrid') {
      exceedsSinglePhase = isSinglePhase && solarResult !== null && solarResult.actualArrayKwp > SINGLE_PHASE_MAX_LIMIT_KW;
      exceedsSanctionedLoad = solarResult !== null && solarResult.actualArrayKwp > sanctionedLoadKw;
    } else if (sysTypeKey === 'off-grid') {
      exceedsSinglePhase = isSinglePhase && rawRequiredKw > SINGLE_PHASE_MAX_LIMIT_KW;
      exceedsSanctionedLoad = false; // Off-grid is autonomous and has no grid sanctioned load!
    } else {
      exceedsSinglePhase = isSinglePhase && rawRequiredKw > SINGLE_PHASE_MAX_LIMIT_KW;
      exceedsSanctionedLoad = rawRequiredKw > sanctionedLoadKw;
    }

    let valTitle = '';
    let valMessage = '';
    let valSuggestion = '';
    let valAction: 'NONE' | 'SWITCH_TO_3PHASE_OR_REDUCE' | 'ENHANCE_SANCTIONED_LOAD' = 'NONE';
    const plantDisplayKw = solarResult ? solarResult.actualArrayKwp : rawRequiredKw;

    if (exceedsSinglePhase) {
      valAction = 'SWITCH_TO_3PHASE_OR_REDUCE';
      if (sysTypeKey === 'without-solar') {
        valTitle = 'Single-Phase Supply Limit Exceeded (5.0 kW)';
        valMessage = `Required UPS continuous rating (${rawRequiredKw} kW) exceeds the permissible Single-Phase (230V) limit of 5.0 kW.`;
        valSuggestion = 'Switch your connection supply to Three-Phase (415V) or reduce simultaneous backup appliances to ≤ 5.0 kW.';
      } else if (sysTypeKey === 'off-grid') {
        valTitle = 'Single-Phase PCU Limit Exceeded (5.0 kW)';
        valMessage = `Calculated off-grid capacity (${rawRequiredKw} kW) exceeds the standard Single-Phase (230V) rating of 5.0 kW.`;
        valSuggestion = 'Switch to a Three-Phase (415V) Solar PCU configuration or optimize connected loads to ≤ 5.0 kW.';
      } else {
        valTitle = 'Single-Phase Statutory Net-Metering Limit Exceeded';
        valMessage = `Calculated solar array (${plantDisplayKw} kWp) exceeds the 5.0 kWp Single-Phase (230V) DISCOM export cap.`;
        valSuggestion = 'Switch your utility connection to Three-Phase (415V), or cap your solar system to ≤ 5.0 kWp.';
      }
    } else if (exceedsSanctionedLoad) {
      valAction = 'ENHANCE_SANCTIONED_LOAD';
      if (sysTypeKey === 'without-solar') {
        valTitle = 'Sanctioned Meter Load Warning';
        valMessage = `Required UPS load (${rawRequiredKw} kW) exceeds your current sanctioned meter load (${sanctionedLoadKw} kW).`;
        valSuggestion = 'Apply to your DISCOM for a sanctioned load enhancement to avoid tripping the service connection breaker.';
      } else if (sysTypeKey === 'off-grid') {
        valTitle = 'Sanctioned Load Warning';
        valMessage = `System capacity (${rawRequiredKw} kW) exceeds your meter sanctioned load (${sanctionedLoadKw} kW).`;
        valSuggestion = 'If grid bypass charging is used, consider enhancing sanctioned load to avoid utility overload penalties.';
      } else {
        valTitle = 'Sanctioned Meter Load Enhancement Advised';
        valMessage = `Solar array (${plantDisplayKw} kWp) exceeds your current sanctioned meter load (${sanctionedLoadKw} kW).`;
        valSuggestion = 'DISCOM net-metering regulations mandate that installed solar PV capacity cannot exceed 100% of sanctioned load. Apply for load enhancement before net-metering application.';
      }
    }

    const validation: SystemValidation = {
      connectionPhase,
      isSinglePhase,
      sanctionedLoadKw,
      requiredKw: (sysTypeKey === 'on-grid' || sysTypeKey === 'hybrid')
        ? Math.max(rawRequiredKw, Math.ceil(effectiveSolarKw))
        : rawRequiredKw,
      effectiveSolarKw,
      maxAllowedSinglePhaseKw: SINGLE_PHASE_MAX_LIMIT_KW,
      exceedsSinglePhase,
      exceedsSanctionedLoad,
      status: exceedsSinglePhase ? 'ERROR_SINGLE_PHASE_EXCEEDED' : (exceedsSanctionedLoad ? 'WARN_SANCTIONED_LOAD_EXCEEDED' : 'OK'),
      title: valTitle,
      message: valMessage,
      suggestion: valSuggestion,
      actionType: valAction
    };

    // 5. Select Inverter
    const reqPvInputW = solarResult ? Math.round(solarResult.actualArrayKwp * 1000) : 0;
    const inverterMatch = this.selectInverter({
      targetType: sysMeta.dbType,
      requiredContinuousW,
      requiredPeakSurgeW,
      reqPvInputW,
      inverterList: this.db.getInverters(),
      connectionPhase,
      isSinglePhase,
      exceedsSinglePhase,
      sanctionedLoadKw
    });

    // 6. Battery Selection (Compute all 3 chemistry options for comprehensive customer summary & sizing)
    let batteryResult: BatterySelectionResult | null = null;
    let batteryLithium: BatterySelectionResult | null = null;
    let batteryTubular: BatterySelectionResult | null = null;
    let batteryFlatPlate: BatterySelectionResult | null = null;

    const activeBackW = backupLoadW;
    const chosenBatteryType = input.selectedBatteryType || 'lithium';
    const effBatteryVoltage = inverterMatch.batteryVoltage > 0 ? inverterMatch.batteryVoltage : (activeBackW > 2000 ? 48 : (activeBackW > 1000 ? 24 : 12));

    batteryLithium = this.selectBattery({
      backupLoadW: activeBackW,
      backupHours: effectiveBackupHours,
      targetBackupEnergyWh,
      energyCalculationBasis,
      inverterBatteryVoltage: effBatteryVoltage,
      inverterEfficiencyPct: Number(params.inverterEfficiencyPct) || 90,
      batteryType: 'lithium',
      lithiumDoDPct: Number(params.lithiumDoDPct) || 90,
      tubularDoDPct: Number(params.tubularDoDPct) || 75,
      flatPlateDoDPct: Number(params.flatPlateDoDPct) || 65,
      batteryList: this.db.getBatteries(),
      peakSurgeW: requiredPeakSurgeW
    });

    batteryTubular = this.selectBattery({
      backupLoadW: activeBackW,
      backupHours: effectiveBackupHours,
      targetBackupEnergyWh,
      energyCalculationBasis,
      inverterBatteryVoltage: effBatteryVoltage,
      inverterEfficiencyPct: Number(params.inverterEfficiencyPct) || 90,
      batteryType: 'tubular',
      lithiumDoDPct: Number(params.lithiumDoDPct) || 90,
      tubularDoDPct: Number(params.tubularDoDPct) || 75,
      flatPlateDoDPct: Number(params.flatPlateDoDPct) || 65,
      batteryList: this.db.getBatteries(),
      peakSurgeW: requiredPeakSurgeW
    });

    batteryFlatPlate = this.selectBattery({
      backupLoadW: activeBackW,
      backupHours: effectiveBackupHours,
      targetBackupEnergyWh,
      energyCalculationBasis,
      inverterBatteryVoltage: effBatteryVoltage,
      inverterEfficiencyPct: Number(params.inverterEfficiencyPct) || 90,
      batteryType: 'flat-plate',
      lithiumDoDPct: Number(params.lithiumDoDPct) || 90,
      tubularDoDPct: Number(params.tubularDoDPct) || 75,
      flatPlateDoDPct: Number(params.flatPlateDoDPct) || 65,
      batteryList: this.db.getBatteries(),
      peakSurgeW: requiredPeakSurgeW
    });

    if (sysMeta.requiresBattery) {
      if (chosenBatteryType === 'tubular') {
        batteryResult = batteryTubular;
      } else if (chosenBatteryType === 'flat-plate') {
        batteryResult = batteryFlatPlate;
      } else {
        batteryResult = batteryLithium;
      }
    }

    // Synchronize inverterMatch with exact formula results
    inverterMatch.kVA = Math.max(inverterMatch.kVA, recommendedInverterKva);
    inverterMatch.kW = Math.max(inverterMatch.kW, recommendedInverterKw);
    if (sysTypeKey !== 'on-grid') {
      inverterMatch.batteryVoltage = systemDcVoltage;
    }

    if (batteryLithium && bCapacityLiKwh > 0) {
      batteryLithium.systemVoltage = voltLi;
      batteryLithium.requiredAh = bSizeLiAh;
      batteryLithium.systemBankAh = recommendedLiAh;
      batteryLithium.totalInstalledKwh = Math.round(((voltLi * recommendedLiAh) / 1000) * 10) / 10;
      batteryLithium.usableKwh = Math.round((batteryLithium.totalInstalledKwh * 0.90) * 10) / 10;
      batteryLithium.singleBatteryVolt = voltLi;
      batteryLithium.singleBatteryAh = recommendedLiAh;
      batteryLithium.singleBatteryKwh = batteryLithium.totalInstalledKwh;
      batteryLithium.configurationText = recommendedLiPack;
    }

    if (batteryTubular && bCapacityTubularKwh > 0) {
      batteryTubular.systemVoltage = systemDcVoltage;
      batteryTubular.requiredAh = bSizeTubularAh;
      batteryTubular.systemBankAh = recommendedTubularAh;
      batteryTubular.singleBatteryAh = tubularUnitAh;
      batteryTubular.totalUnits = recommendedTubularUnits;
      batteryTubular.series = tubularSeriesCount;
      batteryTubular.parallel = tubularParallelStrings;
      batteryTubular.totalInstalledKwh = Math.round(((systemDcVoltage * recommendedTubularAh) / 1000) * 10) / 10;
      batteryTubular.usableKwh = Math.round((batteryTubular.totalInstalledKwh * 0.60) * 10) / 10;
      batteryTubular.configurationText = recommendedTubularBank;
    }

    if (sysMeta.requiresBattery) {
      if (chosenBatteryType === 'tubular') {
        batteryResult = batteryTubular;
      } else if (chosenBatteryType === 'flat-plate') {
        batteryResult = batteryFlatPlate;
      } else {
        batteryResult = batteryLithium;
      }
    }

    // 7. Electrical Engineering Calculations (Inverter, Solar Stringing, BOS, BLDC Tip)
    inverterMatch.powerFactor = 0.8;
    inverterMatch.continuousRunningW = connectedLoadW;
    inverterMatch.inductiveSurgeW = maxMotorSurgeDeltaW;
    if (maxMotorSurgeDeltaW > 0) {
      inverterMatch.startingInrushNote = `Sized to absorb starting surge of ~${Math.round(connectedLoadW + maxMotorSurgeDeltaW)}W without tripping.`;
    } else {
      inverterMatch.startingInrushNote = `Continuous pure sine wave output with 1.5x overload margin.`;
    }

    if (solarResult && solarResult.actualArrayKwp > 0 && inverterMatch.batteryVoltage > 0) {
      const pvWatts = solarResult.actualArrayKwp * 1000;
      inverterMatch.mpptSolarChargerAmps = Math.min(120, Math.round(pvWatts / inverterMatch.batteryVoltage));
    } else {
      inverterMatch.mpptSolarChargerAmps = 0;
    }

    if (batteryResult && batteryResult.systemBankAh > 0) {
      inverterMatch.gridChargerAmps = Math.min(80, Math.round(batteryResult.systemBankAh * 0.15));
    } else {
      inverterMatch.gridChargerAmps = 20;
    }

    // Solar Stringing Configuration & Generation Allocation
    if (solarResult && solarResult.panelCount > 0) {
      const is3Ph = connectionPhase === '3-Phase';
      const effBusVolt = inverterMatch.batteryVoltage > 0 ? inverterMatch.batteryVoltage : 0;
      let idealSeries = 4;

      if (sysTypeKey === 'on-grid') {
        if (is3Ph) {
          idealSeries = solarResult.panelCount >= 16 ? Math.round(solarResult.panelCount / 2) : solarResult.panelCount;
          if (idealSeries > 18) idealSeries = 18;
          if (idealSeries < 6 && solarResult.panelCount >= 6) idealSeries = 6;
        } else {
          idealSeries = solarResult.panelCount >= 10 ? Math.round(solarResult.panelCount / 2) : solarResult.panelCount;
          if (idealSeries > 12) idealSeries = 12;
        }
      } else {
        if (effBusVolt >= 240) {
          idealSeries = 6; // 6 * 41.5V = 249V (within 200V–450V MPPT)
        } else if (effBusVolt >= 120) {
          idealSeries = 4;
        } else if (effBusVolt >= 96) {
          idealSeries = 4; // 4 * 41.5V = 166V, Voc = 199V (< 250V MPPT)
        } else if (effBusVolt >= 48) {
          idealSeries = 2; // 2 * 41.5V = 83V, Voc = 100V (< 150V MPPT)
        } else if (effBusVolt >= 24) {
          idealSeries = 2;
        } else {
          idealSeries = 1;
        }
      }

      let nSeries = Math.max(1, Math.min(idealSeries, solarResult.panelCount));
      const totalP = solarResult.panelCount;

      for (let s = Math.max(1, nSeries - 2); s <= Math.min(totalP, nSeries + 2); s++) {
        if (totalP % s === 0) {
          nSeries = s;
          break;
        }
      }

      const nParallel = Math.max(1, Math.round(totalP / nSeries));
      solarResult.seriesModules = nSeries;
      solarResult.parallelStrings = nParallel;
      solarResult.stringConfigText = `${nSeries} in Series × ${nParallel} Parallel String${nParallel > 1 ? 's' : ''}`;
      solarResult.stringVmp = Math.round(nSeries * 41.5);
      solarResult.stringVoc = Math.round(nSeries * 49.8);
      solarResult.stringImp = Math.round(nParallel * 13.25 * 10) / 10;

      if (sysTypeKey === 'off-grid' || sysTypeKey === 'hybrid') {
        const estRechargeKwh = backupEnergyKwh / 0.88;
        solarResult.batteryRechargingKwh = Math.round(estRechargeKwh * 10) / 10;
        solarResult.daytimeDirectKwh = Math.max(0, Math.round((dailyDemandKwh - backupEnergyKwh) * 10) / 10);
      } else {
        solarResult.daytimeDirectKwh = dailyDemandKwh;
        solarResult.batteryRechargingKwh = 0;
      }
    }

    // Protection & BOS Checklist
    const is3Phase = connectionPhase === '3-Phase';
    const bosInvKw = inverterMatch.kW || 5;
    const invVolt = inverterMatch.batteryVoltage || 0;
    const nStrings = solarResult?.parallelStrings || 1;
    const voc = solarResult?.stringVoc || 200;

    const dcdbSpd = voc > 500
      ? 'Type II 1000V DC SPD (In 20kA, Imax 40kA)'
      : 'Type II 600V DC SPD (In 20kA, Imax 40kA)';

    const acMcbRating = is3Phase
      ? (bosInvKw > 15 ? '63A 4-Pole 10kA' : (bosInvKw > 10 ? '40A 4-Pole 10kA' : '32A 4-Pole 10kA'))
      : (bosInvKw > 5 ? '40A 2-Pole 10kA' : '32A 2-Pole 10kA');

    const acSpdRating = is3Phase
      ? 'Type II 4-Pole 415V AC SPD (In 20kA / Imax 40kA)'
      : 'Type II 2-Pole 230V AC SPD (In 20kA / Imax 40kA)';

    const bosChecklist: BosChecklistResult = {
      dcdb: {
        title: 'DC Distribution Box (DCDB)',
        spdRating: dcdbSpd,
        fuseRating: `${nStrings} × 15A/20A 1000V DC gPV Fuses with Din-rail Holders`,
        inputs: nStrings,
        description: `IP65 Polycarbonate UV Enclosure with ${nStrings} String Inputs, DC Isolator Switch & Class II SPD.`
      },
      acdb: {
        title: 'AC Distribution Box (ACDB)',
        mcbRating: `${acMcbRating} Class C MCB`,
        spdRating: acSpdRating,
        poles: is3Phase ? '4-Pole (3P + N)' : '2-Pole (1P + N)',
        description: `Heavy-duty IP65 enclosure housing AC breaker isolation and secondary line surge suppressors.`
      },
      cables: {
        solarDc: `${nStrings <= 2 ? '4' : '6'} sq.mm Tinned Copper Solar Cable (UV Resistant, EN 50618)`,
        batteryDc: invVolt >= 120
          ? '25 sq.mm Flexible Copper Battery Interconnects'
          : (invVolt >= 48 ? '35 sq.mm Flexible Copper Battery Cable' : '50 sq.mm Double Insulated Copper Cable'),
        acOutput: is3Phase
          ? '6 sq.mm 4-Core Copper Armoured / Flexible Cable'
          : '6–10 sq.mm 3-Core Heavy-Duty Copper Cable'
      },
      earthing: {
        pitsCount: 3,
        electrodeSpec: 'Copper-Bonded MS Chemical Earthing Rods (17.2mm dia × 3.0m length) with Carbon BFC Compound',
        resistance: '< 5.0 Ohms (As per IS 3043 / IEEE 80 Standards)',
        lightningArrester: 'Class-A Copper Multi-Point / ESE Lightning Arrester on highest rooftop elevation with 25×3mm GI down-conductor'
      }
    };

    // BLDC Fan Cost-Saving Tip
    let fanQty = 0;
    let fanWatts = 0;
    let fanHours = 0;
    rawAppliances.forEach(app => {
      const id = (app.id || '').toLowerCase();
      const name = (app.name || '').toLowerCase();
      if ((id.includes('fan') || name.includes('fan')) && app.checked !== false) {
        const q = Number(app.qty !== undefined ? app.qty : app.defaultQty) || 0;
        const w = Number(app.watts) || 75;
        const h = Number(app.hours !== undefined ? app.hours : app.defaultHours) || 12;
        if (q > 0 && w >= 50) {
          fanQty += q;
          fanWatts = w;
          fanHours = Math.max(fanHours, h);
        }
      }
    });

    let bldcTip: BldcOptimizationTip | undefined;
    if (fanQty > 0) {
      const currentFanTotalWatts = fanQty * fanWatts;
      const bldcTotalWatts = fanQty * 32;
      const currentFanUnits = Math.round((currentFanTotalWatts * fanHours / 1000) * 10) / 10;
      const bldcUnits = Math.round((bldcTotalWatts * fanHours / 1000) * 10) / 10;
      const savedUnits = Math.round((currentFanUnits - bldcUnits) * 10) / 10;
      const savingsMonthly = Math.round(savedUnits * 30);

      const downsizedInverterKva = Math.max(3, Math.round(inverterMatch.kVA * 0.65));
      const downsizedSolarKwp = solarResult ? Math.max(2, Math.round(solarResult.actualArrayKwp * 0.62 * 10) / 10) : 0;
      const downsizedBatteryKwh = batteryResult ? Math.max(5, Math.round(batteryResult.totalInstalledKwh * 0.6 * 10) / 10) : 0;

      const savingsMonthlyCost = Math.round(savingsMonthly * 6.5);

      bldcTip = {
        isApplicable: savedUnits >= 1.5,
        fanCount: fanQty,
        currentFanLoadW: currentFanTotalWatts,
        currentDailyUnits: currentFanUnits,
        bldcDailyUnits: bldcUnits,
        savingsDailyUnits: savedUnits,
        savingsMonthlyUnits: savingsMonthly,
        savingsMonthlyCost,
        costReductionPct: 38,
        downsizedInverterKva,
        downsizedSolarKwp,
        downsizedBatteryKwh,
        tipSummary: `Replacing ${fanQty} normal ceiling fans (${fanWatts}W) with energy-efficient 32W BLDC fans saves ~${savedUnits} Units/day (${savingsMonthly} Units/month, ~₹${savingsMonthlyCost.toLocaleString('en-IN')}/mo). This cuts required system capacity by ~38%, drastically lowering investment cost!`
      };
    }

    // Operating Advisory for heavy motor/pump loads (Daylight utilization & evening scheduling)
    const hasPumpOrMotor = (rawAppliances || []).some((a: ApplianceItem) => {
      if (!a.checked) return false;
      const n = (a.name || '').toLowerCase();
      const id = (a.id || '').toLowerCase();
      return n.includes('pump') || n.includes('motor') || id.includes('pump') || id.includes('motor') || (a.ratedWatts !== undefined && a.ratedWatts >= 750);
    });

    const operatingAdvisory: OperatingAdvisory = {
      isApplicable: sysTypeKey !== 'without-solar' || hasPumpOrMotor,
      title: 'Operating Advisory: Daylight Load Optimization',
      message: 'Run heavy inductive pumps and appliances during peak sunlight hours (10:00 AM – 3:00 PM) to maximize direct solar PV generation and preserve battery bank lifespan.',
      pumpTip: 'For evening pumping, schedule 30–45 minutes between 5:00 PM – 6:00 PM before nightfall to prevent deep battery cycle drain.',
      hasPumpOrMotor
    };

    // Battery Morning Reserve Strategy
    let batteryReserveAdvisory: BatteryReserveAdvisory | undefined;
    if (batteryResult && sysMeta.requiresBattery && batteryResult.totalInstalledKwh > 0) {
      const reservePct = chosenBatteryType === 'lithium' ? 40 : 25;
      const reserveKwh = Math.round((batteryResult.totalInstalledKwh * (reservePct / 100)) * 10) / 10;
      const nightUnits = Math.round(dailyBatteryDischargeKwh * 100) / 100;
      const reserveMin = (nightUnits * 0.35).toFixed(1);
      const reserveMax = (nightUnits * 0.40).toFixed(1);
      const dcVolt = batteryResult.systemVoltage || 48;
      const ah = batteryResult.systemBankAh || 150;
      const upgradeAh = ah <= 150 ? 250 : Math.round(ah * 1.5);
      const odiaMsg = `ରାତିର ${this.toOdiaNum(nightUnits.toFixed(2))} ୟୁନିଟ୍ ଖର୍ଚ୍ଚ ପରେ ବି ସକାଳକୁ ପ୍ରାୟ ୩୫–୪୦% (${this.toOdiaNum(reserveMin)} ରୁ ${this.toOdiaNum(reserveMax)} ୟୁନିଟ୍) ଚାର୍ଜ ବଞ୍ଚିକି ରହିବ, ଯାହା ବାଦଲିଆ ପାଗରେ ବ୍ୟାକଅପ୍ ଦେବ ଓ ବ୍ୟାଟେରୀ ୧୦+ ବର୍ଷ ଚାଲିବ । (ବର୍ଷା ଦିନେ ଅଧିକ ବ୍ୟାକଅପ୍ ପାଇଁ ${dcVolt}V ${upgradeAh}Ah ବ୍ୟାଟେରୀ ନେଇପାରିବେ) ।`;
      const upgradeTxt = `For extended rainy-season backup autonomy, consider upgrading to a ${dcVolt}V ${upgradeAh}Ah battery bank.`;

      batteryReserveAdvisory = {
        isApplicable: true,
        title: 'Battery Morning Reserve & Longevity Strategy',
        message: `Sized with a ~${reservePct}% morning safety reserve (~${reserveKwh} kWh) so the battery bank avoids deep depletion before sunrise, delivering uninterrupted power during consecutive rainy/cloudy days and ensuring 10+ years operational lifespan.`,
        morningReservePct: reservePct,
        estimatedReserveKwh: reserveKwh,
        nightDischargeKwh: nightUnits,
        odiaMessage: odiaMsg,
        upgradeText: upgradeTxt
      };
    }

    // System Capital Cost Benchmark Estimation
    let solarCost = 0;
    if (solarResult && solarResult.actualArrayKwp > 0) {
      solarCost = Math.round(solarResult.actualArrayKwp * 44000);
    }

    let inverterCost = 0;
    if (inverterMatch && inverterMatch.kVA > 0) {
      inverterCost = Math.round(inverterMatch.kVA * 9000);
    }

    let batteryCost = 0;
    if (batteryResult && batteryResult.totalInstalledKwh > 0) {
      if (chosenBatteryType === 'lithium') {
        batteryCost = Math.round(batteryResult.totalInstalledKwh * 21000);
      } else if (chosenBatteryType === 'tubular') {
        batteryCost = (batteryResult.totalUnits || 0) * 15500;
      } else {
        batteryCost = (batteryResult.totalUnits || 0) * 11000;
      }
    }

    const bosCost = sysTypeKey === 'without-solar' ? 8000 : 25000;
    let totalCost = solarCost + inverterCost + batteryCost + bosCost;
    totalCost = Math.round(totalCost / 500) * 500;

    const costEstimation: SystemCostEstimation = {
      solarCost,
      inverterCost,
      batteryCost,
      bosCost,
      totalCost
    };

    // Warnings list
    const warnings: string[] = [];
    if (exceedsSinglePhase) {
      warnings.push(`1-Phase limit exceeded: Required ${validation.requiredKw} kW exceeds 5.0 kW single phase statutory cap.`);
    }
    if (exceedsSanctionedLoad) {
      warnings.push(`Sanctioned load exceeded: Required ${validation.requiredKw} kW exceeds sanctioned load (${sanctionedLoadKw} kW).`);
    }
    warnings.push(...acWarnings);
    warnings.push(...pumpWarnings);

    const calculationDetail: SizingCalculationDetail = {
      systemType: sysTypeKey,
      eDayKwh,
      eNightKwh,
      eBackupKwh,
      eTotalKwh,
      batteryFormulaTitle,
      batteryFormulaDesc,
      batteryCalculationStep,
      dodLi,
      voltLi,
      bCapacityLiKwh,
      bSizeLiAh,
      recommendedLiPack,
      recommendedLiAh,
      dodTubular,
      voltTubular,
      bCapacityTubularKwh,
      bSizeTubularAh,
      recommendedTubularBank,
      recommendedTubularAh,
      recommendedTubularUnits,
      normalWatts,
      motorWatts,
      loadWatts,
      loadKw,
      monthlyUnits: monthlyUnitsVal,
      solarKw,
      invKw,
      invKva,
      inverterFormulaTitle,
      inverterFormulaDesc,
      inverterCalculationStep,
      systemDcVoltage,
      voltageRuleDesc,
      recommendedInverterKva,
      recommendedInverterKw,
      recommendedInverterDesc
    };

    return {
      systemType: sysTypeKey,
      systemLabel: sysMeta.label,
      inverterCategory: sysMeta.inverterType,
      connectionPhase,
      sanctionedLoadKw,
      connectedLoadW,
      backupLoadW,
      backupHours: effectiveBackupHours,
      requestedBackupHours: backupHours,
      energyCalculationBasis,
      dailyEnergyWh: Math.round(dailyDemandKwh * 1000),
      dailyEnergyKwh: Math.round(dailyDemandKwh * 1000) / 1000,
      dailyDemandKwh: Math.round(dailyDemandKwh * 1000) / 1000,
      backupEnergyWh: Math.round(targetBackupEnergyWh),
      backupEnergyKwh: backupEnergyKwh,
      totalApplianceDailyWh: Math.round(totalApplianceDailyWh),
      backupApplianceDailyWh: Math.round(backupApplianceDailyWh),
      targetBackupEnergyWh: Math.round(targetBackupEnergyWh),
      safetyMarginPct,
      requiredContinuousW,
      requiredPeakSurgeW,
      validation,
      inverter: inverterMatch,
      battery: batteryResult,
      batteryLithium,
      batteryTubular,
      batteryFlatPlate,
      solar: solarResult,
      warnings,
      estimatedDailyKwh: Math.round(estimatedDailyKwh * 100) / 100,
      dayBackupHours,
      nightBackupHours,
      dayBackupLoadW,
      nightBackupLoadW,
      dayBackupEnergyWh,
      nightBackupEnergyWh,
      isSolarWithBattery,
      bosChecklist,
      bldcTip,
      operatingAdvisory,
      batteryReserveAdvisory,
      costEstimation,
      calculationDetail
    };
  }

  /**
   * Select Inverter with Single-Phase 5kW Capping Safeguards
   */
  private selectInverter(opts: {
    targetType: string;
    requiredContinuousW: number;
    requiredPeakSurgeW: number;
    reqPvInputW: number;
    inverterList: any[];
    connectionPhase: SupplyPhase;
    isSinglePhase: boolean;
    exceedsSinglePhase: boolean;
    sanctionedLoadKw: number;
  }): InverterSelectionResult {
    const { targetType, requiredContinuousW, requiredPeakSurgeW, reqPvInputW, inverterList, isSinglePhase, exceedsSinglePhase } = opts;
    const activeInverters = (inverterList || []).filter(inv => inv.active && inv.type === targetType);

    if (isSinglePhase && exceedsSinglePhase) {
      const targetReqKw = Math.round((requiredContinuousW / 1000) * 10) / 10;
      const singlePhase5kWCandidates = activeInverters.filter(inv =>
        (inv.phase === '1-Phase' || !inv.phase) &&
        (inv.kW === 5 || inv.continuousOutput === 5000)
      );

      if (singlePhase5kWCandidates.length > 0) {
        const selected = singlePhase5kWCandidates[0];
        return {
          matched: true,
          cappedSinglePhase: true,
          requestedKw: targetReqKw,
          brand: selected.brand || 'Tier 1 Standard',
          model: selected.model || `${selected.kVA}kVA ${targetType}`,
          kVA: selected.kVA,
          kW: selected.kW,
          phase: '1-Phase (230V) [Capped at 5kW Max]',
          batteryVoltage: selected.batteryVoltage || 0,
          continuousOutput: selected.continuousOutput || 5000,
          surgeOutput: selected.surgeOutput || 10000,
          notes: `⚠️ CAPPED at DISCOM statutory 1-Phase limit (5.0 kW). System requires ${targetReqKw} kW — upgrade to Three-Phase (415V) to install full capacity.`
        };
      }

      return {
        matched: false,
        cappedSinglePhase: true,
        requestedKw: targetReqKw,
        brand: 'Standard Tier 1 (Capped)',
        model: `5.0 kW 1-Phase ${targetType} [Capped]`,
        kVA: 5.0,
        kW: 5.0,
        phase: '1-Phase (230V) [Capped at 5kW Max]',
        batteryVoltage: targetType === 'GTI' ? 0 : 48,
        continuousOutput: 5000,
        surgeOutput: 10000,
        notes: `⚠️ CAPPED at DISCOM statutory 1-Phase limit (5.0 kW). System requires ${targetReqKw} kW — upgrade to Three-Phase (415V) to install full capacity.`
      };
    }

    let candidates = activeInverters.filter(inv => {
      const contCap = inv.continuousOutput || Math.round(inv.kW * 1000);
      const surgeCap = inv.surgeOutput || (contCap * 2);
      return contCap >= requiredContinuousW && surgeCap >= requiredPeakSurgeW;
    });

    if (isSinglePhase) {
      candidates = candidates.filter(c => c.phase === '1-Phase' || !c.phase);
    } else {
      candidates = candidates.filter(c => c.phase === '3-Phase');
    }

    if (reqPvInputW > 0 && candidates.length > 0) {
      const pvCompliant = candidates.filter(inv => (inv.maxPvInput || 0) >= reqPvInputW);
      if (pvCompliant.length > 0) candidates = pvCompliant;
    }

    candidates.sort((a, b) => {
      const aKw = a.continuousOutput || (a.kW * 1000);
      const bKw = b.continuousOutput || (b.kW * 1000);
      if (aKw !== bKw) return aKw - bKw;
      return a.kVA - b.kVA;
    });

    if (candidates.length > 0) {
      const selected = candidates[0];
      const phaseLabel = selected.phase || (isSinglePhase ? '1-Phase (230V)' : '3-Phase (415V)');
      return {
        matched: true,
        cappedSinglePhase: false,
        brand: selected.brand || 'Tier 1 Standard',
        model: selected.model || `${selected.kVA}kVA ${targetType}`,
        kVA: selected.kVA,
        kW: selected.kW,
        phase: phaseLabel,
        batteryVoltage: selected.batteryVoltage || 0,
        continuousOutput: selected.continuousOutput || Math.round(selected.kW * 1000),
        surgeOutput: selected.surgeOutput || (selected.kW * 2000),
        mpptVoltageRange: selected.mpptVoltageRange || 'N/A'
      };
    }

    const approxKw = Math.max(1, Math.ceil(requiredContinuousW / 1000));
    let fallbackVolt = 0;
    if (targetType !== 'GTI') {
      if (approxKw <= 1) fallbackVolt = 12;
      else if (approxKw <= 2) fallbackVolt = 24;
      else if (approxKw <= 5) fallbackVolt = 48;
      else if (approxKw <= 8) fallbackVolt = 96;
      else if (approxKw <= 12) fallbackVolt = 120;
      else fallbackVolt = 240;
    }

    return {
      matched: false,
      cappedSinglePhase: false,
      brand: 'Tier 1 Standard Model',
      model: `${approxKw} kW ${isSinglePhase ? '1-Phase' : '3-Phase'} ${targetType}`,
      kVA: targetType === 'GTI' ? approxKw : Math.round((approxKw / 0.8) * 10) / 10,
      kW: approxKw,
      phase: isSinglePhase ? '1-Phase (230V)' : '3-Phase (415V)',
      batteryVoltage: fallbackVolt,
      continuousOutput: approxKw * 1000,
      surgeOutput: targetType === 'GTI' ? (approxKw * 1000) : (approxKw * 2000),
      mpptVoltageRange: targetType === 'GTI' ? (isSinglePhase ? '80V - 550V' : '160V - 1000V') : 'N/A'
    };
  }

  /**
   * Select Battery with Lithium / Tubular / Flat Plate Chemistries
   */
  private selectBattery(opts: {
    backupLoadW: number;
    backupHours: number;
    targetBackupEnergyWh: number;
    energyCalculationBasis: string;
    inverterBatteryVoltage: number;
    inverterEfficiencyPct: number;
    batteryType: string;
    lithiumDoDPct: number;
    tubularDoDPct: number;
    flatPlateDoDPct: number;
    batteryList: any[];
    peakSurgeW: number;
  }): BatterySelectionResult {
    const { backupLoadW, backupHours, targetBackupEnergyWh, energyCalculationBasis, inverterBatteryVoltage, inverterEfficiencyPct, batteryType, peakSurgeW } = opts;
    const isLithium = batteryType === 'lithium';
    const isTubular = batteryType === 'tubular';
    const isFlatPlate = batteryType === 'flat-plate';

    const eff = (inverterEfficiencyPct || 90) / 100;
    const dod = isLithium ? ((opts.lithiumDoDPct || 90) / 100) : (isTubular ? ((opts.tubularDoDPct || 75) / 100) : ((opts.flatPlateDoDPct || 65) / 100));

    if ((!backupLoadW || backupLoadW <= 0) && (!targetBackupEnergyWh || targetBackupEnergyWh <= 0)) {
      const defaultSysV = inverterBatteryVoltage || 12;
      return {
        energyCalculationBasis,
        backupLoadW: 0,
        backupEnergyWh: 0,
        backupEnergyKwh: 0,
        requiredBatteryWh: 0,
        requiredBatteryKwh: 0,
        systemVoltage: defaultSysV,
        systemBankAh: 0,
        requiredAh: 0,
        maxDischargeCurrentA: 0,
        peakDischargeCurrentA: 0,
        batteryType: isLithium ? 'Lithium LFP' : (isTubular ? 'Tall Tubular Lead-Acid' : 'Flat Plate Lead-Acid'),
        selectedBrand: 'N/A',
        selectedModel: 'No Backup Load Selected',
        singleBatteryVolt: 12,
        singleBatteryAh: 0,
        singleBatteryKwh: 0,
        capacityRating: 'N/A',
        dodPct: Math.round(dod * 100),
        inverterEffPct: Math.round(eff * 100),
        series: 0,
        parallel: 0,
        totalUnits: 0,
        totalInstalledKwh: 0,
        usableKwh: 0,
        actualBackupHours: 0,
        configurationText: 'Please select appliances to calculate battery bank',
        dischargeCheckOk: true,
        maxDischargeCurrentCapacityA: 0,
        isZeroLoad: true
      };
    }

    const loadKw = (Math.max(10, backupLoadW || 500)) / 1000;
    let backupEnergyWh = 0;
    let backupEnergyKwh = 0;
    let targetHours = Math.max(0.5, Number(backupHours) || 4);

    if (targetBackupEnergyWh && targetBackupEnergyWh > 0) {
      backupEnergyWh = Math.round(targetBackupEnergyWh);
      backupEnergyKwh = backupEnergyWh / 1000;
      targetHours = Math.round((backupEnergyWh / (loadKw * 1000)) * 10) / 10;
    } else {
      backupEnergyKwh = loadKw * targetHours;
      backupEnergyWh = Math.round(backupEnergyKwh * 1000);
    }

    const requiredBatteryKwh = backupEnergyKwh / (eff * dod);
    const requiredBatteryWh = Math.ceil(requiredBatteryKwh * 1000);

    let systemVoltage = inverterBatteryVoltage;
    if (!systemVoltage || systemVoltage === 0) {
      if (backupLoadW <= 1000) systemVoltage = 12;
      else if (backupLoadW <= 2000) systemVoltage = 24;
      else if (backupLoadW <= 5000) systemVoltage = 48;
      else if (backupLoadW <= 8000) systemVoltage = 96;
      else if (backupLoadW <= 12000) systemVoltage = 120;
      else systemVoltage = 240;
    }

    const requiredAh = Math.ceil(requiredBatteryWh / systemVoltage);
    const contDischargeCurrentA = Math.round((loadKw * 1000) / (systemVoltage * eff));
    const peakDischargeCurrentA = Math.round((peakSurgeW || backupLoadW * 2) / (systemVoltage * eff));

    const activeBatteries = (opts.batteryList || []).filter(b => {
      if (!b.active) return false;
      if (isLithium) return b.type.toLowerCase().includes('lithium');
      if (isTubular) return b.type.toLowerCase().includes('tubular');
      if (isFlatPlate) return b.type.toLowerCase().includes('flat plate');
      return true;
    });

    let selectedBat: any = null;
    if (activeBatteries.length > 0) {
      if (isLithium) {
        const voltMatch = activeBatteries.filter(b => {
          if (systemVoltage === 12) return b.voltage <= 14;
          if (systemVoltage === 24) return b.voltage >= 20 && b.voltage <= 28;
          if (systemVoltage === 48) return b.voltage >= 40 && b.voltage <= 55;
          if (systemVoltage === 96) return b.voltage >= 90 && b.voltage <= 105;
          if (systemVoltage === 120) return b.voltage >= 115 && b.voltage <= 130;
          return b.voltage === systemVoltage;
        });
        const pool = voltMatch.length > 0 ? voltMatch : activeBatteries.filter(b => b.voltage <= systemVoltage);
        const sorted = [...pool].sort((a, b) => Math.abs(a.ah - requiredAh) - Math.abs(b.ah - requiredAh));
        selectedBat = sorted[0];
      } else {
        const prefAh = requiredAh > 220 ? 250 : (requiredAh > 175 ? 200 : 150);
        selectedBat = activeBatteries.find(b => b.ah === prefAh) || activeBatteries[0];
      }
    }

    const singleVolt = selectedBat ? selectedBat.voltage : (isLithium && systemVoltage >= 48 ? systemVoltage : 12);
    const singleAh = selectedBat ? selectedBat.ah : (isLithium ? (requiredAh >= 150 ? 200 : 100) : 150);
    const singleKwh = Math.round(((singleVolt * singleAh) / 1000) * 100) / 100;

    let series = 1;
    let parallel = 1;
    let totalUnits = 1;
    let systemBankAh = singleAh;

    if (isLithium) {
      if (singleVolt >= (systemVoltage - 4)) {
        series = 1;
        parallel = Math.max(1, Math.ceil((requiredAh - (singleAh * 0.15)) / singleAh));
      } else {
        series = Math.max(1, Math.round(systemVoltage / singleVolt));
        parallel = Math.max(1, Math.ceil((requiredAh - (singleAh * 0.15)) / singleAh));
      }
      totalUnits = series * parallel;
      systemBankAh = singleAh * parallel;
    } else {
      series = Math.max(1, Math.round(systemVoltage / 12));
      parallel = Math.max(1, Math.ceil((requiredAh - (singleAh * 0.15)) / singleAh));
      totalUnits = series * parallel;
      systemBankAh = singleAh * parallel;
    }

    const totalInstalledKwh = Math.round(((systemVoltage * systemBankAh) / 1000) * 100) / 100;
    const usableKwh = Math.round((totalInstalledKwh * dod) * 100) / 100;
    const actualBackupHours = Math.round(((usableKwh * 1000 * eff) / Math.max(10, backupLoadW)) * 10) / 10;

    let configText = '';
    if (isLithium) {
      if (series === 1) {
        configText = `${parallel} × ${singleVolt}V ${singleAh}Ah Lithium LFP Pack${parallel > 1 ? 's in Parallel' : ''} (${totalInstalledKwh} kWh Bank)`;
      } else {
        configText = `${totalUnits} × ${singleVolt}V ${singleAh}Ah Lithium Modules (${series}S × ${parallel}P = ${systemVoltage}V, ${totalInstalledKwh} kWh Bank)`;
      }
    } else {
      if (series === 1 && parallel === 1) {
        configText = `1 × 12V ${singleAh}Ah ${isTubular ? 'Tall Tubular' : 'Flat Plate'} Battery (12V System)`;
      } else if (parallel === 1) {
        configText = `${series} × 12V ${singleAh}Ah Batteries in Series (${systemVoltage}V System, ${totalInstalledKwh} kWh Bank)`;
      } else {
        configText = `${totalUnits} × 12V ${singleAh}Ah Batteries (${series}S × ${parallel}P Bank, ${systemVoltage}V System, ${totalInstalledKwh} kWh Bank)`;
      }
    }

    const maxDischargeCurrentCapacityA = isLithium ? systemBankAh * 1.0 : Math.round(systemBankAh * 0.25);
    const dischargeCheckOk = contDischargeCurrentA <= maxDischargeCurrentCapacityA;

    return {
      energyCalculationBasis,
      backupLoadW,
      backupEnergyWh,
      backupEnergyKwh,
      requiredBatteryWh,
      requiredBatteryKwh,
      systemVoltage,
      systemBankAh,
      requiredAh,
      maxDischargeCurrentA: contDischargeCurrentA,
      peakDischargeCurrentA,
      batteryType: isLithium ? 'Lithium LFP' : (isTubular ? 'Tall Tubular Lead-Acid' : 'Flat Plate Lead-Acid'),
      selectedBrand: selectedBat ? selectedBat.brand : (isLithium ? 'Lithium LiFePO4' : 'Lead-Acid'),
      selectedModel: selectedBat ? selectedBat.model : `${singleAh}Ah Pack`,
      singleBatteryVolt: singleVolt,
      singleBatteryAh: singleAh,
      singleBatteryKwh: singleKwh,
      capacityRating: isLithium ? '0.5C Continuous / 1.0C Peak' : (isTubular ? 'C10 Solar Rated' : 'C20 Rated'),
      dodPct: Math.round(dod * 100),
      inverterEffPct: Math.round(eff * 100),
      series,
      parallel,
      totalUnits,
      totalInstalledKwh,
      usableKwh,
      actualBackupHours,
      configurationText: configText,
      dischargeCheckOk,
      maxDischargeCurrentCapacityA
    };
  }

  /**
   * Calculate Solar PV Array
   */
  private calculateSolar(opts: {
    systemType: string;
    energyCalculationBasis: string;
    dailyDemandKwh: number;
    monthlyUnits: number;
    dailyUsageKwh: number;
    batteryBackupKwh?: number;
    batteryRechargeKwh?: number;
    daytimeDirectKwh?: number;
    nightBackupKwh?: number;
    peakSunHours: number;
    pvSystemEfficiencyPct: number;
    inverterLossPct: number;
    dcAcCableLossPct: number;
    tempLossPct: number;
    soilingLossPct: number;
    shadingOrientationLossPct: number;
    sanctionedLoadKw: number;
  }): SolarCalculationResult {
    let dailyDemand = Number(opts.dailyDemandKwh);
    if (!dailyDemand || dailyDemand <= 0) {
      if (opts.energyCalculationBasis === 'monthly_units') {
        const units = Number(opts.monthlyUnits) || 300;
        dailyDemand = units / 30;
      } else {
        dailyDemand = Math.max(0.1, Number(opts.dailyUsageKwh) || 10);
      }
    }

    let totalSolarDailyTargetKwh = dailyDemand;
    let daytimeDirectKwh = opts.daytimeDirectKwh;
    let batteryRechargingKwh = opts.batteryRechargeKwh;

    if (opts.systemType === 'off-grid' || opts.systemType === 'hybrid') {
      const chargeEff = (Number(this.db.getParams().batteryChargingEffPct) || 88) / 100;
      // In Off-Grid & Hybrid, total solar PV target = daytime direct consumption + battery night recharge
      const daytimeKwh = opts.daytimeDirectKwh !== undefined && opts.daytimeDirectKwh >= 0
        ? opts.daytimeDirectKwh
        : Math.max(0, dailyDemand - (opts.batteryBackupKwh || 0));

      const nightKwh = opts.nightBackupKwh !== undefined && opts.nightBackupKwh > 0
        ? opts.nightBackupKwh
        : (opts.batteryBackupKwh ? opts.batteryBackupKwh / 1.45 : dailyDemand * 0.65);

      const rechargeKwh = nightKwh / chargeEff;
      daytimeDirectKwh = Math.round(daytimeKwh * 100) / 100;
      batteryRechargingKwh = Math.round(rechargeKwh * 100) / 100;
      totalSolarDailyTargetKwh = Math.round((daytimeKwh + rechargeKwh) * 1000) / 1000;
    }

    const sunHours = Math.max(1, Number(opts.peakSunHours) || 5.0);
    const lossPct = [opts.inverterLossPct, opts.dcAcCableLossPct, opts.tempLossPct, opts.soilingLossPct, opts.shadingOrientationLossPct]
      .map((loss, i) => Math.max(0, Math.min(100, Number(loss) || [4, 2, 7, 4, 3][i])));
    const prEff = lossPct.reduce((eff, loss) => eff * (1 - loss / 100), 1);
    const effectivePrPct = Math.round(prEff * 100);
    const totalLossPct = Math.round((1 - prEff) * 100);

    const requiredSolarKwp = totalSolarDailyTargetKwh / (sunHours * prEff);
    const panelWatts = 550;
    const sanctionedCapKwp = opts.systemType === 'off-grid' || !(Number(opts.sanctionedLoadKw) > 0) ? requiredSolarKwp : Number(opts.sanctionedLoadKw);
    const panelCount = Math.max(1, Math.ceil((Math.min(requiredSolarKwp, sanctionedCapKwp) * 1000) / panelWatts));
    const actualArrayKwp = Math.round(((panelCount * panelWatts) / 1000) * 100) / 100;

    const estDailyGenKwh = Math.round((actualArrayKwp * sunHours * prEff) * 1000) / 1000;
    const estMonthlyGenUnits = Math.round(estDailyGenKwh * 30);
    const estAnnualGenUnits = Math.round(estDailyGenKwh * 365);
    const roofAreaSqFt = Math.round(actualArrayKwp * 100);

    const sLoadKw = Number(opts.sanctionedLoadKw) || 3;
    const maxPermissibleDcKwp = sLoadKw;
    const exceedsSanctioned = requiredSolarKwp > maxPermissibleDcKwp;
    const permissibleSolarKwp = Math.min(actualArrayKwp, maxPermissibleDcKwp);
    const permissiblePanelCount = Math.floor((permissibleSolarKwp * 1000) / panelWatts);
    const permissibleArrayKwp = Math.round(((permissiblePanelCount * panelWatts) / 1000) * 100) / 100;

    return {
      dailyDemandKwh: Math.round(dailyDemand * 1000) / 1000,
      monthlyUnits: Math.round(dailyDemand * 30),
      requiredSolarKwp: Math.round(requiredSolarKwp * 100) / 100,
      actualArrayKwp,
      recommendedKwp: actualArrayKwp,
      permissibleArrayKwp,
      exceedsSanctionedLoad: exceedsSanctioned,
      sanctionedLoadKw: sLoadKw,
      peakSunHours: sunHours,
      effectivePrPct,
      totalLossPct,
      panelWatts,
      panelCount,
      estDailyGenKwh,
      estMonthlyGenUnits,
      estAnnualGenUnits,
      roofAreaSqFt,
      daytimeDirectKwh,
      batteryRechargingKwh,
      lossBreakdown: {
        inverterLossPct: lossPct[0],
        dcAcCableLossPct: lossPct[1],
        tempLossPct: lossPct[2],
        soilingLossPct: lossPct[3],
        shadingOrientationLossPct: lossPct[4]
      }
    };
  }

  /**
   * Multi-DISCOM Tariff & Solar Investment Payback
   */
  calculateTariffAndPayback(opts: {
    monthlyUnits: number;
    capitalSpend: number;
    sanctionedLoadKw: number;
    annualInterestRate: number;
    discomId: string;
  }): TariffAndPaybackResult {
    const u = Math.max(0, Number(opts.monthlyUnits) || 0);
    const spend = Math.max(0, Number(opts.capitalSpend) || 0);
    const loadKw = Math.max(0.5, Number(opts.sanctionedLoadKw) || 1);
    const interestRate = Math.max(0, Number(opts.annualInterestRate) || 0);

    const tariff = this.db.getTariffSchedule(opts.discomId || 'odisha_oerc');

    let remainingUnits = u;
    let baseEnergyCharge = 0;
    const slabsBreakdown: any[] = [];

    for (const slab of tariff.slabs) {
      if (remainingUnits <= 0) break;
      const slabCapacity = slab.max === Infinity ? remainingUnits : Math.max(0, slab.max - slab.min);
      const billableInSlab = Math.min(remainingUnits, slabCapacity);
      const amount = billableInSlab * slab.rate;
      baseEnergyCharge += amount;
      remainingUnits -= billableInSlab;
      slabsBreakdown.push({
        name: slab.name,
        units: Math.round(billableInSlab * 10) / 10,
        rate: slab.rate,
        amount: Math.round(amount * 100) / 100
      });
    }

    const fixedCharge = loadKw * (tariff.fixedChargePerKw || 20);
    const meterRent = tariff.meterRent || 10;
    const dutyRate = (tariff.electricityDutyPct || 4) / 100;
    const electricityDuty = baseEnergyCharge * dutyRate;
    const totalMonthlyBill = baseEnergyCharge + fixedCharge + meterRent + electricityDuty;

    const monthlySavings = baseEnergyCharge + electricityDuty;
    const annualSavings = monthlySavings * 12;

    let totalMonths = 0;
    let isRecoverable = true;
    let recoveryError = '';

    if (spend <= 0) {
      totalMonths = 0;
    } else if (monthlySavings <= 0) {
      isRecoverable = false;
      recoveryError = 'Monthly energy savings is ₹0. Cannot calculate recovery timeline.';
    } else if (interestRate === 0) {
      totalMonths = spend / monthlySavings;
    } else {
      const monthlyInterestRate = (interestRate / 100) / 12;
      const initialMonthlyInterest = spend * monthlyInterestRate;

      if (monthlySavings <= initialMonthlyInterest) {
        isRecoverable = false;
        recoveryError = `Investment cannot be recovered with this savings rate. Initial monthly interest (₹${Math.round(initialMonthlyInterest).toLocaleString('en-IN')}) exceeds monthly energy savings.`;
      } else {
        let remainingBalance = spend;
        let monthsCount = 0;
        const MAX_MONTHS = 600;

        while (remainingBalance > 0 && monthsCount < MAX_MONTHS) {
          const interest = remainingBalance * monthlyInterestRate;
          remainingBalance = remainingBalance + interest - monthlySavings;
          monthsCount++;
          if (remainingBalance < 0) remainingBalance = 0;
        }

        if (monthsCount >= MAX_MONTHS) {
          isRecoverable = false;
          recoveryError = 'Payback timeline exceeds 50 years.';
        } else {
          totalMonths = monthsCount;
        }
      }
    }

    const yrs = Math.floor(totalMonths / 12);
    const mos = Math.round(totalMonths % 12);
    let recoveryPeriodText = '';
    if (yrs === 0) recoveryPeriodText = `${mos} Months`;
    else if (mos === 0) recoveryPeriodText = `${yrs} Years`;
    else recoveryPeriodText = `${yrs} Yrs ${mos} Mo`;

    const annualRoiPercent = spend > 0 ? Math.round(((annualSavings / spend) * 100) * 10) / 10 : 0;

    return {
      isRecoverable,
      recoveryError,
      recoveryPeriodText,
      totalMonths,
      monthlySavings,
      annualSavings,
      totalMonthlyBill,
      baseEnergyCharge,
      fixedCharge,
      meterRent,
      electricityDuty,
      annualRoiPercent,
      sanctionedLoadKw: loadKw,
      slabs: slabsBreakdown
    };
  }

  // Mutator actions
  setSystemType(type: SystemType) {
    this.systemType.set(type);
    if (type === 'off-grid' || type === 'without-solar') {
      this.energyCalculationBasis.set('backup_duration');
    } else if (this.energyCalculationBasis() === 'backup_duration') {
      this.energyCalculationBasis.set('monthly_units');
    }
  }

  setPhase(phase: SupplyPhase) {
    this.connectionPhase.set(phase);
  }

  setSanctionedLoad(kw: number) {
    this.sanctionedLoadKw.set(Number(kw) || 3);
  }

  setBatteryType(chem: BatteryChemistry) {
    this.selectedBatteryType.set(chem);
  }

  setBackupHours(hrs: number) {
    this.backupHours.set(Number(hrs) || 4);
  }

  setEnergyBasis(basis: SizingBasis) {
    this.energyCalculationBasis.set(basis);
  }

  setMonthlyUnits(units: number) {
    this.monthlyUnits.set(Math.max(0, Number(units) || 0));
  }

  setDiscom(discomId: string) {
    this.discomId.set(discomId);
  }

  setRecoverySpend(spend: number) {
    this.recoverySpend.set(Number(spend) || 150000);
  }

  setFinancingType(finType: string) {
    this.financingType.set(finType);
  }

  setCustomInterest(interest: number) {
    this.customInterest.set(Number(interest) || 0);
  }

  applyEstimatedCostToRecovery() {
    const cost = this.estimatedSystemCost();
    if (cost > 0) {
      this.recoverySpend.set(cost);
    }
  }

  toggleCostRecovery(enabled: boolean) {
    this.enableCostRecovery.set(enabled);
    if (enabled && this.recoverySpend() === 150000) {
      const est = this.estimatedSystemCost();
      if (est > 0) {
        this.recoverySpend.set(est);
      }
    }
  }

  // Actions for single-phase & load validation buttons
  switchToThreePhase() {
    this.connectionPhase.set('3-Phase');
  }

  capToSinglePhaseLimit() {
    this.sanctionedLoadKw.set(5);
  }

  enhanceSanctionedLoad(targetKw: number) {
    const kw = Math.max(1, Number(targetKw) || 5);
    this.sanctionedLoadKw.set(kw);
    if (kw > 5) {
      this.connectionPhase.set('3-Phase');
    }
  }

  updateAppliance(app: ApplianceItem) {
    this.appliances.update(list => list.map(a => a.id === app.id ? { ...app } : a));
  }

  addAppliance(app: ApplianceItem) {
    this.appliances.update(list => [...list, app]);
  }

  resetAppliances() {
    this.appliances.set(JSON.parse(JSON.stringify(this.db.COMMON_APPLIANCES)));
    this.acConfig.set({ ton: '1.5', acType: 'inverter', actualWatts: 0 });
    this.pumpConfig.set({ pumpHp: '1' });
  }

  resetAll() {
    this.systemType.set('on-grid');
    this.connectionPhase.set('1-Phase');
    this.sanctionedLoadKw.set(3);
    this.selectedBatteryType.set('lithium');
    this.backupHours.set(4);
    this.dayBackupHours.set(3);
    this.nightBackupHours.set(8);
    this.energyCalculationBasis.set('monthly_units');
    this.monthlyUnits.set(300);
    this.enableCostRecovery.set(false);
    this.discomId.set('odisha_oerc');
    this.recoverySpend.set(150000);
    this.financingType.set('0');
    this.customInterest.set(0);
    this.resetAppliances();
  }
}
