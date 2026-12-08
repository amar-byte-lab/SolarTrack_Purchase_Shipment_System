using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SolarTrack.Backend.Services;

/// <summary>
/// Native .NET 10 Solar PV Engineering &amp; Sizing Engine used automatically as a seamless
/// fallback when the external pvlib-python microservice is unavailable (e.g., on IIS/MonsterASP
/// shared hosting without a separate Python server). Implements 8,760-hour solar geometry,
/// Ineichen clear-sky irradiance with India aerosol/monsoon calibration, Hay-Davies POA
/// transposition, SAPM cell temperature, PVWatts losses, BESS, IS/IEC cables &amp; IS 3043 earthing.
/// </summary>
public sealed class NativeSolarSizingEngine
{
    private sealed record LocationPreset(string Key, string Name, double Lat, double Lon, double Alt, double TMin, double TMax);
    private sealed record ModulePreset(string Key, string Name, double PMp, double VMp, double IMp, double VOc, double ISc, double TempCoeffVoc, double TempCoeffPMax, double AreaM2);
    private sealed record CableRow(double SizeMm2, double CuAmp, double AlAmp);
    private sealed record UnitSimResult(double SpecificYieldKwhPerKwp, double AnnualPoaKwhM2, double[] Monthly1KwKwh, string IrradianceSource);

    private sealed class SizingInput
    {
        [JsonPropertyName("system_type")] public string SystemType { get; set; } = "on_grid";
        [JsonPropertyName("sizing_mode")] public string SizingMode { get; set; } = "by_capacity";
        [JsonPropertyName("target_capacity_kw")] public double TargetCapacityKw { get; set; } = 10.0;
        [JsonPropertyName("daily_load_kwh")] public double DailyLoadKwh { get; set; } = 30.0;
        [JsonPropertyName("peak_load_kw")] public double PeakLoadKw { get; set; } = 6.0;
        [JsonPropertyName("night_backup_share_pct")] public double NightBackupSharePct { get; set; } = 40.0;

        [JsonPropertyName("location_key")] public string LocationKey { get; set; } = "bhubaneswar";
        [JsonPropertyName("latitude")] public double? Latitude { get; set; }
        [JsonPropertyName("longitude")] public double? Longitude { get; set; }
        [JsonPropertyName("altitude_m")] public double? AltitudeM { get; set; }
        [JsonPropertyName("tilt_deg")] public double? TiltDeg { get; set; }
        [JsonPropertyName("azimuth_deg")] public double AzimuthDeg { get; set; } = 180.0;
        [JsonPropertyName("mounting_type")] public string MountingType { get; set; } = "rcc_roof";
        [JsonPropertyName("use_pvgis")] public bool UsePvgis { get; set; }

        [JsonPropertyName("module_preset")] public string ModulePreset { get; set; } = "topcon_580";
        [JsonPropertyName("custom_module_wp")] public double? CustomModuleWp { get; set; }

        [JsonPropertyName("include_bess_for_ongrid")] public bool IncludeBessForOngrid { get; set; }
        [JsonPropertyName("bess_chemistry")] public string BessChemistry { get; set; } = "lfp";
        [JsonPropertyName("autonomy_days")] public double AutonomyDays { get; set; } = 1.0;
        [JsonPropertyName("backup_hours")] public double BackupHours { get; set; } = 6.0;

        [JsonPropertyName("dc_string_length_m")] public double DcStringLengthM { get; set; } = 25.0;
        [JsonPropertyName("dc_main_length_m")] public double DcMainLengthM { get; set; } = 20.0;
        [JsonPropertyName("ac_cable_length_m")] public double AcCableLengthM { get; set; } = 30.0;
        [JsonPropertyName("battery_cable_length_m")] public double BatteryCableLengthM { get; set; } = 4.0;

        [JsonPropertyName("grid_voltage_mode")] public string GridVoltageMode { get; set; } = "auto";
        [JsonPropertyName("min_ambient_temp_c")] public double? MinAmbientTempC { get; set; }
        [JsonPropertyName("max_ambient_temp_c")] public double? MaxAmbientTempC { get; set; }
    }

    private static readonly Dictionary<string, LocationPreset> IndianLocations = new(StringComparer.OrdinalIgnoreCase)
    {
        ["bhubaneswar"] = new("bhubaneswar", "Bhubaneswar, Odisha", 20.2961, 85.8245, 45, 12.0, 43.0),
        ["cuttack"] = new("cuttack", "Cuttack, Odisha", 20.4625, 85.8830, 36, 12.0, 43.0),
        ["rourkela"] = new("rourkela", "Rourkela, Odisha", 22.2604, 84.8536, 219, 9.0, 44.0),
        ["sambalpur"] = new("sambalpur", "Sambalpur, Odisha", 21.4669, 83.9812, 150, 10.0, 45.0),
        ["berhampur"] = new("berhampur", "Berhampur, Odisha", 19.3150, 84.7941, 27, 14.0, 41.0),
        ["new_delhi"] = new("new_delhi", "New Delhi", 28.6139, 77.2090, 216, 4.0, 45.0),
        ["mumbai"] = new("mumbai", "Mumbai, Maharashtra", 19.0760, 72.8777, 14, 15.0, 38.0),
        ["bengaluru"] = new("bengaluru", "Bengaluru, Karnataka", 12.9716, 77.5946, 920, 13.0, 36.0),
        ["chennai"] = new("chennai", "Chennai, Tamil Nadu", 13.0827, 80.2707, 6, 18.0, 41.0),
        ["hyderabad"] = new("hyderabad", "Hyderabad, Telangana", 17.3850, 78.4867, 542, 12.0, 42.0),
        ["kolkata"] = new("kolkata", "Kolkata, West Bengal", 22.5726, 88.3639, 9, 11.0, 40.0),
        ["ahmedabad"] = new("ahmedabad", "Ahmedabad, Gujarat", 23.0225, 72.5714, 53, 10.0, 45.0),
        ["jaipur"] = new("jaipur", "Jaipur, Rajasthan", 26.9124, 75.7873, 431, 6.0, 45.0),
        ["pune"] = new("pune", "Pune, Maharashtra", 18.5204, 73.8567, 560, 10.0, 40.0),
        ["lucknow"] = new("lucknow", "Lucknow, Uttar Pradesh", 26.8467, 80.9462, 123, 5.0, 44.0),
    };

