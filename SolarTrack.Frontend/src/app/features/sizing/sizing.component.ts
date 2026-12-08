import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { jsPDF } from 'jspdf';
import { Subject, Subscription, debounceTime, switchMap, catchError, of } from 'rxjs';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { SizingService } from './sizing.service';
import {
  BessChemistry,
  GridVoltageMode,
  LocationPreset,
  ModulePreset,
  MountingType,
  SizingMode,
  SizingRequestPayload,
  SizingResponse,
  SystemType
} from './sizing.model';

@Component({
  selector: 'app-sizing',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  templateUrl: './sizing.component.html',
  styleUrls: ['./sizing.component.scss']
})
export class SizingComponent implements OnInit, OnDestroy {
  private sizingService = inject(SizingService);
  private calcTrigger$ = new Subject<void>();
  private calcSub?: Subscription;

  // Service status & presets
  pvlibStatus = signal<'checking' | 'online' | 'offline'>('checking');
  pvlibVersion = signal<string>('');
  locations = signal<LocationPreset[]>([]);
  modules = signal<ModulePreset[]>([]);

  // Form inputs (1 kW to 1000 kW / 1 MW)
  systemType = signal<SystemType>('on_grid');
  sizingMode = signal<SizingMode>('by_capacity');
  targetCapacityKw = signal<number>(10);
  dailyLoadKwh = signal<number>(40);
  peakLoadKw = signal<number>(8);
  nightBackupSharePct = signal<number>(40);

  locationKey = signal<string>('bhubaneswar');
  useCustomCoords = signal<boolean>(false);
  customLat = signal<number>(20.2961);
  customLon = signal<number>(85.8245);
  tiltDeg = signal<number | null>(null);
  azimuthDeg = signal<number>(180);
  mountingType = signal<MountingType>('rcc_roof');
  usePvgis = signal<boolean>(false);

  modulePreset = signal<string>('topcon_580');

  includeBessForOngrid = signal<boolean>(false);
  bessChemistry = signal<BessChemistry>('lfp');
  autonomyDays = signal<number>(1.0);
  backupHours = signal<number>(6);

  dcStringLengthM = signal<number>(25);
  dcMainLengthM = signal<number>(20);
  acCableLengthM = signal<number>(30);
  batteryCableLengthM = signal<number>(4);

  gridVoltageMode = signal<GridVoltageMode>('auto');
  showAdvancedParams = signal<boolean>(false);

  // Execution & Results
  isCalculating = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  result = signal<SizingResponse | null>(null);
  activeSection = signal<'all' | 'pv' | 'bess' | 'cables' | 'earthing'>('all');

  readonly capacityQuickPresets = [
    { label: '1kW', kw: 1 },
    { label: '3kW', kw: 3 },
    { label: '5kW', kw: 5 },
    { label: '10kW', kw: 10 },
    { label: '25kW', kw: 25 },
    { label: '50kW', kw: 50 },
    { label: '100kW', kw: 100 },
    { label: '250kW', kw: 250 },
    { label: '500kW', kw: 500 },
    { label: '1MW', kw: 1000 }
  ];

  maxMonthlyKwh = computed(() => {
    const res = this.result();
    if (!res || !res.monthly_generation.length) return 1;
    return Math.max(...res.monthly_generation.map(m => m.kwh), 1);
  });

  ngOnInit(): void {
    this.calcSub = this.calcTrigger$
      .pipe(
        debounceTime(200),
        switchMap(() => {
          this.isCalculating.set(true);
          this.errorMessage.set(null);
          return this.sizingService.calculate(this.buildPayload()).pipe(
            catchError((err) => {
              this.isCalculating.set(false);
              const msg = err?.error?.detail || err?.error?.error || 'pvlib-python engine error.';
              this.errorMessage.set(msg);
              return of(null);
            })
          );
        })
      )
      .subscribe((res) => {
        this.isCalculating.set(false);
        if (res) {
          this.pvlibStatus.set('online');
          this.result.set(res);
        }
      });

    this.checkHealthAndLoadPresets();
  }

  ngOnDestroy(): void {
    this.calcSub?.unsubscribe();
  }

  checkHealthAndLoadPresets(): void {
    this.pvlibStatus.set('checking');
    this.errorMessage.set(null);
    this.sizingService.getHealth().subscribe({
      next: (res) => {
        if (res.status === 'ok') {
          this.pvlibStatus.set('online');
          this.pvlibVersion.set(res.pvlib_version || '');
          this.loadPresetsAndInitialRun();
        } else {
          this.pvlibStatus.set('offline');
        }
      },
      error: () => {
        this.pvlibStatus.set('offline');
        this.errorMessage.set('pvlib-python service offline. Run start_pvlib.bat or restart SolarTrack.Backend.');
      }
    });
  }

