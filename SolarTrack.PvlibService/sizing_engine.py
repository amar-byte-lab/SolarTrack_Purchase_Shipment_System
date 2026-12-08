"""
SolarTrack PV Engineering & Sizing Engine powered by pvlib-python.
Supports 1 kW to 1 MW (1000 kW) across On-Grid, Hybrid, and Off-Grid topologies,
following Indian Standards (IS 3043, IS 694/1554/7098, CEA) & IEC (60364, 62305, 62930).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Dict, List, Literal, Optional, Tuple

import numpy as np
import pandas as pd
import pvlib
from pvlib.irradiance import get_total_irradiance
from pvlib.location import Location
from pvlib.pvsystem import pvwatts_dc, pvwatts_losses
from pvlib.temperature import TEMPERATURE_MODEL_PARAMETERS, sapm_cell
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Indian City Presets (Latitude, Longitude, Altitude_m, MinAmbientC, MaxAmbientC)
# ---------------------------------------------------------------------------
INDIAN_LOCATIONS: Dict[str, Dict[str, Any]] = {
    "bhubaneswar": {"name": "Bhubaneswar, Odisha", "lat": 20.2961, "lon": 85.8245, "alt": 45, "t_min": 12.0, "t_max": 43.0},
    "cuttack": {"name": "Cuttack, Odisha", "lat": 20.4625, "lon": 85.8830, "alt": 36, "t_min": 12.0, "t_max": 43.0},
    "rourkela": {"name": "Rourkela, Odisha", "lat": 22.2604, "lon": 84.8536, "alt": 219, "t_min": 9.0, "t_max": 44.0},
    "sambalpur": {"name": "Sambalpur, Odisha", "lat": 21.4669, "lon": 83.9812, "alt": 150, "t_min": 10.0, "t_max": 45.0},
    "berhampur": {"name": "Berhampur, Odisha", "lat": 19.3150, "lon": 84.7941, "alt": 27, "t_min": 14.0, "t_max": 41.0},
    "new_delhi": {"name": "New Delhi", "lat": 28.6139, "lon": 77.2090, "alt": 216, "t_min": 4.0, "t_max": 45.0},
    "mumbai": {"name": "Mumbai, Maharashtra", "lat": 19.0760, "lon": 72.8777, "alt": 14, "t_min": 15.0, "t_max": 38.0},
    "bengaluru": {"name": "Bengaluru, Karnataka", "lat": 12.9716, "lon": 77.5946, "alt": 920, "t_min": 13.0, "t_max": 36.0},
    "chennai": {"name": "Chennai, Tamil Nadu", "lat": 13.0827, "lon": 80.2707, "alt": 6, "t_min": 18.0, "t_max": 41.0},
    "hyderabad": {"name": "Hyderabad, Telangana", "lat": 17.3850, "lon": 78.4867, "alt": 542, "t_min": 12.0, "t_max": 42.0},
    "kolkata": {"name": "Kolkata, West Bengal", "lat": 22.5726, "lon": 88.3639, "alt": 9, "t_min": 11.0, "t_max": 40.0},
    "ahmedabad": {"name": "Ahmedabad, Gujarat", "lat": 23.0225, "lon": 72.5714, "alt": 53, "t_min": 10.0, "t_max": 45.0},
    "jaipur": {"name": "Jaipur, Rajasthan", "lat": 26.9124, "lon": 75.7873, "alt": 431, "t_min": 6.0, "t_max": 45.0},
    "pune": {"name": "Pune, Maharashtra", "lat": 18.5204, "lon": 73.8567, "alt": 560, "t_min": 10.0, "t_max": 40.0},
    "lucknow": {"name": "Lucknow, Uttar Pradesh", "lat": 26.8467, "lon": 80.9462, "alt": 123, "t_min": 5.0, "t_max": 44.0},
}

# Standard PV Module Library (Indian market Mono-PERC & TOPCon)
MODULE_PRESETS: Dict[str, Dict[str, Any]] = {
    "topcon_580": {
        "name": "580 Wp N-Type TOPCon Bifacial (144 Half-Cut)",
        "p_mp": 580.0, "v_mp": 43.2, "i_mp": 13.43, "v_oc": 51.6, "i_sc": 14.18,
        "temp_coeff_voc": -0.25, "temp_coeff_pmax": -0.30, "area_m2": 2.58,
    },
    "perc_550": {
        "name": "550 Wp Mono-PERC Half-Cut (144 Cells)",
        "p_mp": 550.0, "v_mp": 41.95, "i_mp": 13.11, "v_oc": 49.80, "i_sc": 13.98,
        "temp_coeff_voc": -0.27, "temp_coeff_pmax": -0.35, "area_m2": 2.58,
    },
    "perc_545": {
        "name": "545 Wp Mono-PERC Half-Cut (144 Cells)",
        "p_mp": 545.0, "v_mp": 41.80, "i_mp": 13.04, "v_oc": 49.65, "i_sc": 13.92,
        "temp_coeff_voc": -0.27, "temp_coeff_pmax": -0.35, "area_m2": 2.58,
    },
    "perc_450": {
        "name": "450 Wp Mono-PERC (120 Half-Cut)",
        "p_mp": 450.0, "v_mp": 34.60, "i_mp": 13.01, "v_oc": 41.20, "i_sc": 13.85,
        "temp_coeff_voc": -0.28, "temp_coeff_pmax": -0.36, "area_m2": 2.16,
    },
}

# Standard metric cable cross-sections (mm^2) & base ampacity in air/conduit at 40C ambient (IS 1554 / IS 7098 / IEC 60364)
# (size_mm2, cu_ampacity_A, al_ampacity_A)
STANDARD_CABLE_TABLE: List[Tuple[float, float, float]] = [
    (1.5, 17.5, 0.0),
    (2.5, 24.0, 0.0),
    (4.0, 32.0, 0.0),
    (6.0, 41.0, 0.0),
    (10.0, 57.0, 44.0),
    (16.0, 76.0, 59.0),
    (25.0, 101.0, 78.0),
    (35.0, 125.0, 96.0),
    (50.0, 151.0, 117.0),
    (70.0, 192.0, 150.0),
    (95.0, 232.0, 182.0),
    (120.0, 269.0, 211.0),
    (150.0, 309.0, 242.0),
    (185.0, 353.0, 277.0),
    (240.0, 415.0, 326.0),
    (300.0, 477.0, 375.0),
    (400.0, 560.0, 440.0),
]

STANDARD_INVERTER_RATINGS_KW: List[float] = [
    1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 110, 125, 150, 200, 250, 320, 350, 500
]

# Monthly clearness / aerosol & cloud attenuation factors for India (calibrated -17% vs ideal ClearSky)
INDIA_MONTHLY_CLEARNESS = {
    1: 0.70, 2: 0.72, 3: 0.73, 4: 0.71, 5: 0.69, 6: 0.56,
    7: 0.46, 8: 0.48, 9: 0.56, 10: 0.66, 11: 0.69, 12: 0.70,
}


# ---------------------------------------------------------------------------
# Request / Response Models
# ---------------------------------------------------------------------------
class SizingRequest(BaseModel):
    system_type: Literal["on_grid", "hybrid", "off_grid"] = "on_grid"
    sizing_mode: Literal["by_capacity", "by_load"] = "by_capacity"

    # Capacity or Load inputs (1 kW to 1000 kW)
    target_capacity_kw: float = Field(default=10.0, ge=1.0, le=1000.0)
    daily_load_kwh: float = Field(default=30.0, ge=1.0, le=6000.0)
    peak_load_kw: float = Field(default=6.0, ge=0.5, le=1200.0)
    night_backup_share_pct: float = Field(default=40.0, ge=0.0, le=100.0)

    # Location & Array Geometry
    location_key: str = "bhubaneswar"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    altitude_m: Optional[float] = None
    tilt_deg: Optional[float] = None
    azimuth_deg: float = Field(default=180.0, ge=0.0, le=360.0)  # pvlib: 180 = True South
    mounting_type: Literal["rcc_roof", "tin_shed", "ground_mount"] = "rcc_roof"
    use_pvgis: bool = False  # Live PVGIS fetch optional (fast & deterministic fallback included)

    # Module selection
    module_preset: str = "topcon_580"
    custom_module_wp: Optional[float] = None

    # BESS options
    include_bess_for_ongrid: bool = False
    bess_chemistry: Literal["lfp", "lead_acid"] = "lfp"
    autonomy_days: float = Field(default=1.0, ge=0.25, le=5.0)
    backup_hours: float = Field(default=6.0, ge=1.0, le=48.0)

    # Cable run lengths (meters, one-way)
    dc_string_length_m: float = Field(default=25.0, ge=2.0, le=500.0)
    dc_main_length_m: float = Field(default=20.0, ge=2.0, le=500.0)
    ac_cable_length_m: float = Field(default=30.0, ge=2.0, le=1000.0)
    battery_cable_length_m: float = Field(default=4.0, ge=1.0, le=50.0)

    # Grid evacuation & temperature limits
    grid_voltage_mode: Literal["auto", "1ph_230v", "3ph_415v", "ht_11kv", "ht_33kv"] = "auto"
    min_ambient_temp_c: Optional[float] = None
    max_ambient_temp_c: Optional[float] = None


# ---------------------------------------------------------------------------
# Engineering Helpers
# ---------------------------------------------------------------------------
def _select_cable(
    design_current_a: float,
    voltage_v: float,
    length_m: float,
    material: Literal["Cu", "Al"],
    is_three_phase: bool,
    max_vdrop_pct: float,
    min_size_mm2: float = 4.0,
    power_factor: float = 0.95,
) -> Dict[str, Any]:
    """
    Select metric cable cross-section and number of parallel runs per IS 1554 / IS 7098 / IEC 60364.
    Checks both thermal ampacity (with 0.85 grouping/ambient derating) and voltage drop %.
    """
    rho = 0.0178 if material == "Cu" else 0.0282  # Ohm*mm^2/m at ~70C operating temp
    derate = 0.85

    candidates = [row for row in STANDARD_CABLE_TABLE if row[0] >= min_size_mm2]
    if material == "Al":
        candidates = [row for row in candidates if row[2] > 0]

    for runs in range(1, 13):
        current_per_run = design_current_a / runs
        for size_mm2, cu_amp, al_amp in candidates:
            base_amp = cu_amp if material == "Cu" else al_amp
            derated_amp = base_amp * derate
            if derated_amp < current_per_run:
                continue

            if is_three_phase:
                v_drop = (math.sqrt(3) * length_m * current_per_run * rho * power_factor) / size_mm2
            else:
                v_drop = (2.0 * length_m * current_per_run * rho) / size_mm2

            v_drop_pct = (v_drop / max(voltage_v, 1.0)) * 100.0
            if v_drop_pct <= max_vdrop_pct:
                return {
                    "size_mm2": size_mm2,
                    "runs": runs,
                    "material": material,
                    "design_current_a": round(design_current_a, 1),
                    "total_ampacity_a": round(derated_amp * runs, 1),
                    "voltage_drop_v": round(v_drop, 2),
                    "voltage_drop_pct": round(v_drop_pct, 2),
                }

    # Fallback max available
    max_size, cu_amp, al_amp = candidates[-1]
    base_amp = cu_amp if material == "Cu" else al_amp
    runs = max(1, math.ceil(design_current_a / (base_amp * derate)))
    current_per_run = design_current_a / runs
    v_drop = ((math.sqrt(3) if is_three_phase else 2.0) * length_m * current_per_run * rho) / max_size
    return {
        "size_mm2": max_size,
        "runs": runs,
        "material": material,
        "design_current_a": round(design_current_a, 1),
        "total_ampacity_a": round(base_amp * derate * runs, 1),
        "voltage_drop_v": round(v_drop, 2),
        "voltage_drop_pct": round((v_drop / max(voltage_v, 1.0)) * 100.0, 2),
    }


def _next_standard_breaker(current_a: float) -> int:
    std_ratings = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500]
    for r in std_ratings:
        if r >= current_a:
            return r
    return int(math.ceil(current_a / 100.0) * 100)


def _select_inverter_fleet(target_ac_kw: float, system_type: str, is_three_phase: bool) -> Dict[str, Any]:
    """Select realistic single or multi-inverter configuration from 1 kW up to 1 MW."""
    if not is_three_phase and target_ac_kw <= 10.0:
        rated = min((r for r in [1, 2, 3, 4, 5, 6, 8, 10] if r >= target_ac_kw * 0.92), default=10.0)
        mppt_min = 60 if rated <= 3 else (90 if rated <= 6 else 180)
        return {
            "count": 1,
            "unit_kw": rated,
            "total_ac_kw": rated,
            "max_dc_v": 600 if rated <= 6 else 1000,
            "mppt_min_v": mppt_min,
            "mppt_max_v": 520 if rated <= 6 else 850,
            "mppts_per_unit": 1 if rated <= 3 else 2,
            "strings_per_mppt": 1 if rated <= 5 else 2,
            "topology_label": "Single-Phase String/Hybrid Inverter (230V AC)" if system_type != "off_grid" else "Single-Phase Off-Grid MPPT Inverter (230V AC)",
        }

    if target_ac_kw <= 125.0:
        rated = min((r for r in [8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 110, 125] if r >= target_ac_kw * 0.90), default=125.0)
        mppts = 2 if rated <= 25 else (4 if rated <= 60 else (6 if rated <= 80 else 9))
        return {
            "count": 1,
            "unit_kw": rated,
            "total_ac_kw": rated,
            "max_dc_v": 1100,
            "mppt_min_v": 200,
            "mppt_max_v": 950,
            "mppts_per_unit": mppts,
            "strings_per_mppt": 2,
            "topology_label": "3-Phase String Inverter (415V LT)" if system_type == "on_grid" else "3-Phase Hybrid / Off-Grid PCS (415V AC)",
        }

    # >125 kW to 1000 kW (1 MW): Multi-inverter 1500V DC string fleet or Central Inverter
    if target_ac_kw <= 350.0:
        unit_kw = 100.0 if target_ac_kw <= 220 else 125.0
        count = max(2, math.ceil((target_ac_kw * 0.92) / unit_kw))
        return {
            "count": count,
            "unit_kw": unit_kw,
            "total_ac_kw": round(count * unit_kw, 1),
            "max_dc_v": 1100,
            "mppt_min_v": 200,
            "mppt_max_v": 950,
            "mppts_per_unit": 9,
            "strings_per_mppt": 2,
            "topology_label": "Multi-Unit 3-Phase String Inverters (1100V DC / 415V AC)",
        }

    # 350 kW - 1000 kW (Utility / Industrial MW scale)
    unit_kw = 250.0 if target_ac_kw >= 500 else 125.0
    count = max(2, math.ceil((target_ac_kw * 0.95) / unit_kw))
    is_1500v = unit_kw >= 250.0
    return {
        "count": count,
        "unit_kw": unit_kw,
        "total_ac_kw": round(count * unit_kw, 1),
        "max_dc_v": 1500 if is_1500v else 1100,
        "mppt_min_v": 500 if is_1500v else 200,
        "mppt_max_v": 1350 if is_1500v else 950,
        "mppts_per_unit": 12 if is_1500v else 9,
        "strings_per_mppt": 2,
        "topology_label": "1500V DC Utility String Inverter Fleet + HT Evacuation" if is_1500v else "Multi-String Inverter Fleet",
    }


# ---------------------------------------------------------------------------
# Cached 1 kWp pvlib Simulation (sub-5ms on repeated capacity/BESS/cable edits)
# ---------------------------------------------------------------------------
@lru_cache(maxsize=64)
def _simulate_unit_kwp(
    lat: float,
    lon: float,
    alt: float,
    tilt: float,
    azimuth: float,
    mounting_type: str,
    temp_coeff_pmax: float,
    system_type: str,
    use_pvgis: bool,
    t_min: float,
    t_max: float,
) -> Tuple[float, float, Tuple[float, ...], str]:
    location = Location(latitude=lat, longitude=lon, tz="Asia/Kolkata", altitude=alt)
    times = pd.date_range("2025-01-01 00:00:00", "2025-12-31 23:00:00", freq="1h", tz="Asia/Kolkata")

    irradiance_source = "pvlib Ineichen ClearSky (India)"
    weather_df: Optional[pd.DataFrame] = None

    if use_pvgis:
        try:
            tmy_data, _, _, _ = pvlib.iotools.get_pvgis_tmy(lat, lon, map_variables=True, timeout=8)
            if len(tmy_data) == 8760:
                tmy_data.index = times
                weather_df = tmy_data
                irradiance_source = "PVGIS TMY (pvlib.iotools)"
        except Exception:
            weather_df = None

    solpos = location.get_solarposition(times)

    if weather_df is None:
        cs = location.get_clearsky(times, model="ineichen")
        month_factors = pd.Series(times.month, index=times).map(INDIA_MONTHLY_CLEARNESS)
        ghi = cs["ghi"] * month_factors
        dni = cs["dni"] * (month_factors ** 1.18)
        dhi = (ghi - dni * np.cos(np.radians(solpos["apparent_zenith"].clip(upper=90)))).clip(lower=0)
        hour = times.hour
        diurnal = 0.5 - 0.5 * np.cos(2 * np.pi * (hour - 5) / 24.0)
        t_amb_mean = (t_min + t_max) / 2.0
        temp_air = pd.Series(t_amb_mean - 6.0 + 12.0 * diurnal, index=times)
        wind_speed = pd.Series(1.8, index=times)
    else:
        ghi = weather_df["ghi"]
        dni = weather_df["dni"]
        dhi = weather_df["dhi"]
        temp_air = weather_df.get("temp_air", pd.Series((t_min + t_max) / 2.0, index=times))
        wind_speed = weather_df.get("wind_speed", pd.Series(1.8, index=times))

    dni_extra = pvlib.irradiance.get_extra_radiation(times)
    poa = get_total_irradiance(
        surface_tilt=tilt,
        surface_azimuth=azimuth,
        solar_zenith=solpos["apparent_zenith"],
        solar_azimuth=solpos["azimuth"],
        dni=dni,
        ghi=ghi,
        dhi=dhi,
        dni_extra=dni_extra,
        model="haydavies",
        albedo=0.20,
    )
    poa_global = poa["poa_global"].clip(lower=0)

    temp_model_map = {
        "rcc_roof": "open_rack_glass_glass",
        "ground_mount": "open_rack_glass_glass",
        "tin_shed": "close_mount_glass_glass",
    }
    sapm_params = TEMPERATURE_MODEL_PARAMETERS["sapm"][temp_model_map[mounting_type]]
    cell_temp = sapm_cell(poa_global, temp_air, wind_speed, **sapm_params)

    dc_1kw = pvwatts_dc(
        effective_irradiance=poa_global,
        temp_cell=cell_temp,
        pdc0=1000.0,
        gamma_pdc=temp_coeff_pmax / 100.0,
    )
    soiling_loss = 3.5 if mounting_type == "tin_shed" else 2.5
    loss_frac = pvwatts_losses(
        soiling=soiling_loss, shading=1.5, snow=0.0, mismatch=1.8, wiring=1.5,
        connections=0.5, lid=1.2, nameplate_rating=0.5, age=0.5, availability=1.0
    ) / 100.0
    inv_eff = 0.975 if system_type == "on_grid" else (0.955 if system_type == "hybrid" else 0.935)

    ac_1kw_kwh = ((dc_1kw * (1.0 - loss_frac) * inv_eff).clip(lower=0)) / 1000.0
    monthly_1kw = tuple(float(v) for v in ac_1kw_kwh.resample("ME").sum().values[:12])
    specific_yield = float(ac_1kw_kwh.sum())
    annual_poa = float(poa_global.sum() / 1000.0)
    return specific_yield, annual_poa, monthly_1kw, irradiance_source


# ---------------------------------------------------------------------------
# Main Calculation Function
# ---------------------------------------------------------------------------
def run_pvlib_sizing(req: SizingRequest) -> Dict[str, Any]:
    # 1. Resolve Location
    loc_preset = INDIAN_LOCATIONS.get(req.location_key, INDIAN_LOCATIONS["bhubaneswar"])
    lat = req.latitude if req.latitude is not None else loc_preset["lat"]
    lon = req.longitude if req.longitude is not None else loc_preset["lon"]
    alt = req.altitude_m if req.altitude_m is not None else loc_preset["alt"]
    t_min = req.min_ambient_temp_c if req.min_ambient_temp_c is not None else loc_preset["t_min"]
    t_max = req.max_ambient_temp_c if req.max_ambient_temp_c is not None else loc_preset["t_max"]
    loc_name = loc_preset["name"] if req.latitude is None else f"Custom ({lat:.3f}°, {lon:.3f}°)"

    tilt = req.tilt_deg if req.tilt_deg is not None else round(max(10.0, min(32.0, abs(lat))), 1)
    azimuth = req.azimuth_deg

    # 2. Resolve Module
    mod = dict(MODULE_PRESETS.get(req.module_preset, MODULE_PRESETS["topcon_580"]))
    if req.custom_module_wp and 300 <= req.custom_module_wp <= 750:
        scale = req.custom_module_wp / mod["p_mp"]
        mod["p_mp"] = req.custom_module_wp
        mod["i_mp"] = round(mod["i_mp"] * scale, 2)
        mod["i_sc"] = round(mod["i_sc"] * scale, 2)
        mod["name"] = f"{int(req.custom_module_wp)} Wp Custom PV Module"

    # 3. Run or retrieve cached 1 kWp 8,760-hr pvlib simulation
    specific_yield_kwh_per_kwp, annual_poa_kwh_m2, monthly_1kw_kwh, irradiance_source = _simulate_unit_kwp(
        round(lat, 3), round(lon, 3), round(alt, 1), round(tilt, 1), round(azimuth, 1),
        req.mounting_type, mod["temp_coeff_pmax"], req.system_type, req.use_pvgis,
        round(t_min, 1), round(t_max, 1),
    )
    daily_specific_yield = specific_yield_kwh_per_kwp / 365.0

    # 4. Determine Required DC Capacity (kWp) from Target Capacity or Load
    if req.sizing_mode == "by_load":
        # For Off-Grid/Hybrid, account for battery round-trip loss on night share
        needs_batt = req.system_type in ("off_grid", "hybrid") or req.include_bess_for_ongrid
        batt_rte = 0.92 if req.bess_chemistry == "lfp" else 0.80
        night_frac = (req.night_backup_share_pct / 100.0) if needs_batt else 0.0
        effective_daily_kwh = req.daily_load_kwh * ((1.0 - night_frac) + (night_frac / batt_rte))
        design_margin = 1.15 if req.system_type == "off_grid" else 1.05
        raw_kwp = (effective_daily_kwh * design_margin) / max(daily_specific_yield, 2.5)
        target_kw = max(1.0, min(1000.0, raw_kwp))
    else:
        target_kw = req.target_capacity_kw

    # 5. Grid Voltage & Phase Architecture (1 kW - 1 MW Indian CEA / DISCOM rules)
    if req.grid_voltage_mode == "auto":
        if target_kw <= 7.0:
            grid_mode = "1ph_230v"
        elif target_kw <= 150.0:
            grid_mode = "3ph_415v"
        else:
            grid_mode = "ht_11kv"
    else:
        grid_mode = req.grid_voltage_mode

    is_three_phase = grid_mode != "1ph_230v"
    ac_line_voltage = 230.0 if grid_mode == "1ph_230v" else 415.0
    ht_voltage_kv = 11.0 if grid_mode == "ht_11kv" else (33.0 if grid_mode == "ht_33kv" else None)

    # 6. Inverter Fleet & String Sizing (Cold Voc & Hot Vmp safety checks)
    inv = _select_inverter_fleet(target_kw, req.system_type, is_three_phase)

    v_oc_cold = mod["v_oc"] * (1.0 + (mod["temp_coeff_voc"] / 100.0) * (t_min - 25.0))
    v_mp_hot = mod["v_mp"] * (1.0 + (mod["temp_coeff_pmax"] / 100.0) * (t_max + 22.0 - 25.0))

    max_series = max(1, math.floor(inv["max_dc_v"] / v_oc_cold))
    min_series = max(1, math.ceil(inv["mppt_min_v"] / max(v_mp_hot, 1.0)))
    ideal_series = round((inv["mppt_min_v"] + inv["mppt_max_v"]) * 0.52 / mod["v_mp"])
    ideal_series = max(min_series, min(max_series, ideal_series))

    total_modules_needed = max(2, math.ceil((target_kw * 1000.0) / mod["p_mp"]))
    if total_modules_needed <= max_series and total_modules_needed >= min_series:
        modules_per_string = total_modules_needed
        total_strings = 1
    else:
        # Search best (strings, modules_per_string) within MPPT sweet-spot closest to target module count
        best_score = (10**9, 10**9)
        search_min = max(min_series, min(max_series, round(ideal_series * 0.72)))
        modules_per_string, total_strings = ideal_series, max(1, round(total_modules_needed / ideal_series))
        for mps in range(search_min, max_series + 1):
            for st in (max(1, math.floor(total_modules_needed / mps)), max(1, math.ceil(total_modules_needed / mps))):
                diff = abs((st * mps) - total_modules_needed)
                penalty = diff + (0.4 if (st * mps) < total_modules_needed else 0.0) + (0.12 * abs(mps - ideal_series))
                score = (round(penalty, 2), abs(mps - ideal_series))
                if score < best_score:
                    best_score = score
                    modules_per_string, total_strings = mps, st

    actual_modules = total_strings * modules_per_string
    actual_dc_kwp = round((actual_modules * mod["p_mp"]) / 1000.0, 2)

    # Re-match inverter if DC/AC ratio is outside 0.90..1.35
    dc_ac_ratio = actual_dc_kwp / max(inv["total_ac_kw"], 0.1)
    if dc_ac_ratio > 1.35 or dc_ac_ratio < 0.85:
        inv = _select_inverter_fleet(actual_dc_kwp / 1.15, req.system_type, is_three_phase)
        dc_ac_ratio = actual_dc_kwp / max(inv["total_ac_kw"], 0.1)

    string_voc_stc = round(modules_per_string * mod["v_oc"], 1)
    string_voc_cold = round(modules_per_string * v_oc_cold, 1)
    string_vmp_stc = round(modules_per_string * mod["v_mp"], 1)
    string_vmp_hot = round(modules_per_string * v_mp_hot, 1)

    # Scale 1 kWp simulated yield to actual array DC kWp
    annual_gen_kwh = round(specific_yield_kwh_per_kwp * actual_dc_kwp, 1)
    daily_avg_kwh = round(annual_gen_kwh / 365.0, 2)
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    monthly_generation = [
        {"month": month_names[i], "kwh": round(val * actual_dc_kwp, 1)}
        for i, val in enumerate(monthly_1kw_kwh)
    ]
    pr_pct = round((specific_yield_kwh_per_kwp / max(annual_poa_kwh_m2, 1.0)) * 100.0, 1)
    cuf_pct = round((annual_gen_kwh / (actual_dc_kwp * 8760.0)) * 100.0, 1)

    # 7. BESS (Battery Energy Storage System) Recommendation
    bess_required = req.system_type in ("off_grid", "hybrid") or req.include_bess_for_ongrid
    if bess_required:
        if req.sizing_mode == "by_load":
            backup_kwh_target = req.daily_load_kwh * (req.night_backup_share_pct / 100.0) * req.autonomy_days
        else:
            # Estimate backup energy from capacity & backup hours (at ~50% average load factor)
            load_factor = 0.65 if req.system_type == "off_grid" else 0.50
            backup_kwh_target = actual_dc_kwp * load_factor * req.backup_hours * (req.autonomy_days if req.system_type == "off_grid" else 1.0)

        dod = 0.85 if req.bess_chemistry == "lfp" else 0.50
        usable_kwh = backup_kwh_target / 0.93  # Inverter discharge efficiency
        gross_kwh = usable_kwh / dod

        # Select DC Bus / Rack Voltage by scale
        if actual_dc_kwp <= 3.0:
            batt_v = 24
        elif actual_dc_kwp <= 12.0:
            batt_v = 48 if req.bess_chemistry == "lead_acid" else 51.2
        elif actual_dc_kwp <= 30.0:
            batt_v = 120 if req.bess_chemistry == "lead_acid" else 102.4
        elif actual_dc_kwp <= 150.0:
            batt_v = 512.0 if req.bess_chemistry == "lfp" else 360.0
        else:
            batt_v = 768.0 if req.bess_chemistry == "lfp" else 600.0

        total_ah = math.ceil((gross_kwh * 1000.0) / batt_v)
        # Standard cell/module recommendation
        if gross_kwh <= 25.0 and req.bess_chemistry == "lead_acid":
            std_unit_ah = 150 if total_ah <= 200 else 200
            series_cnt = int(batt_v / 12)
            parallel_cnt = max(1, math.ceil(total_ah / std_unit_ah))
            config_str = f"{series_cnt}S × {parallel_cnt}P (12V {std_unit_ah}Ah C10 Solar Tubular)"
            installed_kwh = round((series_cnt * 12 * parallel_cnt * std_unit_ah) / 1000.0, 2)
        elif gross_kwh <= 50.0:
            unit_kwh = 5.12 if gross_kwh <= 20 else 10.24
            modules_cnt = max(1, math.ceil(gross_kwh / unit_kwh))
            installed_kwh = round(modules_cnt * unit_kwh, 2)
            config_str = f"{modules_cnt} × {unit_kwh} kWh LFP Battery Modules ({batt_v}V DC Bus)"
        else:
            # Commercial / MW scale containerized or HV rack LFP BESS
            rack_kwh = 102.4 if gross_kwh <= 300 else 215.0
            racks_cnt = max(1, math.ceil(gross_kwh / rack_kwh))
            installed_kwh = round(racks_cnt * rack_kwh, 1)
            config_str = f"{racks_cnt} × {rack_kwh} kWh HV LFP BESS Racks/Cabinets ({int(batt_v)}V DC, Liquid/Air Cooled + EMS)"

        max_discharge_a = round((inv["total_ac_kw"] * 1000.0) / (batt_v * 0.92), 1)
        c_rate = "0.5C (Standard)" if req.bess_chemistry == "lfp" else "0.1C (C10 Solar Tubular)"
        bess_result: Dict[str, Any] = {
            "required": True,
            "reason": (
                "Mandatory for standalone Off-Grid power supply"
                if req.system_type == "off_grid"
                else ("Recommended for Hybrid solar self-consumption & backup" if req.system_type == "hybrid" else "Optional Peak-Shaving / Backup BESS enabled")
            ),
            "chemistry": "LiFePO4 (LFP) Lithium" if req.bess_chemistry == "lfp" else "C10 Tubular Lead-Acid",
            "dod_pct": int(dod * 100),
            "system_voltage_v": batt_v,
            "usable_kwh": round(usable_kwh, 2),
            "recommended_gross_kwh": round(gross_kwh, 2),
            "installed_kwh": installed_kwh,
            "total_ah_at_bus_v": total_ah,
            "configuration": config_str,
            "max_discharge_current_a": max_discharge_a,
            "c_rate": c_rate,
            "bms_pcs_note": "Integrated Smart BMS + Bidirectional PCS + Fire Suppression" if installed_kwh >= 100 else "Smart BMS with CAN/RS485 Inverter Communication",
        }
    else:
        bess_result = {
            "required": False,
            "reason": "Standard Grid-Tied On-Grid system exports surplus directly to DISCOM grid (Net Metering). Enable 'Include BESS for On-Grid' if peak-shaving or backup is needed.",
            "chemistry": "N/A",
            "dod_pct": 0,
            "system_voltage_v": 0,
            "usable_kwh": 0,
            "recommended_gross_kwh": 0,
            "installed_kwh": 0,
            "total_ah_at_bus_v": 0,
            "configuration": "No Battery Bank Required",
            "max_discharge_current_a": 0,
            "c_rate": "N/A",
            "bms_pcs_note": "Grid-synchronized anti-islanding protection active per IEEE 1547 / CEA",
        }

    # 8. Wire & Cable Sizing (IS 694 / IS 1554 / IS 7098 / EN 50618)
    cables: List[Dict[str, Any]] = []

    # 8a. PV String DC Cable (1.25 * Isc per IEC/NEC)
    string_design_i = 1.25 * mod["i_sc"]
    str_cable = _select_cable(
        design_current_a=string_design_i,
        voltage_v=string_vmp_stc,
        length_m=req.dc_string_length_m,
        material="Cu",
        is_three_phase=False,
        max_vdrop_pct=1.5,
        min_size_mm2=4.0,
    )
    cables.append({
        "circuit": "PV String to AJB / Inverter MPPT",
        "cable_type": f"1C × {str_cable['size_mm2']} mm² TUV EN 50618 Solar DC Cable (Red/Black, 1.5 kV DC)",
        "runs": f"{total_strings} string pairs ({str_cable['runs']} run/string)",
        **str_cable,
        "standard": "EN 50618 / IEC 62930",
    })

    # 8b. Main DC Array / AJB-to-Inverter Feeder (when >= 20 kW or multiple strings combined via AJB)
    if actual_dc_kwp >= 20.0:
        strings_per_ajb = min(total_strings, 16)
        ajb_count = max(1, math.ceil(total_strings / strings_per_ajb))
        ajb_design_i = 1.25 * strings_per_ajb * mod["i_sc"]
        dc_main = _select_cable(
            design_current_a=ajb_design_i,
            voltage_v=string_vmp_stc,
            length_m=req.dc_main_length_m,
            material="Cu" if ajb_design_i <= 120 else "Al",
            is_three_phase=False,
            max_vdrop_pct=1.5,
            min_size_mm2=10.0,
        )
        cables.append({
            "circuit": f"AJB/SCB to Inverter DC Input ({ajb_count} AJBs)",
            "cable_type": f"1C × {dc_main['size_mm2']} mm² XLPE Armoured {dc_main['material']} DC Cable (+/-)",
            "runs": f"{dc_main['runs']} run(s) per AJB × {ajb_count}",
            **dc_main,
            "standard": "IS 7098 (Part 1) / IEC 60364",
        })

    # 8c. Battery-to-Inverter/PCS Cable (if BESS required)
    if bess_required:
        batt_cable = _select_cable(
            design_current_a=bess_result["max_discharge_current_a"] * 1.15,
            voltage_v=bess_result["system_voltage_v"],
            length_m=req.battery_cable_length_m,
            material="Cu",
            is_three_phase=False,
            max_vdrop_pct=1.0,
            min_size_mm2=16.0,
        )
        cables.append({
            "circuit": "Battery Bank / BESS Rack to Inverter/PCS",
            "cable_type": f"1C × {batt_cable['size_mm2']} mm² Flexible FRLS Copper Cable (+ / -)",
            "runs": f"{batt_cable['runs']} run(s) per polarity",
            **batt_cable,
            "standard": "IS 694 / IEC 60227",
        })

    # 8d. Inverter to ACDB / LT Panel AC Cable (per inverter unit)
    unit_kw = inv["unit_kw"]
    pf = 0.95
    if is_three_phase:
        unit_ac_i = (unit_kw * 1000.0) / (math.sqrt(3) * 415.0 * pf)
        core_label = "4C" if unit_kw <= 50 else "3.5C"
        ac_mat: Literal["Cu", "Al"] = "Cu" if actual_dc_kwp <= 30 else "Al"
    else:
        unit_ac_i = (unit_kw * 1000.0) / (230.0 * pf)
        core_label = "3C"
        ac_mat = "Cu"

    inv_ac = _select_cable(
        design_current_a=unit_ac_i * 1.15,
        voltage_v=ac_line_voltage,
        length_m=req.ac_cable_length_m,
        material=ac_mat,
        is_three_phase=is_three_phase,
        max_vdrop_pct=2.0,
        min_size_mm2=4.0 if not is_three_phase else 6.0,
    )
    cables.append({
        "circuit": f"Inverter AC Output to ACDB / LT Panel ({inv['count']} unit{'s' if inv['count'] > 1 else ''})",
        "cable_type": f"{core_label} × {inv_ac['size_mm2']} mm² XLPE Armoured {inv_ac['material']} Cable",
        "runs": f"{inv_ac['runs']} run(s) per inverter",
        **inv_ac,
        "standard": "IS 7098 (Part 1) / IS 1554",
    })

    # 8e. LT Panel to Grid / HT Transformer & Evacuation Cable (for >= 30 kW or HT systems)
    if actual_dc_kwp >= 30.0 or ht_voltage_kv is not None:
        total_lt_i = (inv["total_ac_kw"] * 1000.0) / (math.sqrt(3) * 415.0 * pf)
        lt_main = _select_cable(
            design_current_a=total_lt_i * 1.10,
            voltage_v=415.0,
            length_m=max(15.0, req.ac_cable_length_m * 0.6),
            material="Al",
            is_three_phase=True,
            max_vdrop_pct=1.5,
            min_size_mm2=25.0,
        )
        cables.append({
            "circuit": "Main ACDB / LT Panel to Grid Point / IDT Primary",
            "cable_type": f"3.5C × {lt_main['size_mm2']} mm² XLPE Armoured Al Cable",
            "runs": f"{lt_main['runs']} parallel run(s)",
            **lt_main,
            "standard": "IS 7098 (Part 1)",
        })

    if ht_voltage_kv is not None:
        ht_i = (inv["total_ac_kw"] * 1000.0) / (math.sqrt(3) * ht_voltage_kv * 1000.0 * pf)
        ht_size = 95.0 if ht_voltage_kv == 11.0 else 120.0
        cables.append({
            "circuit": f"HT Evacuation ({int(ht_voltage_kv)} kV Transformer Secondary to Grid Metering Yard)",
            "cable_type": f"3C × {int(ht_size)} mm² {int(ht_voltage_kv)} kV(E) XLPE Armoured Al HT Cable",
            "runs": "1 run (earthed grade)",
            "size_mm2": ht_size,
            "runs_num": 1,
            "material": "Al",
            "design_current_a": round(ht_i * 1.15, 1),
            "total_ampacity_a": 210.0,
            "voltage_drop_v": round(ht_i * 0.25 * 0.1, 2),
            "voltage_drop_pct": 0.15,
            "standard": "IS 7098 (Part 2) / CEA Technical Standards",
        })

    # 9. Earthing, Lightning Protection & BOS Switchgear (IS 3043 / IEC 62305)
    if actual_dc_kwp <= 10.0:
        dc_pits, ac_pits, la_pits, tr_pits = 1, 1, 1, 0
        earthing_electrode = "Copper-Bonded Rod (17.2 mm × 3 m) with Backfill Compound"
        dc_earth_cond = "10 mm² Cu Green-Yellow (PV Structure & DC SPD)"
        ac_earth_cond = "10 mm² Cu Green-Yellow (Inverter Body & ACDB)"
        la_down_cond = "16 mm² Cu Insulated Down Conductor"
        la_system = "Single Copper Spike / Franklin Air Terminal (Coverage ~15 m radius)"
    elif actual_dc_kwp <= 100.0:
        dc_pits = 2
        ac_pits = 2
        la_pits = 2
        tr_pits = 0
        earthing_electrode = "GI / Copper-Bonded Pipe Electrode (50 mm dia × 3 m, IS 3043)"
        dc_earth_cond = "25 × 3 mm GI Strip (Structure Grid) + 16 mm² Cu to DC SPD"
        ac_earth_cond = "25 × 3 mm GI Strip / 16 mm² Cu (Inverter & LT Panel)"
        la_down_cond = "25 × 3 mm GI Strip / 25 mm² Cu Down Conductor"
        la_system = "ESE (Early Streamer Emission) Lightning Arrester (Level III, 45–60 m radius)"
    else:
        dc_pits = max(4, math.ceil(actual_dc_kwp / 100.0) * 2)
        ac_pits = max(2, inv["count"])
        la_pits = max(2, math.ceil(actual_dc_kwp / 250.0) * 2)
        tr_pits = 4 if ht_voltage_kv else 0  # 2 Neutral + 2 Body per CEA
        earthing_electrode = "GI / Copper-Bonded Chemical Earth Pit (80 mm × 3 m, IS 3043, <1 Ω grid)"
        dc_earth_cond = "25 × 6 mm HDG GI Strip (Equipotential Array Grid)"
        ac_earth_cond = "50 × 6 mm HDG GI Strip (Inverter, LT Panel & Transformer Body)"
        la_down_cond = "25 × 6 mm GI / Copper Strip with Test Link"
        la_system = f"{max(1, math.ceil(actual_dc_kwp / 350.0))} × ESE Lightning Arrester(s) on 6 m Mast (IEC 62305)"

    total_earth_pits = dc_pits + ac_pits + la_pits + tr_pits

    # Switchgear / Protection Ratings
    dc_fuse_a = _next_standard_breaker(1.56 * mod["i_sc"])
    dc_iso_a = _next_standard_breaker(1.25 * total_strings * mod["i_sc"] / max(inv["count"], 1))
    ac_breaker_unit_a = _next_standard_breaker(unit_ac_i * 1.25)
    total_ac_i = (inv["total_ac_kw"] * 1000.0) / ((math.sqrt(3) * 415.0 if is_three_phase else 230.0) * pf)
    main_ac_breaker_a = _next_standard_breaker(total_ac_i * 1.25)
    main_breaker_type = "MCB" if main_ac_breaker_a <= 63 else ("MCCB" if main_ac_breaker_a <= 630 else "ACB")

    # Footprint / Area estimation
    module_area_m2 = actual_modules * mod["area_m2"]
    ground_or_roof_multiplier = 1.35 if req.mounting_type == "tin_shed" else (1.75 if req.mounting_type == "rcc_roof" else 2.2)
    required_area_sqft = round(module_area_m2 * ground_or_roof_multiplier * 10.764, 0)

    return {
        "success": True,
        "summary": {
            "system_type": req.system_type,
            "location_name": loc_name,
            "latitude": lat,
            "longitude": lon,
            "tilt_deg": tilt,
            "azimuth_deg": azimuth,
            "irradiance_source": irradiance_source,
            "recommended_dc_kwp": actual_dc_kwp,
            "recommended_ac_kw": inv["total_ac_kw"],
            "dc_ac_ratio": round(dc_ac_ratio, 2),
            "grid_interface": grid_mode.upper().replace("_", " "),
            "specific_yield_kwh_kwp_yr": round(specific_yield_kwh_per_kwp, 1),
            "daily_avg_generation_kwh": daily_avg_kwh,
            "annual_generation_kwh": annual_gen_kwh,
            "performance_ratio_pct": pr_pct,
            "cuf_pct": cuf_pct,
            "required_area_sqft": required_area_sqft,
            "co2_offset_tonnes_yr": round(annual_gen_kwh * 0.00082, 2),  # CEA India grid emission factor
        },
        "pv_array": {
            "module_name": mod["name"],
            "module_wp": mod["p_mp"],
            "total_modules": actual_modules,
            "modules_per_string": modules_per_string,
            "total_strings": total_strings,
            "string_voc_stc_v": string_voc_stc,
            "string_voc_cold_v": string_voc_cold,
            "string_vmp_stc_v": string_vmp_stc,
            "string_vmp_hot_v": string_vmp_hot,
            "inverter_max_dc_v": inv["max_dc_v"],
            "inverter_mppt_window_v": f"{inv['mppt_min_v']}V – {inv['mppt_max_v']}V",
            "voc_safety_ok": string_voc_cold <= inv["max_dc_v"],
            "mppt_window_ok": string_vmp_hot >= inv["mppt_min_v"] and string_vmp_stc <= inv["mppt_max_v"],
        },
        "inverter": {
            "topology_label": inv["topology_label"],
            "count": inv["count"],
            "unit_rating_kw": inv["unit_kw"],
            "total_ac_kw": inv["total_ac_kw"],
            "mppts_per_unit": inv["mppts_per_unit"],
            "phase": "3-Phase (415V)" if is_three_phase else "1-Phase (230V)",
            "transformer_note": (
                f"Step-up Inverter Duty Transformer required: {math.ceil(inv['total_ac_kw'] / 100.0) * 100} kVA, 415V/{int(ht_voltage_kv)} kV (Dyn11)"
                if ht_voltage_kv
                else "Direct LT grid synchronization (No step-up transformer required)"
            ),
        },
        "bess": bess_result,
        "cables": cables,
        "earthing_and_protection": {
            "standard": "IS 3043 (Earthing) / IS/IEC 62305 (Lightning) / CEA Safety Regulations",
            "total_earth_pits": total_earth_pits,
            "dc_earth_pits": dc_pits,
            "ac_earth_pits": ac_pits,
            "la_earth_pits": la_pits,
            "transformer_earth_pits": tr_pits,
            "electrode_spec": earthing_electrode,
            "dc_earthing_conductor": dc_earth_cond,
            "ac_earthing_conductor": ac_earth_cond,
            "la_down_conductor": la_down_cond,
            "lightning_protection": la_system,
            "target_earth_resistance_ohm": "< 1.0 Ω (Grid) / < 2.0 Ω (Individual Pit)" if actual_dc_kwp > 50 else "< 2.0 Ω (Individual Pit)",
            "protection_devices": [
                {"item": "DC String Fuse (gPV)", "spec": f"{dc_fuse_a}A, {inv['max_dc_v']}V DC (per string + & -)"},
                {"item": "DC SPD (Surge Protection)", "spec": f"Type II (or Type I+II), {inv['max_dc_v']}V DC, In=20kA / Imax=40kA"},
                {"item": "DC Isolator / Load Break Switch", "spec": f"{dc_iso_a}A, {inv['max_dc_v']}V DC, IP65"},
                {"item": "Per-Inverter AC Breaker", "spec": f"{ac_breaker_unit_a}A {'4P' if is_three_phase else '2P'} MCB/MCCB"},
                {"item": f"Main AC Incomer ({main_breaker_type})", "spec": f"{main_ac_breaker_a}A {'4P' if is_three_phase else '2P'} {main_breaker_type} (36kA/50kA breaking capacity for >50kW)"},
                {"item": "AC SPD", "spec": f"Type II (Type I+II at main panel), {'3P+N (440V)' if is_three_phase else '1P+N (275V)'}"},
                {"item": "Metering", "spec": "Bi-directional Net Meter (LT) / 0.2s Class ABT Meter (HT >100kW)" if req.system_type != "off_grid" else "Solar Generation & Load Energy Meter"},
            ],
        },
        "monthly_generation": monthly_generation,
    }