    private static readonly Dictionary<string, ModulePreset> ModulePresets = new(StringComparer.OrdinalIgnoreCase)
    {
        ["topcon_580"] = new("topcon_580", "580 Wp N-Type TOPCon Bifacial (144 Half-Cut)", 580.0, 43.2, 13.43, 51.6, 14.18, -0.25, -0.30, 2.58),
        ["perc_550"] = new("perc_550", "550 Wp Mono-PERC Half-Cut (144 Cells)", 550.0, 41.95, 13.11, 49.80, 13.98, -0.27, -0.35, 2.58),
        ["perc_545"] = new("perc_545", "545 Wp Mono-PERC Half-Cut (144 Cells)", 545.0, 41.80, 13.04, 49.65, 13.92, -0.27, -0.35, 2.58),
        ["perc_450"] = new("perc_450", "450 Wp Mono-PERC (120 Half-Cut)", 450.0, 34.60, 13.01, 41.20, 13.85, -0.28, -0.36, 2.16),
    };

    private static readonly CableRow[] StandardCables =
    [
        new(1.5, 17.5, 0.0), new(2.5, 24.0, 0.0), new(4.0, 32.0, 0.0), new(6.0, 41.0, 0.0),
        new(10.0, 57.0, 44.0), new(16.0, 76.0, 59.0), new(25.0, 101.0, 78.0), new(35.0, 125.0, 96.0),
        new(50.0, 151.0, 117.0), new(70.0, 192.0, 150.0), new(95.0, 232.0, 182.0), new(120.0, 269.0, 211.0),
        new(150.0, 309.0, 242.0), new(185.0, 353.0, 277.0), new(240.0, 415.0, 326.0),
        new(300.0, 477.0, 375.0), new(400.0, 560.0, 440.0),
    ];

    private static readonly double[] IndiaMonthlyClearness =
    [
        0.70, 0.72, 0.73, 0.71, 0.69, 0.56,
        0.46, 0.48, 0.56, 0.66, 0.69, 0.70
    ];

    private static readonly int[] DaysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    private static readonly string[] MonthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    private readonly ConcurrentDictionary<string, UnitSimResult> _simCache = new();

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public string GetHealthJson()
    {
        return JsonSerializer.Serialize(new
        {
            status = "ok",
            engine = "dotnet-fallback",
            pvlib_version = "Cloud Engine"
        });
    }

    public string GetPresetsJson()
    {
        var locations = IndianLocations.Values.Select(l => new
        {
            key = l.Key,
            name = l.Name,
            lat = l.Lat,
            lon = l.Lon,
            alt = l.Alt,
            t_min = l.TMin,
            t_max = l.TMax
        });

        var modules = ModulePresets.Values.Select(m => new
        {
            key = m.Key,
            name = m.Name,
            p_mp = m.PMp,
            v_mp = m.VMp,
            i_mp = m.IMp,
            v_oc = m.VOc,
            i_sc = m.ISc,
            temp_coeff_voc = m.TempCoeffVoc,
            temp_coeff_pmax = m.TempCoeffPMax,
            area_m2 = m.AreaM2
        });

        return JsonSerializer.Serialize(new { locations, modules });
    }