  private loadPresetsAndInitialRun(): void {
    this.sizingService.getPresets().subscribe({
      next: (data) => {
        this.locations.set(data.locations || []);
        this.modules.set(data.modules || []);
        this.calculateSizing();
      },
      error: () => {
        this.calculateSizing();
      }
    });
  }

  scheduleRecalc(): void {
    this.calcTrigger$.next();
  }

  selectCapacityPreset(kw: number): void {
    this.sizingMode.set('by_capacity');
    this.targetCapacityKw.set(kw);
    this.calculateSizing();
  }

  onSystemTypeChange(type: SystemType): void {
    this.systemType.set(type);
    if (type !== 'on_grid') {
      this.includeBessForOngrid.set(false);
    }
    this.calculateSizing();
  }

  onSizingModeChange(mode: SizingMode): void {
    this.sizingMode.set(mode);
    this.calculateSizing();
  }

  onLocationPresetChange(key: string): void {
    this.locationKey.set(key);
    const found = this.locations().find(l => l.key === key);
    if (found) {
      this.customLat.set(found.lat);
      this.customLon.set(found.lon);
    }
    this.scheduleRecalc();
  }

  private buildPayload(): SizingRequestPayload {
    return {
      system_type: this.systemType(),
      sizing_mode: this.sizingMode(),
      target_capacity_kw: Math.min(1000, Math.max(1, Number(this.targetCapacityKw()) || 1)),
      daily_load_kwh: Math.min(6000, Math.max(1, Number(this.dailyLoadKwh()) || 1)),
      peak_load_kw: Math.min(1200, Math.max(0.5, Number(this.peakLoadKw()) || 1)),
      night_backup_share_pct: Number(this.nightBackupSharePct()) || 0,
      location_key: this.locationKey(),
      latitude: this.useCustomCoords() ? Number(this.customLat()) : null,
      longitude: this.useCustomCoords() ? Number(this.customLon()) : null,
      altitude_m: null,
      tilt_deg: this.tiltDeg() !== null && this.tiltDeg() !== undefined ? Number(this.tiltDeg()) : null,
      azimuth_deg: Number(this.azimuthDeg()) || 180,
      mounting_type: this.mountingType(),
      use_pvgis: this.usePvgis(),
      module_preset: this.modulePreset(),
      custom_module_wp: null,
      include_bess_for_ongrid: this.includeBessForOngrid(),
      bess_chemistry: this.bessChemistry(),
      autonomy_days: Number(this.autonomyDays()) || 1,
      backup_hours: Number(this.backupHours()) || 6,
      dc_string_length_m: Number(this.dcStringLengthM()) || 25,
      dc_main_length_m: Number(this.dcMainLengthM()) || 20,
      ac_cable_length_m: Number(this.acCableLengthM()) || 30,
      battery_cable_length_m: Number(this.batteryCableLengthM()) || 4,
      grid_voltage_mode: this.gridVoltageMode(),
      min_ambient_temp_c: null,
      max_ambient_temp_c: null
    };
  }

  calculateSizing(): void {
    this.isCalculating.set(true);
    this.errorMessage.set(null);

    this.sizingService.calculate(this.buildPayload()).subscribe({
      next: (res) => {
        this.isCalculating.set(false);
        this.pvlibStatus.set('online');
        this.result.set(res);
      },
      error: (err) => {
        this.isCalculating.set(false);
        const msg = err?.error?.detail || err?.error?.error || 'Failed to compute sizing via pvlib-python.';
        this.errorMessage.set(msg);
      }
    });
  }

  formatSystemTypeLabel(t: SystemType): string {
    if (t === 'on_grid') return 'On-Grid';
    if (t === 'hybrid') return 'Hybrid';
    return 'Off-Grid';
  }

  showSection(section: 'pv' | 'bess' | 'cables' | 'earthing'): boolean {
    const active = this.activeSection();
    return active === 'all' || active === section;
  }

  barHeightPct(kwh: number): number {
    return Math.max(8, Math.round((kwh / this.maxMonthlyKwh()) * 100));
  }

