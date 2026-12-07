export type SystemType = 'on-grid' | 'off-grid' | 'hybrid' | 'without-solar';

export type SupplyPhase = '1-Phase' | '3-Phase';

export type BatteryChemistry = 'lithium' | 'tubular' | 'flat-plate';

export type SizingBasis = 'monthly_units' | 'appliance_load' | 'backup_duration';

export interface ApplianceItem {
  id: string;
  name: string;
  watts: number;
  defaultQty: number;
  initialQty?: number;
  qty?: number;
  defaultHours: number;
  hours?: number;
  icon?: string;
  checked: boolean;
  isBackup?: boolean;
  backupQty?: number;
  backupHours?: number;
  dayBackupHours?: number;
  nightBackupHours?: number;
  isHeavy?: boolean;
  loadType?: 'normal' | 'motor'; // 'normal' (1.25x factor) or 'motor' (2.5x factor)
  ratedWatts?: number;
  acTon?: string;
  acType?: 'inverter' | 'non-inverter';
  acActualWatts?: number;
  pumpHp?: string;
  isCalculated?: boolean;
  calcParams?: Record<string, any>;
  calcResult?: Record<string, any>;
}

export interface InverterProduct {
  id: string;
  brand: string;
  model: string;
  type: string;
  kVA: number;
  kW: number;
  phase: string;
  batteryVoltage: number;
  continuousOutput: number;
  surgeOutput?: number;
  surgeDuration?: number;
  maxPvInput?: number;
  mpptVoltageRange?: string;
  maxPvCurrent?: number;
  maxBatteryDischargeCurrent?: number;
  approxPrice?: number;
  active?: boolean;
  ipRating?: string;
  warranty?: number;
  notes?: string;
}

export interface BatteryProduct {
  id: string;
  brand: string;
  model: string;
  type: string;
  chemistry?: string;
  voltage: number;
  ah: number;
  kWh?: number;
  active?: boolean;
  approxPrice?: number;
  cRating?: string;
  maxContinuousDischargeA?: number;
  peakDischargeA?: number;
  cycleLife?: number;
  dodPct?: number;
}

export interface SystemValidation {
  connectionPhase: SupplyPhase;
  isSinglePhase: boolean;
  sanctionedLoadKw: number;
  requiredKw: number;
  effectiveSolarKw: number;
  maxAllowedSinglePhaseKw: number;
  exceedsSinglePhase: boolean;
  exceedsSanctionedLoad: boolean;
  status: 'OK' | 'ERROR_SINGLE_PHASE_EXCEEDED' | 'WARN_SANCTIONED_LOAD_EXCEEDED';
  title: string;
  message: string;
  suggestion: string;
  actionType: 'NONE' | 'SWITCH_TO_3PHASE_OR_REDUCE' | 'ENHANCE_SANCTIONED_LOAD';
}

export interface InverterSelectionResult {
  matched: boolean;
  cappedSinglePhase: boolean;
  requestedKw?: number;
  brand: string;
  model: string;
  kVA: number;
  kW: number;
  phase: string;
  batteryVoltage: number;
  continuousOutput: number;
  surgeOutput?: number;
  surgeDuration?: number;
  maxPvInput?: number;
  mpptVoltageRange?: string;
  maxPvCurrent?: number;
  maxBatteryDischargeCurrent?: number;
  ipRating?: string;
  warranty?: number;
  notes?: string;
  powerFactor?: number;
  continuousRunningW?: number;
  inductiveSurgeW?: number;
  startingInrushNote?: string;
  mpptSolarChargerAmps?: number;
  gridChargerAmps?: number;
}