    public string CalculateJson(string rawJsonBody)
    {
        var req = JsonSerializer.Deserialize<SizingInput>(rawJsonBody, JsonOptions) ?? new SizingInput();
        req.TargetCapacityKw = Math.Clamp(req.TargetCapacityKw, 1.0, 1000.0);
        req.DailyLoadKwh = Math.Clamp(req.DailyLoadKwh, 1.0, 6000.0);
        req.PeakLoadKw = Math.Clamp(req.PeakLoadKw, 0.5, 1200.0);
        req.NightBackupSharePct = Math.Clamp(req.NightBackupSharePct, 0.0, 100.0);
        req.AutonomyDays = Math.Clamp(req.AutonomyDays, 0.25, 5.0);
        req.BackupHours = Math.Clamp(req.BackupHours, 1.0, 48.0);
        req.DcStringLengthM = Math.Clamp(req.DcStringLengthM, 2.0, 500.0);
        req.DcMainLengthM = Math.Clamp(req.DcMainLengthM, 2.0, 500.0);
        req.AcCableLengthM = Math.Clamp(req.AcCableLengthM, 2.0, 1000.0);
        req.BatteryCableLengthM = Math.Clamp(req.BatteryCableLengthM, 1.0, 50.0);

        var loc = IndianLocations.TryGetValue(req.LocationKey ?? "bhubaneswar", out var lp)
            ? lp
            : IndianLocations["bhubaneswar"];

        double lat = req.Latitude ?? loc.Lat;
        double lon = req.Longitude ?? loc.Lon;
        double alt = req.AltitudeM ?? loc.Alt;
        double tMin = req.MinAmbientTempC ?? loc.TMin;
        double tMax = req.MaxAmbientTempC ?? loc.TMax;
        string locName = req.Latitude is null ? loc.Name : $"Custom ({lat:F3}°, {lon:F3}°)";
        double tilt = req.TiltDeg ?? Math.Round(Math.Max(10.0, Math.Min(32.0, Math.Abs(lat))), 1);
        double azimuth = req.AzimuthDeg;

        var mod = ModulePresets.TryGetValue(req.ModulePreset ?? "topcon_580", out var mp)
            ? mp
            : ModulePresets["topcon_580"];
        if (req.CustomModuleWp is >= 300 and <= 750)
        {
            double scale = req.CustomModuleWp.Value / mod.PMp;
            mod = mod with
            {
                PMp = req.CustomModuleWp.Value,
                IMp = Math.Round(mod.IMp * scale, 2),
                ISc = Math.Round(mod.ISc * scale, 2),
                Name = $"{(int)req.CustomModuleWp.Value} Wp Custom PV Module"
            };
        }

        var sim = SimulateUnitKwpCached(
            Math.Round(lat, 3), Math.Round(lon, 3), Math.Round(alt, 1),
            Math.Round(tilt, 1), Math.Round(azimuth, 1),
            req.MountingType, mod.TempCoeffPMax, req.SystemType,
            Math.Round(tMin, 1), Math.Round(tMax, 1));

        double dailySpecificYield = sim.SpecificYieldKwhPerKwp / 365.0;

        double targetKw;
        if (req.SizingMode == "by_load")
        {
            bool needsBatt = req.SystemType is "off_grid" or "hybrid" || req.IncludeBessForOngrid;
            double battRte = req.BessChemistry == "lfp" ? 0.92 : 0.80;
            double nightFrac = needsBatt ? (req.NightBackupSharePct / 100.0) : 0.0;
            double effectiveDailyKwh = req.DailyLoadKwh * ((1.0 - nightFrac) + (nightFrac / battRte));
            double designMargin = req.SystemType == "off_grid" ? 1.15 : 1.05;
            double rawKwp = (effectiveDailyKwh * designMargin) / Math.Max(dailySpecificYield, 2.5);
            targetKw = Math.Clamp(rawKwp, 1.0, 1000.0);
        }
        else
        {
            targetKw = req.TargetCapacityKw;
        }

        string gridMode = req.GridVoltageMode == "auto"
            ? (targetKw <= 7.0 ? "1ph_230v" : (targetKw <= 150.0 ? "3ph_415v" : "ht_11kv"))
            : req.GridVoltageMode;

        bool isThreePhase = gridMode != "1ph_230v";
        double acLineVoltage = isThreePhase ? 415.0 : 230.0;
        double? htVoltageKv = gridMode == "ht_11kv" ? 11.0 : (gridMode == "ht_33kv" ? 33.0 : null);

        var inv = SelectInverterFleet(targetKw, req.SystemType, isThreePhase);

        double vOcCold = mod.VOc * (1.0 + (mod.TempCoeffVoc / 100.0) * (tMin - 25.0));
        double vMpHot = mod.VMp * (1.0 + (mod.TempCoeffPMax / 100.0) * (tMax + 22.0 - 25.0));

        int maxSeries = Math.Max(1, (int)Math.Floor(inv.MaxDcV / vOcCold));
        int minSeries = Math.Max(1, (int)Math.Ceiling(inv.MpptMinV / Math.Max(vMpHot, 1.0)));
        int idealSeries = (int)Math.Round((inv.MpptMinV + inv.MpptMaxV) * 0.52 / mod.VMp);
        idealSeries = Math.Max(minSeries, Math.Min(maxSeries, idealSeries));

        int totalModulesNeeded = Math.Max(2, (int)Math.Ceiling((targetKw * 1000.0) / mod.PMp));
        int modulesPerString, totalStrings;
        if (totalModulesNeeded <= maxSeries && totalModulesNeeded >= minSeries)
        {
            modulesPerString = totalModulesNeeded;
            totalStrings = 1;
        }
        else
        {
            (double, int) bestScore = (1e9, int.MaxValue);
            modulesPerString = idealSeries;
            totalStrings = Math.Max(1, (int)Math.Round(totalModulesNeeded / (double)idealSeries));
            int searchMin = Math.Max(minSeries, Math.Min(maxSeries, (int)Math.Round(idealSeries * 0.72)));

            for (int mps = searchMin; mps <= maxSeries; mps++)
            {
                int f = Math.Max(1, (int)Math.Floor(totalModulesNeeded / (double)mps));
                int c = Math.Max(1, (int)Math.Ceiling(totalModulesNeeded / (double)mps));
                foreach (int st in new[] { f, c })
                {
                    int prod = st * mps;
                    double diff = Math.Abs(prod - totalModulesNeeded);
                    double penalty = diff + (prod < totalModulesNeeded ? 0.4 : 0.0) + (0.12 * Math.Abs(mps - idealSeries));
                    var score = (Math.Round(penalty, 2), Math.Abs(mps - idealSeries));
                    if (score.Item1 < bestScore.Item1 || (score.Item1 == bestScore.Item1 && score.Item2 < bestScore.Item2))
                    {
                        bestScore = score;
                        modulesPerString = mps;
                        totalStrings = st;
                    }
                }
            }
        }

        int actualModules = totalStrings * modulesPerString;
        double actualDcKwp = Math.Round((actualModules * mod.PMp) / 1000.0, 2);

        double dcAcRatio = actualDcKwp / Math.Max(inv.TotalAcKw, 0.1);
        if (dcAcRatio > 1.35 || dcAcRatio < 0.85)
        {
            inv = SelectInverterFleet(actualDcKwp / 1.15, req.SystemType, isThreePhase);
            dcAcRatio = actualDcKwp / Math.Max(inv.TotalAcKw, 0.1);
        }

        double stringVocStc = Math.Round(modulesPerString * mod.VOc, 1);
        double stringVocCold = Math.Round(modulesPerString * vOcCold, 1);
        double stringVmpStc = Math.Round(modulesPerString * mod.VMp, 1);
        double stringVmpHot = Math.Round(modulesPerString * vMpHot, 1);

        double annualGenKwh = Math.Round(sim.SpecificYieldKwhPerKwp * actualDcKwp, 1);
        double dailyAvgKwh = Math.Round(annualGenKwh / 365.0, 2);
        var monthlyGeneration = sim.Monthly1KwKwh
            .Select((v, i) => new { month = MonthNames[i], kwh = Math.Round(v * actualDcKwp, 1) })
            .ToArray();

        double prPct = Math.Round((sim.SpecificYieldKwhPerKwp / Math.Max(sim.AnnualPoaKwhM2, 1.0)) * 100.0, 1);
        double cufPct = Math.Round((annualGenKwh / (actualDcKwp * 8760.0)) * 100.0, 1);

        // BESS sizing
        bool bessRequired = req.SystemType is "off_grid" or "hybrid" || req.IncludeBessForOngrid;
        object bessResult;
        double bessBusV = 0;
        double bessMaxDischargeA = 0;

        if (bessRequired)
        {
            double backupKwhTarget = req.SizingMode == "by_load"
                ? req.DailyLoadKwh * (req.NightBackupSharePct / 100.0) * req.AutonomyDays
                : actualDcKwp * (req.SystemType == "off_grid" ? 0.65 : 0.50) * req.BackupHours * (req.SystemType == "off_grid" ? req.AutonomyDays : 1.0);

            double dod = req.BessChemistry == "lfp" ? 0.85 : 0.50;
            double usableKwh = backupKwhTarget / 0.93;
            double grossKwh = usableKwh / dod;

            bessBusV = actualDcKwp <= 3.0 ? 24 :
                       actualDcKwp <= 12.0 ? (req.BessChemistry == "lead_acid" ? 48 : 51.2) :
                       actualDcKwp <= 30.0 ? (req.BessChemistry == "lead_acid" ? 120 : 102.4) :
                       actualDcKwp <= 150.0 ? (req.BessChemistry == "lfp" ? 512.0 : 360.0) :
                       (req.BessChemistry == "lfp" ? 768.0 : 600.0);

            int totalAh = (int)Math.Ceiling((grossKwh * 1000.0) / bessBusV);
            double installedKwh;
            string configStr;

            if (grossKwh <= 25.0 && req.BessChemistry == "lead_acid")
            {
                int stdUnitAh = totalAh <= 200 ? 150 : 200;
                int seriesCnt = (int)(bessBusV / 12.0);
                int parallelCnt = Math.Max(1, (int)Math.Ceiling(totalAh / (double)stdUnitAh));
                configStr = $"{seriesCnt}S × {parallelCnt}P (12V {stdUnitAh}Ah C10 Solar Tubular)";
                installedKwh = Math.Round((seriesCnt * 12.0 * parallelCnt * stdUnitAh) / 1000.0, 2);
            }
            else if (grossKwh <= 50.0)
            {
                double unitKwh = grossKwh <= 20.0 ? 5.12 : 10.24;
                int modulesCnt = Math.Max(1, (int)Math.Ceiling(grossKwh / unitKwh));
                installedKwh = Math.Round(modulesCnt * unitKwh, 2);
                configStr = $"{modulesCnt} × {unitKwh} kWh LFP Battery Modules ({bessBusV}V DC Bus)";
            }
            else
            {
                double rackKwh = grossKwh <= 300.0 ? 102.4 : 215.0;
                int racksCnt = Math.Max(1, (int)Math.Ceiling(grossKwh / rackKwh));
                installedKwh = Math.Round(racksCnt * rackKwh, 1);
                configStr = $"{racksCnt} × {rackKwh} kWh HV LFP BESS Racks/Cabinets ({(int)bessBusV}V DC, Liquid/Air Cooled + EMS)";
            }

            bessMaxDischargeA = Math.Round((inv.TotalAcKw * 1000.0) / (bessBusV * 0.92), 1);
            string cRate = req.BessChemistry == "lfp" ? "0.5C (Standard)" : "0.1C (C10 Solar Tubular)";

            bessResult = new
            {
                required = true,
                reason = req.SystemType == "off_grid"
                    ? "Mandatory for standalone Off-Grid power supply"
                    : (req.SystemType == "hybrid" ? "Recommended for Hybrid solar self-consumption & backup" : "Optional Peak-Shaving / Backup BESS enabled"),
                chemistry = req.BessChemistry == "lfp" ? "LiFePO4 (LFP) Lithium" : "C10 Tubular Lead-Acid",
                dod_pct = (int)(dod * 100),
                system_voltage_v = bessBusV,
                usable_kwh = Math.Round(usableKwh, 2),
                recommended_gross_kwh = Math.Round(grossKwh, 2),
                installed_kwh = installedKwh,
                total_ah_at_bus_v = totalAh,
                configuration = configStr,
                max_discharge_current_a = bessMaxDischargeA,
                c_rate = cRate,
                bms_pcs_note = installedKwh >= 100
                    ? "Integrated Smart BMS + Bidirectional PCS + Fire Suppression"
                    : "Smart BMS with CAN/RS485 Inverter Communication"
            };
        }
        else
        {
            bessResult = new
            {
                required = false,
                reason = "Standard Grid-Tied On-Grid system exports surplus directly to DISCOM grid (Net Metering). Enable 'Include BESS for On-Grid' if peak-shaving or backup is needed.",
                chemistry = "N/A",
                dod_pct = 0,
                system_voltage_v = 0,
                usable_kwh = 0,
                recommended_gross_kwh = 0,
                installed_kwh = 0,
                total_ah_at_bus_v = 0,
                configuration = "No Battery Bank Required",
                max_discharge_current_a = 0,
                c_rate = "N/A",
                bms_pcs_note = "Grid-synchronized anti-islanding protection active per IEEE 1547 / CEA"
            };
        }

        // Cables
        var cables = new List<object>();

        var strCab = SelectCable(1.25 * mod.ISc, stringVmpStc, req.DcStringLengthM, "Cu", false, 1.5, 4.0);
        cables.Add(new
        {
            circuit = "PV String to AJB / Inverter MPPT",
            cable_type = $"1C × {strCab.SizeMm2} mm² TUV EN 50618 Solar DC Cable (Red/Black, 1.5 kV DC)",
            runs = $"{totalStrings} string pairs ({strCab.Runs} run/string)",
            size_mm2 = strCab.SizeMm2,
            material = strCab.Material,
            design_current_a = strCab.DesignCurrentA,
            total_ampacity_a = strCab.TotalAmpacityA,
            voltage_drop_v = strCab.VoltageDropV,
            voltage_drop_pct = strCab.VoltageDropPct,
            standard = "EN 50618 / IEC 62930"
        });

        if (actualDcKwp >= 20.0)
        {
            int stringsPerAjb = Math.Min(totalStrings, 16);
            int ajbCount = Math.Max(1, (int)Math.Ceiling(totalStrings / (double)stringsPerAjb));
            double ajbDesignI = 1.25 * stringsPerAjb * mod.ISc;
            var dcMain = SelectCable(ajbDesignI, stringVmpStc, req.DcMainLengthM, ajbDesignI <= 120 ? "Cu" : "Al", false, 1.5, 10.0);
            cables.Add(new
            {
                circuit = $"AJB/SCB to Inverter DC Input ({ajbCount} AJBs)",
                cable_type = $"1C × {dcMain.SizeMm2} mm² XLPE Armoured {dcMain.Material} DC Cable (+/-)",
                runs = $"{dcMain.Runs} run(s) per AJB × {ajbCount}",
                size_mm2 = dcMain.SizeMm2,
                material = dcMain.Material,
                design_current_a = dcMain.DesignCurrentA,
                total_ampacity_a = dcMain.TotalAmpacityA,
                voltage_drop_v = dcMain.VoltageDropV,
                voltage_drop_pct = dcMain.VoltageDropPct,
                standard = "IS 7098 (Part 1) / IEC 60364"
            });
        }

        if (bessRequired)
        {
            var battCab = SelectCable(bessMaxDischargeA * 1.15, bessBusV, req.BatteryCableLengthM, "Cu", false, 1.0, 16.0);
            cables.Add(new
            {
                circuit = "Battery Bank / BESS Rack to Inverter/PCS",
                cable_type = $"1C × {battCab.SizeMm2} mm² Flexible FRLS Copper Cable (+ / -)",
                runs = $"{battCab.Runs} run(s) per polarity",
                size_mm2 = battCab.SizeMm2,
                material = battCab.Material,
                design_current_a = battCab.DesignCurrentA,
                total_ampacity_a = battCab.TotalAmpacityA,
                voltage_drop_v = battCab.VoltageDropV,
                voltage_drop_pct = battCab.VoltageDropPct,
                standard = "IS 694 / IEC 60227"
            });
        }

        const double pf = 0.95;
        double unitAcI = isThreePhase
            ? (inv.UnitKw * 1000.0) / (Math.Sqrt(3) * 415.0 * pf)
            : (inv.UnitKw * 1000.0) / (230.0 * pf);
        string coreLabel = isThreePhase ? (inv.UnitKw <= 50 ? "4C" : "3.5C") : "3C";
        string acMat = (isThreePhase && actualDcKwp > 30) ? "Al" : "Cu";

        var invAc = SelectCable(unitAcI * 1.15, acLineVoltage, req.AcCableLengthM, acMat, isThreePhase, 2.0, isThreePhase ? 6.0 : 4.0);
        cables.Add(new
        {
            circuit = $"Inverter AC Output to ACDB / LT Panel ({inv.Count} unit{(inv.Count > 1 ? "s" : "")})",
            cable_type = $"{coreLabel} × {invAc.SizeMm2} mm² XLPE Armoured {invAc.Material} Cable",
            runs = $"{invAc.Runs} run(s) per inverter",
            size_mm2 = invAc.SizeMm2,
            material = invAc.Material,
            design_current_a = invAc.DesignCurrentA,
            total_ampacity_a = invAc.TotalAmpacityA,
            voltage_drop_v = invAc.VoltageDropV,
            voltage_drop_pct = invAc.VoltageDropPct,
            standard = "IS 7098 (Part 1) / IS 1554"
        });

        if (actualDcKwp >= 30.0 || htVoltageKv is not null)
        {
            double totalLtI = (inv.TotalAcKw * 1000.0) / (Math.Sqrt(3) * 415.0 * pf);
            var ltMain = SelectCable(totalLtI * 1.10, 415.0, Math.Max(15.0, req.AcCableLengthM * 0.6), "Al", true, 1.5, 25.0);
            cables.Add(new
            {
                circuit = "Main ACDB / LT Panel to Grid Point / IDT Primary",
                cable_type = $"3.5C × {ltMain.SizeMm2} mm² XLPE Armoured Al Cable",
                runs = $"{ltMain.Runs} parallel run(s)",
                size_mm2 = ltMain.SizeMm2,
                material = ltMain.Material,
                design_current_a = ltMain.DesignCurrentA,
                total_ampacity_a = ltMain.TotalAmpacityA,
                voltage_drop_v = ltMain.VoltageDropV,
                voltage_drop_pct = ltMain.VoltageDropPct,
                standard = "IS 7098 (Part 1)"
            });
        }

        if (htVoltageKv is not null)
        {
            double htI = (inv.TotalAcKw * 1000.0) / (Math.Sqrt(3) * htVoltageKv.Value * 1000.0 * pf);
            double htSize = htVoltageKv.Value == 11.0 ? 95.0 : 120.0;
            cables.Add(new
            {
                circuit = $"HT Evacuation ({(int)htVoltageKv.Value} kV Transformer Secondary to Grid Metering Yard)",
                cable_type = $"3C × {(int)htSize} mm² {(int)htVoltageKv.Value} kV(E) XLPE Armoured Al HT Cable",
                runs = "1 run (earthed grade)",
                size_mm2 = htSize,
                material = "Al",
                design_current_a = Math.Round(htI * 1.15, 1),
                total_ampacity_a = 210.0,
                voltage_drop_v = Math.Round(htI * 0.25 * 0.1, 2),
                voltage_drop_pct = 0.15,
                standard = "IS 7098 (Part 2) / CEA Technical Standards"
            });
        }

        // Earthing & Protection
        int dcPits, acPits, laPits, trPits;
        string earthingElectrode, dcEarthCond, acEarthCond, laDownCond, laSystem;
        if (actualDcKwp <= 10.0)
        {
            dcPits = 1; acPits = 1; laPits = 1; trPits = 0;
            earthingElectrode = "Copper-Bonded Rod (17.2 mm × 3 m) with Backfill Compound";
            dcEarthCond = "10 mm² Cu Green-Yellow (PV Structure & DC SPD)";
            acEarthCond = "10 mm² Cu Green-Yellow (Inverter Body & ACDB)";
            laDownCond = "16 mm² Cu Insulated Down Conductor";
            laSystem = "Single Copper Spike / Franklin Air Terminal (Coverage ~15 m radius)";
        }
        else if (actualDcKwp <= 100.0)
        {
            dcPits = 2; acPits = 2; laPits = 2; trPits = 0;
            earthingElectrode = "GI / Copper-Bonded Pipe Electrode (50 mm dia × 3 m, IS 3043)";
            dcEarthCond = "25 × 3 mm GI Strip (Structure Grid) + 16 mm² Cu to DC SPD";
            acEarthCond = "25 × 3 mm GI Strip / 16 mm² Cu (Inverter & LT Panel)";
            laDownCond = "25 × 3 mm GI Strip / 25 mm² Cu Down Conductor";
            laSystem = "ESE (Early Streamer Emission) Lightning Arrester (Level III, 45–60 m radius)";
        }
        else
        {
            dcPits = Math.Max(4, (int)Math.Ceiling(actualDcKwp / 100.0) * 2);
            acPits = Math.Max(2, inv.Count);
            laPits = Math.Max(2, (int)Math.Ceiling(actualDcKwp / 250.0) * 2);
            trPits = htVoltageKv is not null ? 4 : 0;
            earthingElectrode = "GI / Copper-Bonded Chemical Earth Pit (80 mm × 3 m, IS 3043, <1 Ω grid)";
            dcEarthCond = "25 × 6 mm HDG GI Strip (Equipotential Array Grid)";
            acEarthCond = "50 × 6 mm HDG GI Strip (Inverter, LT Panel & Transformer Body)";
            laDownCond = "25 × 6 mm GI / Copper Strip with Test Link";
            laSystem = $"{Math.Max(1, (int)Math.Ceiling(actualDcKwp / 350.0))} × ESE Lightning Arrester(s) on 6 m Mast (IEC 62305)";
        }

        int totalEarthPits = dcPits + acPits + laPits + trPits;

        int dcFuseA = NextStandardBreaker(1.56 * mod.ISc);
        int dcIsoA = NextStandardBreaker(1.25 * totalStrings * mod.ISc / Math.Max(inv.Count, 1));
        int acBreakerUnitA = NextStandardBreaker(unitAcI * 1.25);
        double totalAcI = (inv.TotalAcKw * 1000.0) / ((isThreePhase ? Math.Sqrt(3) * 415.0 : 230.0) * pf);
        int mainAcBreakerA = NextStandardBreaker(totalAcI * 1.25);
        string mainBreakerType = mainAcBreakerA <= 63 ? "MCB" : (mainAcBreakerA <= 630 ? "MCCB" : "ACB");

        double moduleAreaM2 = actualModules * mod.AreaM2;
        double groundMult = req.MountingType == "tin_shed" ? 1.35 : (req.MountingType == "rcc_roof" ? 1.75 : 2.2);
        double requiredAreaSqft = Math.Round(moduleAreaM2 * groundMult * 10.764, 0);

        var response = new
        {
            success = true,
            summary = new
            {
                system_type = req.SystemType,
                location_name = locName,
                latitude = lat,
                longitude = lon,
                tilt_deg = tilt,
                azimuth_deg = azimuth,
                irradiance_source = sim.IrradianceSource,
                recommended_dc_kwp = actualDcKwp,
                recommended_ac_kw = inv.TotalAcKw,
                dc_ac_ratio = Math.Round(dcAcRatio, 2),
                grid_interface = gridMode.ToUpperInvariant().Replace("_", " "),
                specific_yield_kwh_kwp_yr = Math.Round(sim.SpecificYieldKwhPerKwp, 1),
                daily_avg_generation_kwh = dailyAvgKwh,
                annual_generation_kwh = annualGenKwh,
                performance_ratio_pct = prPct,
                cuf_pct = cufPct,
                required_area_sqft = requiredAreaSqft,
                co2_offset_tonnes_yr = Math.Round(annualGenKwh * 0.00082, 2)
            },
            pv_array = new
            {
                module_name = mod.Name,
                module_wp = mod.PMp,
                total_modules = actualModules,
                modules_per_string = modulesPerString,
                total_strings = totalStrings,
                string_voc_stc_v = stringVocStc,
                string_voc_cold_v = stringVocCold,
                string_vmp_stc_v = stringVmpStc,
                string_vmp_hot_v = stringVmpHot,
                inverter_max_dc_v = inv.MaxDcV,
                inverter_mppt_window_v = $"{inv.MpptMinV}V – {inv.MpptMaxV}V",
                voc_safety_ok = stringVocCold <= inv.MaxDcV,
                mppt_window_ok = stringVmpHot >= inv.MpptMinV && stringVmpStc <= inv.MpptMaxV
            },
            inverter = new
            {
                topology_label = inv.TopologyLabel,
                count = inv.Count,
                unit_rating_kw = inv.UnitKw,
                total_ac_kw = inv.TotalAcKw,
                mppts_per_unit = inv.MpptsPerUnit,
                phase = isThreePhase ? "3-Phase (415V)" : "1-Phase (230V)",
                transformer_note = htVoltageKv is not null
                    ? $"Step-up Inverter Duty Transformer required: {(int)(Math.Ceiling(inv.TotalAcKw / 100.0) * 100)} kVA, 415V/{(int)htVoltageKv.Value} kV (Dyn11)"
                    : "Direct LT grid synchronization (No step-up transformer required)"
            },
            bess = bessResult,
            cables,
            earthing_and_protection = new
            {
                standard = "IS 3043 (Earthing) / IS/IEC 62305 (Lightning) / CEA Safety Regulations",
                total_earth_pits = totalEarthPits,
                dc_earth_pits = dcPits,
                ac_earth_pits = acPits,
                la_earth_pits = laPits,
                transformer_earth_pits = trPits,
                electrode_spec = earthingElectrode,
                dc_earthing_conductor = dcEarthCond,
                ac_earthing_conductor = acEarthCond,
                la_down_conductor = laDownCond,
                lightning_protection = laSystem,
                target_earth_resistance_ohm = actualDcKwp > 50 ? "< 1.0 Ω (Grid) / < 2.0 Ω (Individual Pit)" : "< 2.0 Ω (Individual Pit)",
                protection_devices = new[]
                {
                    new { item = "DC String Fuse (gPV)", spec = $"{dcFuseA}A, {inv.MaxDcV}V DC (per string + & -)" },
                    new { item = "DC SPD (Surge Protection)", spec = $"Type II (or Type I+II), {inv.MaxDcV}V DC, In=20kA / Imax=40kA" },
                    new { item = "DC Isolator / Load Break Switch", spec = $"{dcIsoA}A, {inv.MaxDcV}V DC, IP65" },
                    new { item = "Per-Inverter AC Breaker", spec = $"{acBreakerUnitA}A {(isThreePhase ? "4P" : "2P")} MCB/MCCB" },
                    new { item = $"Main AC Incomer ({mainBreakerType})", spec = $"{mainAcBreakerA}A {(isThreePhase ? "4P" : "2P")} {mainBreakerType} (36kA/50kA breaking capacity for >50kW)" },
                    new { item = "AC SPD", spec = $"Type II (Type I+II at main panel), {(isThreePhase ? "3P+N (440V)" : "1P+N (275V)")}" },
                    new { item = "Metering", spec = req.SystemType != "off_grid" ? "Bi-directional Net Meter (LT) / 0.2s Class ABT Meter (HT >100kW)" : "Solar Generation & Load Energy Meter" }
                }
            },
            monthly_generation = monthlyGeneration
        };

        return JsonSerializer.Serialize(response);
    }