  exportEngineeringPdf(): void {
    const r = this.result();
    if (!r) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let y = 16;
    const lineH = 5.4;

    const checkPage = (needed = 18) => {
      if (y + needed > 282) {
        doc.addPage();
        y = 16;
      }
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('SolarTrack Engineering Sizing Report (pvlib-python)', 14, y);
    y += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString()} | pvlib v${this.pvlibVersion() || '0.16'} | Standards: IS / CEA / IEC`, 14, y);
    y += 7;

    const pdfSafe = (text: string): string =>
      (text ?? '')
        .replace(/×/g, 'x')
        .replace(/—/g, '-')
        .replace(/–/g, '-')
        .replace(/²/g, '2')
        .replace(/Ω/g, 'Ohm')
        .replace(/₂/g, '2');

    const addSection = (title: string, rows: [string, string][]) => {
      checkPage(22);
      doc.setFillColor(240, 244, 236);
      doc.rect(14, y - 4, 182, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(pdfSafe(title), 16, y + 0.5);
      y += 7;

      const keyX = 16;
      const keyWidth = 56;
      const valX = 76;
      const valWidth = 118;
      const rowLineH = 4.3;

      doc.setFontSize(8.8);
      for (const [k, v] of rows) {
        doc.setFont('helvetica', 'bold');
        const wrappedKey: string[] = doc.splitTextToSize(pdfSafe(`${k}:`), keyWidth);
        doc.setFont('helvetica', 'normal');
        const wrappedVal: string[] = doc.splitTextToSize(pdfSafe(v), valWidth);

        const rowHeight = Math.max(lineH, wrappedKey.length * rowLineH, wrappedVal.length * rowLineH) + 1.4;
        checkPage(rowHeight + 2);

        doc.setFont('helvetica', 'bold');
        doc.text(wrappedKey, keyX, y);
        doc.setFont('helvetica', 'normal');
        doc.text(wrappedVal, valX, y);
        y += rowHeight;
      }
      y += 2.5;
    };

    addSection('1. Site & System Summary', [
      ['Topology', this.formatSystemTypeLabel(r.summary.system_type)],
      ['Location', `${r.summary.location_name} (${r.summary.latitude}°, ${r.summary.longitude}°)`],
      ['Tilt / Azimuth', `${r.summary.tilt_deg}° / ${r.summary.azimuth_deg}° (${r.summary.irradiance_source})`],
      ['DC / AC Rating', `${r.summary.recommended_dc_kwp} kWp DC / ${r.summary.recommended_ac_kw} kW AC (Ratio ${r.summary.dc_ac_ratio})`],
      ['Grid Interface', r.summary.grid_interface],
      ['Annual / Daily Yield', `${r.summary.annual_generation_kwh.toLocaleString()} kWh/yr (${r.summary.daily_avg_generation_kwh} kWh/day)`],
      ['PR / CUF / Area', `${r.summary.performance_ratio_pct}% PR | ${r.summary.cuf_pct}% CUF | ~${r.summary.required_area_sqft.toLocaleString()} sq.ft`]
    ]);

    addSection('2. PV Array & Inverter', [
      ['PV Module', `${r.pv_array.module_name} (${r.pv_array.total_modules} Nos)`],
      ['Strings', `${r.pv_array.total_strings} × ${r.pv_array.modules_per_string} Modules`],
      ['Cold Voc / Hot Vmp', `${r.pv_array.string_voc_cold_v}V (Max ${r.pv_array.inverter_max_dc_v}V) | ${r.pv_array.string_vmp_hot_v}V (${r.pv_array.inverter_mppt_window_v})`],
      ['Inverter', `${r.inverter.count} × ${r.inverter.unit_rating_kw} kW — ${r.inverter.topology_label}`],
      ['Grid / Transformer', r.inverter.transformer_note]
    ]);

    addSection('3. BESS Storage', [
      ['Status', r.bess.required ? `Required — ${r.bess.reason}` : `Not Required — ${r.bess.reason}`],
      ...(r.bess.required
        ? ([
            ['Chemistry / DoD', `${r.bess.chemistry} (${r.bess.dod_pct}% DoD, ${r.bess.c_rate})`],
            ['Bank Sizing', `${r.bess.installed_kwh} kWh Installed (${r.bess.usable_kwh} kWh Usable) @ ${r.bess.system_voltage_v}V DC (${r.bess.total_ah_at_bus_v} Ah)`],
            ['Configuration', r.bess.configuration],
            ['BMS / PCS', r.bess.bms_pcs_note]
          ] as [string, string][])
        : [])
    ]);

    addSection(
      '4. Wire & Cable Sizing',
      r.cables.map(c => [
        c.circuit,
        `${c.cable_type} | ${c.runs} | ${c.design_current_a}A | V-Drop ${c.voltage_drop_pct}% (${c.standard})`
      ])
    );

    addSection('5. Earthing & Protection (IS 3043 / IEC 62305)', [
      ['Earth Pits', `${r.earthing_and_protection.total_earth_pits} Total (DC: ${r.earthing_and_protection.dc_earth_pits}, AC: ${r.earthing_and_protection.ac_earth_pits}, LA: ${r.earthing_and_protection.la_earth_pits}, Trf: ${r.earthing_and_protection.transformer_earth_pits})`],
      ['Electrode', r.earthing_and_protection.electrode_spec],
      ['Strips', `DC: ${r.earthing_and_protection.dc_earthing_conductor} | AC: ${r.earthing_and_protection.ac_earthing_conductor}`],
      ['Lightning', `${r.earthing_and_protection.lightning_protection} | ${r.earthing_and_protection.la_down_conductor}`],
      ...r.earthing_and_protection.protection_devices.map(p => [p.item, p.spec] as [string, string])
    ]);

    doc.save(`SolarTrack_Sizing_${r.summary.recommended_dc_kwp}kWp_${r.summary.system_type}.pdf`);
  }
}