export interface BatterySelectionResult {
  energyCalculationBasis: string;
  backupLoadW: number;
  backupEnergyWh: number;
  backupEnergyKwh: number;
  requiredBatteryWh: number;
  requiredBatteryKwh: number;
  systemVoltage: number;
  systemBankAh: number;
  requiredAh: number;
  maxDischargeCurrentA: number;
  peakDischargeCurrentA: number;
  batteryType: string;
  selectedBrand: string;
  selectedModel: string;
  singleBatteryVolt: number;
  singleBatteryAh: number;
  singleBatteryKwh: number;
  capacityRating: string;
  dodPct: number;
  inverterEffPct: number;
  series: number;
  parallel: number;
  totalUnits: number;
  totalInstalledKwh: number;
  usableKwh: number;
  actualBackupHours: number;
  configurationText: string;
  dischargeCheckOk: boolean;
  maxDischargeCurrentCapacityA: number;
  isZeroLoad?: boolean;
  lithiumBmsWarning?: string;
}

export interface SolarCalculationResult {
  dailyDemandKwh: number;
  monthlyUnits: number;
  requiredSolarKwp: number;
  actualArrayKwp: number;
  recommendedKwp: number;
  permissibleArrayKwp: number;
  exceedsSanctionedLoad: boolean;
  sanctionedLoadKw: number;
  peakSunHours: number;
  effectivePrPct: number;
  totalLossPct: number;
  panelWatts: number;
  panelCount: number;
  estDailyGenKwh: number;
  estMonthlyGenUnits: number;
  estAnnualGenUnits: number;
  roofAreaSqFt: number;
  seriesModules?: number;
  parallelStrings?: number;
  stringConfigText?: string;
  stringVmp?: number;
  stringVoc?: number;
  stringImp?: number;
  daytimeDirectKwh?: number;
  batteryRechargingKwh?: number;
  lossBreakdown: {
    inverterLossPct: number;
    dcAcCableLossPct: number;
    tempLossPct: number;
    soilingLossPct: number;
    shadingOrientationLossPct: number;
  };
}

export interface TariffSlabBreakdown {
  name: string;
  units: number;
  rate: number;
  amount: number;
}

export interface TariffAndPaybackResult {
  isRecoverable: boolean;
  recoveryError?: string;
  recoveryPeriodText: string;
  totalMonths: number;
  monthlySavings: number;
  annualSavings: number;
  totalMonthlyBill: number;
  baseEnergyCharge: number;
  fixedCharge: number;
  meterRent: number;
  electricityDuty: number;
  annualRoiPercent: number;
  sanctionedLoadKw: number;
  slabs: TariffSlabBreakdown[];
}

export interface BosChecklistResult {
  dcdb: {
    title: string;
    spdRating: string;
    fuseRating: string;
    inputs: number;
    description: string;
  };
  acdb: {
    title: string;
    mcbRating: string;
    spdRating: string;
    poles: string;
    description: string;
  };
  cables: {
    solarDc: string;
    batteryDc?: string;
    acOutput: string;
  };
  earthing: {
    pitsCount: number;
    electrodeSpec: string;
    resistance: string;
    lightningArrester: string;
  };
}

export interface BldcOptimizationTip {
  isApplicable: boolean;
  fanCount: number;
  currentFanLoadW: number;
  currentDailyUnits: number;
  bldcDailyUnits: number;
  savingsDailyUnits: number;
  savingsMonthlyUnits: number;
  savingsMonthlyCost?: number;
  costReductionPct: number;
  downsizedInverterKva: number;
  downsizedSolarKwp: number;
  downsizedBatteryKwh: number;
  tipSummary: string;
}

export interface OperatingAdvisory {
  isApplicable: boolean;
  title: string;
  message: string;
  pumpTip?: string;
  hasPumpOrMotor: boolean;
}

export interface BatteryReserveAdvisory {
  isApplicable: boolean;
  title: string;
  message: string;
  morningReservePct: number;
  estimatedReserveKwh: number;
  nightDischargeKwh?: number;
  odiaMessage?: string;
  upgradeText?: string;
}