    private UnitSimResult SimulateUnitKwpCached(
        double lat, double lon, double alt, double tilt, double azimuth,
        string mountingType, double tempCoeffPmax, string systemType,
        double tMin, double tMax)
    {
        string key = $"{lat}|{lon}|{alt}|{tilt}|{azimuth}|{mountingType}|{tempCoeffPmax}|{systemType}|{tMin}|{tMax}";
        return _simCache.GetOrAdd(key, _ => Run8760Simulation(lat, lon, alt, tilt, azimuth, mountingType, tempCoeffPmax, systemType, tMin, tMax));
    }

    private static UnitSimResult Run8760Simulation(
        double lat, double lon, double alt, double tilt, double azimuth,
        string mountingType, double tempCoeffPmax, string systemType,
        double tMin, double tMax)
    {
        const double deg2Rad = Math.PI / 180.0;
        double latRad = lat * deg2Rad;
        double tiltRad = tilt * deg2Rad;
        double surfAzRad = azimuth * deg2Rad; // 180 = South

        // Ineichen altitude parameters (matching pvlib.clearsky.ineichen)
        double fh1 = Math.Exp(-alt / 8000.0);
        double fh2 = Math.Exp(-alt / 1250.0);
        const double tl = 3.95; // Calibrated to match pvlib Ineichen turbidity table for India
        double cg1 = 5.09e-5 * alt + 0.868;
        double cg2 = 3.92e-5 * alt + 0.0387;
        double a1 = cg1 * 1366.1;

        // SAPM thermal params (open_rack_glass_glass vs close_mount_glass_glass)
        bool isTin = mountingType == "tin_shed";
        double sapmA = isTin ? -2.98 : -3.47;
        double sapmB = isTin ? -0.0471 : -0.0594;
        double sapmDeltaT = isTin ? 1.0 : 3.0;
        const double windSpeed = 1.8;

        // PVWatts losses & inverter efficiency
        double soiling = isTin ? 3.5 : 2.5;
        double[] losses = [soiling, 1.5, 0.0, 1.8, 1.5, 0.5, 1.2, 0.5, 0.5, 1.0];
        double keepFrac = 1.0;
        foreach (double l in losses) keepFrac *= (1.0 - l / 100.0);
        double invEff = systemType == "on_grid" ? 0.975 : (systemType == "hybrid" ? 0.955 : 0.935);

        double[] monthly1Kw = new double[12];
        double annualPoa = 0.0;
        double specificYield = 0.0;

        int doy = 0;
        for (int m = 0; m < 12; m++)
        {
            double clearness = IndiaMonthlyClearness[m];
            double dniFactor = Math.Pow(clearness, 1.18);

            for (int d = 0; d < DaysInMonth[m]; d++)
            {
                doy++;
                // Spencer solar declination & equation of time (radians / minutes)
                double b = 2.0 * Math.PI * (doy - 1) / 365.0;
                double decl = 0.006918 - 0.399912 * Math.Cos(b) + 0.070257 * Math.Sin(b)
                            - 0.006758 * Math.Cos(2 * b) + 0.000907 * Math.Sin(2 * b)
                            - 0.002697 * Math.Cos(3 * b) + 0.00148 * Math.Sin(3 * b);
                double eotMin = 229.18 * (0.000075 + 0.001868 * Math.Cos(b) - 0.032077 * Math.Sin(b)
                                        - 0.014615 * Math.Cos(2 * b) - 0.040849 * Math.Sin(2 * b));
                double dniExtra = 1367.0 * (1.00011 + 0.034221 * Math.Cos(b) + 0.00128 * Math.Sin(b)
                                          + 0.000719 * Math.Cos(2 * b) + 0.000077 * Math.Sin(2 * b));

                for (int hour = 0; hour < 24; hour++)
                {
                    // Solar time at IST (UTC+5:30 -> 82.5°E standard meridian)
                    double solarTimeHr = hour + 0.5 + (4.0 * (lon - 82.5) + eotMin) / 60.0;
                    double hourAngle = (solarTimeHr - 12.0) * 15.0 * deg2Rad;

                    double cosZ = Math.Sin(latRad) * Math.Sin(decl) + Math.Cos(latRad) * Math.Cos(decl) * Math.Cos(hourAngle);
                    if (cosZ <= 0.01) continue;

                    double zenithRad = Math.Acos(Math.Clamp(cosZ, -1.0, 1.0));
                    double zenithDeg = zenithRad / deg2Rad;
                    if (zenithDeg >= 89.5) continue;

                    // Kasten-Young airmass
                    double am = 1.0 / (cosZ + 0.50572 * Math.Pow(96.07995 - zenithDeg, -1.6364));

                    // Ineichen clear-sky GHI & DNI
                    double ghiClear = Math.Max(0.0, a1 * cosZ * Math.Exp(-cg2 * am * (fh1 + fh2 * (tl - 1.0))) * Math.Exp(0.01 * Math.Pow(am, 1.8)));
                    double bDisc = 0.664 + 0.163 / fh1;
                    double dniClear = Math.Max(0.0, bDisc * dniExtra * Math.Exp(-0.09 * am * (tl - 1.0)));
                    dniClear = Math.Min(dniClear, ghiClear / Math.Max(cosZ, 0.05));

                    double ghi = ghiClear * clearness;
                    double dni = dniClear * dniFactor;
                    double dhi = Math.Max(0.0, ghi - dni * cosZ);

                    // Solar azimuth (pvlib convention: 0=N, 90=E, 180=S, 270=W)
                    double sinZ = Math.Sqrt(Math.Max(0.0, 1.0 - cosZ * cosZ));
                    double cosAz = (Math.Sin(decl) - Math.Sin(latRad) * cosZ) / Math.Max(Math.Cos(latRad) * sinZ, 1e-6);
                    double azRad = Math.Acos(Math.Clamp(cosAz, -1.0, 1.0));
                    if (hourAngle > 0) azRad = 2.0 * Math.PI - azRad;

                    // AOI & Hay-Davies tilted POA transposition
                    double cosAoi = cosZ * Math.Cos(tiltRad) + sinZ * Math.Sin(tiltRad) * Math.Cos(azRad - surfAzRad);
                    double rb = Math.Max(0.0, cosAoi) / Math.Max(cosZ, 0.087);
                    double poaBeam = dni * Math.Max(0.0, cosAoi);

                    double ai = Math.Clamp(dni / Math.Max(dniExtra, 1.0), 0.0, 1.0);
                    double skyView = (1.0 + Math.Cos(tiltRad)) / 2.0;
                    double poaSkyDiffuse = dhi * (ai * rb + (1.0 - ai) * skyView);
                    double poaGround = ghi * 0.20 * ((1.0 - Math.Cos(tiltRad)) / 2.0);

                    double poaGlobal = Math.Max(0.0, poaBeam + poaSkyDiffuse + poaGround);
                    if (poaGlobal <= 0) continue;

                    double diurnal = 0.5 - 0.5 * Math.Cos(2.0 * Math.PI * (hour - 5.0) / 24.0);
                    double tAmb = ((tMin + tMax) / 2.0) - 6.0 + 12.0 * diurnal;

                    // SAPM cell temperature
                    double tMod = poaGlobal * Math.Exp(sapmA + sapmB * windSpeed) + tAmb;
                    double tCell = tMod + (poaGlobal / 1000.0) * sapmDeltaT;

                    // PVWatts DC -> AC
                    double dcW = (poaGlobal / 1000.0) * 1000.0 * (1.0 + (tempCoeffPmax / 100.0) * (tCell - 25.0));
                    double acKwh = Math.Max(0.0, dcW * keepFrac * invEff) / 1000.0;

                    annualPoa += poaGlobal / 1000.0;
                    specificYield += acKwh;
                    monthly1Kw[m] += acKwh;
                }
            }
        }

        return new UnitSimResult(specificYield, annualPoa, monthly1Kw, "Ineichen ClearSky (India Cloud-Calibrated)");
    }

