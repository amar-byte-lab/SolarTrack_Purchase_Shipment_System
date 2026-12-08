export type SystemType = 'on_grid' | 'hybrid' | 'off_grid';
export type SizingMode = 'by_capacity' | 'by_load';
export type MountingType = 'rcc_roof' | 'tin_shed' | 'ground_mount';
export type BessChemistry = 'lfp' | 'lead_acid';
export type GridVoltageMode = 'auto' | '1ph_230v' | '3ph_415v' | 'ht_11kv' | 'ht_33kv';

export interface LocationPreset {
  key: string;
  name: string;
  lat: number;
  lon: number;
  alt: number;
  t_min: number;
  t_max: number;
}

export interface ModulePreset {
  key: string;
  name: string;
  p_mp: number;
  v_mp: number;
  i_mp: number;
  v_oc: number;
  i_sc: number;
  temp_coeff_voc: number;
  temp_coeff_pmax: number;
  area_m2: number;
}

export interface PvlibPresetsResponse {
  locations: LocationPreset[];
  modules: ModulePreset[];
}

export interface SizingRequestPayload {
  system_type: SystemType;
  sizing_mode: SizingMode;
  target_capacity_kw: number;
  daily_load_kwh: number;
  peak_load_kw: number;
  night_backup_share_pct: number;
  location_key: string;
  latitude: number | null;
  longitude: number | null;
  altitude_m: number | null;
  tilt_deg: number | null;
  azimuth_deg: number;
  mounting_type: MountingType;
  use_pvgis: boolean;
  module_preset: string;
  custom_module_wp: number | null;
  include_bess_for_ongrid: boolean;
  bess_chemistry: BessChemistry;
  autonomy_days: number;
  backup_hours: number;
  dc_string_length_m: number;
  dc_main_length_m: number;
  ac_cable_length_m: number;
  battery_cable_length_m: number;
  grid_voltage_mode: GridVoltageMode;
  min_ambient_temp_c: number | null;
  max_ambient_temp_c: number | null;
}

export interface CableSizingItem {
  circuit: string;
  cable_type: string;
  runs: string;
  size_mm2: number;
  material: string;
  design_current_a: number;
  total_ampacity_a: number;
  voltage_drop_v: number;
  voltage_drop_pct: number;
  standard: string;
}

export interface ProtectionDeviceItem {
  item: string;
  spec: string;
}

export interface MonthlyGenerationItem {
  month: string;
  kwh: number;
}

export interface SizingResponse {
  success: boolean;
  summary: {
    system_type: SystemType;
    location_name: string;
    latitude: number;
    longitude: number;
    tilt_deg: number;
    azimuth_deg: number;
    irradiance_source: string;
    recommended_dc_kwp: number;
    recommended_ac_kw: number;
    dc_ac_ratio: number;
    grid_interface: string;
    specific_yield_kwh_kwp_yr: number;
    daily_avg_generation_kwh: number;
    annual_generation_kwh: number;
    performance_ratio_pct: number;
    cuf_pct: number;
    required_area_sqft: number;
    co2_offset_tonnes_yr: number;
  };
  pv_array: {
    module_name: string;
    module_wp: number;
    total_modules: number;
    modules_per_string: number;
    total_strings: number;
    string_voc_stc_v: number;
    string_voc_cold_v: number;
    string_vmp_stc_v: number;
    string_vmp_hot_v: number;
    inverter_max_dc_v: number;
    inverter_mppt_window_v: string;
    voc_safety_ok: boolean;
    mppt_window_ok: boolean;
  };
  inverter: {
    topology_label: string;
    count: number;
    unit_rating_kw: number;
    total_ac_kw: number;
    mppts_per_unit: number;
    phase: string;
    transformer_note: string;
  };
  bess: {
    required: boolean;
    reason: string;
    chemistry: string;
    dod_pct: number;
    system_voltage_v: number;
    usable_kwh: number;
    recommended_gross_kwh: number;
    installed_kwh: number;
    total_ah_at_bus_v: number;
    configuration: string;
    max_discharge_current_a: number;
    c_rate: string;
    bms_pcs_note: string;
  };
  cables: CableSizingItem[];
  earthing_and_protection: {
    standard: string;
    total_earth_pits: number;
    dc_earth_pits: number;
    ac_earth_pits: number;
    la_earth_pits: number;
    transformer_earth_pits: number;
    electrode_spec: string;
    dc_earthing_conductor: string;
    ac_earthing_conductor: string;
    la_down_conductor: string;
    lightning_protection: string;
    target_earth_resistance_ohm: string;
    protection_devices: ProtectionDeviceItem[];
  };
  monthly_generation: MonthlyGenerationItem[];
}