export interface SystemCostEstimation {
  solarCost: number;
  inverterCost: number;
  batteryCost: number;
  bosCost: number;
  totalCost: number;
}

export interface SizingCalculationDetail {
  // System Type & Energy inputs
  systemType: SystemType;
  eDayKwh: number;
  eNightKwh: number;
  eBackupKwh: number;
  eTotalKwh: number;
  
  // 1. Battery Specification Calculations
  batteryFormulaTitle: string;
  batteryFormulaDesc: string;
  batteryCalculationStep: string;
  
  // Li Specs (DOD = 0.9, Volt = 51.2)
  dodLi: number;
  voltLi: number;
  bCapacityLiKwh: number; // Etotal / (0.9 * DOD)
  bSizeLiAh: number; // (Bcapacity * 1000) / Volt
  recommendedLiPack: string;
  recommendedLiAh: number;
  
  // Tubular Specs (DOD = 0.6, Volt = 48)
  dodTubular: number;
  voltTubular: number;
  bCapacityTubularKwh: number; // Etotal / (0.9 * DOD)
  bSizeTubularAh: number; // (Bcapacity * 1000) / Volt
  recommendedTubularBank: string;
  recommendedTubularAh: number;
  recommendedTubularUnits: number;

  // 2. Inverter Specification Calculations
  normalWatts: number;
  motorWatts: number;
  loadWatts: number; // (Normal_Watt * 1.25) + (Motor_Watt * 2.5)
  loadKw: number; // Load_Watt / 1000
  
  monthlyUnits: number;
  solarKw: number; // Monthly_Units / 120
  
  invKw: number; // Ongrid: Solar_kW; Without Solar: Load_kW; Offgrid & Hybrid: Higher of (Load_kW or Solar_kW)
  invKva: number; // Inv_kW / 0.8
  inverterFormulaTitle: string;
  inverterFormulaDesc: string;
  inverterCalculationStep: string;
  
  systemDcVoltage: number; // Inv <= 1.5 kVA: 12V | 2 - 3 kVA: 24V | 3 - 6 kVA: 48V
  voltageRuleDesc: string;
  
  recommendedInverterKva: number;
  recommendedInverterKw: number;
  recommendedInverterDesc: string;
}

export interface FullSizingResult {
  systemType: SystemType;
  systemLabel: string;
  inverterCategory: string;
  connectionPhase: SupplyPhase;
  sanctionedLoadKw: number;
  connectedLoadW: number;
  backupLoadW: number;
  backupHours: number;
  requestedBackupHours: number;
  energyCalculationBasis: SizingBasis;
  dailyEnergyWh: number;
  dailyEnergyKwh: number;
  dailyDemandKwh: number;
  backupEnergyWh: number;
  backupEnergyKwh: number;
  totalApplianceDailyWh: number;
  backupApplianceDailyWh: number;
  targetBackupEnergyWh: number;
  safetyMarginPct: number;
  requiredContinuousW: number;
  requiredPeakSurgeW: number;
  validation: SystemValidation;
  inverter: InverterSelectionResult;
  battery: BatterySelectionResult | null;
  batteryLithium: BatterySelectionResult | null;
  batteryTubular: BatterySelectionResult | null;
  batteryFlatPlate: BatterySelectionResult | null;
  solar: SolarCalculationResult | null;
  warnings: string[];
  estimatedDailyKwh: number;
  dayBackupHours?: number;
  nightBackupHours?: number;
  dayBackupLoadW?: number;
  nightBackupLoadW?: number;
  dayBackupEnergyWh?: number;
  nightBackupEnergyWh?: number;
  isSolarWithBattery?: boolean;
  bosChecklist?: BosChecklistResult;
  bldcTip?: BldcOptimizationTip;
  operatingAdvisory?: OperatingAdvisory;
  batteryReserveAdvisory?: BatteryReserveAdvisory;
  costEstimation?: SystemCostEstimation;
  calculationDetail: SizingCalculationDetail;
}