    private sealed record CableSelection(double SizeMm2, int Runs, string Material, double DesignCurrentA, double TotalAmpacityA, double VoltageDropV, double VoltageDropPct);

    private static CableSelection SelectCable(
        double designCurrentA, double voltageV, double lengthM, string material,
        bool isThreePhase, double maxVdropPct, double minSizeMm2 = 4.0, double powerFactor = 0.95)
    {
        double rho = material == "Cu" ? 0.0178 : 0.0282;
        const double derate = 0.85;

        var candidates = StandardCables
            .Where(c => c.SizeMm2 >= minSizeMm2 && (material != "Al" || c.AlAmp > 0))
            .ToArray();

        for (int runs = 1; runs <= 12; runs++)
        {
            double curPerRun = designCurrentA / runs;
            foreach (var row in candidates)
            {
                double baseAmp = material == "Cu" ? row.CuAmp : row.AlAmp;
                double deratedAmp = baseAmp * derate;
                if (deratedAmp < curPerRun) continue;

                double vDrop = isThreePhase
                    ? (Math.Sqrt(3) * lengthM * curPerRun * rho * powerFactor) / row.SizeMm2
                    : (2.0 * lengthM * curPerRun * rho) / row.SizeMm2;
                double vDropPct = (vDrop / Math.Max(voltageV, 1.0)) * 100.0;

                if (vDropPct <= maxVdropPct)
                {
                    return new CableSelection(
                        row.SizeMm2, runs, material,
                        Math.Round(designCurrentA, 1),
                        Math.Round(deratedAmp * runs, 1),
                        Math.Round(vDrop, 2),
                        Math.Round(vDropPct, 2));
                }
            }
        }

        var last = candidates[^1];
        double maxAmp = material == "Cu" ? last.CuAmp : last.AlAmp;
        int fbRuns = Math.Max(1, (int)Math.Ceiling(designCurrentA / (maxAmp * derate)));
        double fbCur = designCurrentA / fbRuns;
        double fbDrop = ((isThreePhase ? Math.Sqrt(3) : 2.0) * lengthM * fbCur * rho) / last.SizeMm2;
        return new CableSelection(
            last.SizeMm2, fbRuns, material,
            Math.Round(designCurrentA, 1),
            Math.Round(maxAmp * derate * fbRuns, 1),
            Math.Round(fbDrop, 2),
            Math.Round((fbDrop / Math.Max(voltageV, 1.0)) * 100.0, 2));
    }

    private static int NextStandardBreaker(double currentA)
    {
        int[] ratings = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
        foreach (int r in ratings)
        {
            if (r >= currentA) return r;
        }
        return (int)(Math.Ceiling(currentA / 100.0) * 100);
    }

    private sealed record InverterFleet(int Count, double UnitKw, double TotalAcKw, double MaxDcV, double MpptMinV, double MpptMaxV, int MpptsPerUnit, int StringsPerMppt, string TopologyLabel);

    private static InverterFleet SelectInverterFleet(double targetAcKw, string systemType, bool isThreePhase)
    {
        if (!isThreePhase && targetAcKw <= 10.0)
        {
            double[] std = [1, 2, 3, 4, 5, 6, 8, 10];
            double rated = std.FirstOrDefault(r => r >= targetAcKw * 0.92, 10.0);
            double mpptMin = rated <= 3 ? 60 : (rated <= 6 ? 90 : 180);
            return new InverterFleet(
                1, rated, rated,
                rated <= 6 ? 600 : 1000,
                mpptMin,
                rated <= 6 ? 520 : 850,
                rated <= 3 ? 1 : 2,
                rated <= 5 ? 1 : 2,
                systemType != "off_grid"
                    ? "Single-Phase String/Hybrid Inverter (230V AC)"
                    : "Single-Phase Off-Grid MPPT Inverter (230V AC)");
        }

        if (targetAcKw <= 125.0)
        {
            double[] std = [8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 110, 125];
            double rated = std.FirstOrDefault(r => r >= targetAcKw * 0.90, 125.0);
            int mppts = rated <= 25 ? 2 : (rated <= 60 ? 4 : (rated <= 80 ? 6 : 9));
            return new InverterFleet(
                1, rated, rated, 1100, 200, 950, mppts, 2,
                systemType == "on_grid" ? "3-Phase String Inverter (415V LT)" : "3-Phase Hybrid / Off-Grid PCS (415V AC)");
        }

        if (targetAcKw <= 350.0)
        {
            double unitKw = targetAcKw <= 220 ? 100.0 : 125.0;
            int count = Math.Max(2, (int)Math.Ceiling((targetAcKw * 0.92) / unitKw));
            return new InverterFleet(
                count, unitKw, Math.Round(count * unitKw, 1), 1100, 200, 950, 9, 2,
                "Multi-Unit 3-Phase String Inverters (1100V DC / 415V AC)");
        }

        double uKw = targetAcKw >= 500 ? 250.0 : 125.0;
        int cnt = Math.Max(2, (int)Math.Ceiling((targetAcKw * 0.95) / uKw));
        bool is1500v = uKw >= 250.0;
        return new InverterFleet(
            cnt, uKw, Math.Round(cnt * uKw, 1),
            is1500v ? 1500 : 1100,
            is1500v ? 500 : 200,
            is1500v ? 1350 : 950,
            is1500v ? 12 : 9, 2,
            is1500v ? "1500V DC Utility String Inverter Fleet + HT Evacuation" : "Multi-String Inverter Fleet");
    }
}
