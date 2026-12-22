(() => {
  'use strict';

  const STANDARD_PANEL_WP = 550;

  const ODISHA_MONTHLY_YIELD = [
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

  const ALL_STANDARD_SPECS = Array.from({ length: 1000 }, (_, idx) => {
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
    const lithiumKwh = Math.round(kw * 2 * 1.36 * 10) / 10;
    const tubularKwh = Math.round(kw * 2 * 2.17 * 10) / 10;
    const lithiumAh = Math.round((lithiumKwh * 1000) / batteryVoltageNum);
    const tubularAh = Math.round((tubularKwh * 1000) / batteryVoltageNum);
    const lithiumNos = Math.ceil(lithiumAh / 100);
    const tubularNos = Math.max(1, Math.round(batteryVoltageNum / 12)) * Math.ceil(tubularAh / 100);
    return {
      kw, panels550W, dailyUnits, ongridInverterKw, offgridInverterKva, phase,
      batteryVoltage, batteryVoltageNum, lithiumKwh, lithiumAh, lithiumNos,
      tubularKwh, tubularAh, tubularNos
    };
  });

  const DEFAULT_LOAD_ITEMS = [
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
  ];

  const DEFAULT_DAILY_APPLIANCES = [
    {
      id: 'ac-1.5t', name: 'AC (1.5 Ton)', category: 'Cooling', selected: false,
      quantity: 1, watts: 1450, hoursPerDay: 8, dutyFactor: 0.65, selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1450W, 65% duty)', watts: 1450, dutyFactor: 0.65 },
        { label: '3-Star Inverter (1600W, 75% duty)', watts: 1600, dutyFactor: 0.75 },
        { label: 'Non-Inverter / Fixed (1800W, 85% duty)', watts: 1800, dutyFactor: 0.85 }
      ]
    },
    {
      id: 'ac-1t', name: 'AC (1.0 Ton)', category: 'Cooling', selected: false,
      quantity: 1, watts: 1000, hoursPerDay: 8, dutyFactor: 0.65, selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1000W, 65% duty)', watts: 1000, dutyFactor: 0.65 },
        { label: '3-Star Inverter (1150W, 75% duty)', watts: 1150, dutyFactor: 0.75 }
      ]
    },
    {
      id: 'ac-2t', name: 'AC (2.0 Ton)', category: 'Cooling', selected: false,
      quantity: 1, watts: 1950, hoursPerDay: 8, dutyFactor: 0.65, selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter (1950W, 65% duty)', watts: 1950, dutyFactor: 0.65 },
        { label: '3-Star Inverter (2200W, 75% duty)', watts: 2200, dutyFactor: 0.75 }
      ]
    },
    {
      id: 'fridge', name: 'Refrigerator', category: 'Kitchen', selected: false,
      quantity: 1, watts: 120, hoursPerDay: 24, dutyFactor: 0.4, selectedSpecIndex: 0,
      specs: [
        { label: '5-Star Inverter ~200L (120W, 40% duty)', watts: 120, dutyFactor: 0.4 },
        { label: '3-Star Double Door ~260L (180W, 50% duty)', watts: 180, dutyFactor: 0.5 },
        { label: 'Large / Side-by-Side 400L+ (280W, 55% duty)', watts: 280, dutyFactor: 0.55 }
      ]
    },
    {
      id: 'led-bulb', name: 'LED Bulb', category: 'Lighting', selected: false,
      quantity: 6, watts: 9, hoursPerDay: 6, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: '9W LED Bulb (100% eff)', watts: 9, dutyFactor: 1.0 },
        { label: '12W LED Bulb (100% eff)', watts: 12, dutyFactor: 1.0 },
        { label: '15W LED Bulb (100% eff)', watts: 15, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'tube-light', name: 'LED Tube Light', category: 'Lighting', selected: false,
      quantity: 4, watts: 20, hoursPerDay: 6, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: '20W LED Batten (100% eff)', watts: 20, dutyFactor: 1.0 },
        { label: '24W LED Batten (100% eff)', watts: 24, dutyFactor: 1.0 },
        { label: '40W Conventional Tube (100% eff)', watts: 40, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'ceiling-fan', name: 'Ceiling Fan', category: 'Cooling', selected: false,
      quantity: 4, watts: 28, hoursPerDay: 12, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: 'BLDC 5-Star Fan (28W)', watts: 28, dutyFactor: 1.0 },
        { label: 'Standard Induction Fan (75W)', watts: 75, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'cooler', name: 'Air Cooler', category: 'Cooling', selected: false,
      quantity: 1, watts: 200, hoursPerDay: 8, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: 'Desert Cooler (200W)', watts: 200, dutyFactor: 1.0 },
        { label: 'Room / Personal Cooler (140W)', watts: 140, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'tv', name: 'Television (LED TV)', category: 'Entertainment', selected: false,
      quantity: 1, watts: 95, hoursPerDay: 5, dutyFactor: 1.0, selectedSpecIndex: 1,
      specs: [
        { label: '32" LED TV (60W)', watts: 60, dutyFactor: 1.0 },
        { label: '43" Smart LED TV (95W)', watts: 95, dutyFactor: 1.0 },
        { label: '55" 4K LED TV (140W)', watts: 140, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'water-pump', name: 'Water Pump / Motor', category: 'Utility', selected: false,
      quantity: 1, watts: 750, hoursPerDay: 1, dutyFactor: 1.0, selectedSpecIndex: 1,
      specs: [
        { label: '0.5 HP Motor (375W)', watts: 375, dutyFactor: 1.0 },
        { label: '1.0 HP Submersible / Monoblock (750W)', watts: 750, dutyFactor: 1.0 },
        { label: '1.5 HP Borewell Pump (1120W)', watts: 1120, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'washing-machine', name: 'Washing Machine', category: 'Utility', selected: false,
      quantity: 1, watts: 550, hoursPerDay: 1, dutyFactor: 0.8, selectedSpecIndex: 1,
      specs: [
        { label: 'Semi-Automatic (400W, 80% duty)', watts: 400, dutyFactor: 0.8 },
        { label: 'Automatic Top/Front Load (550W, 80% duty)', watts: 550, dutyFactor: 0.8 },
        { label: 'With In-built Heater (1800W, 60% duty)', watts: 1800, dutyFactor: 0.6 }
      ]
    },
    {
      id: 'mixer-grinder', name: 'Mixer / Grinder', category: 'Kitchen', selected: false,
      quantity: 1, watts: 500, hoursPerDay: 0.5, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: '500W Mixer Grinder', watts: 500, dutyFactor: 1.0 },
        { label: '750W Heavy Duty Mixer', watts: 750, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'induction-microwave', name: 'Induction / Microwave', category: 'Kitchen', selected: false,
      quantity: 1, watts: 1600, hoursPerDay: 1, dutyFactor: 0.75, selectedSpecIndex: 0,
      specs: [
        { label: 'Induction Cooktop (1600W, 75% duty)', watts: 1600, dutyFactor: 0.75 },
        { label: 'Microwave Oven (1200W, 80% duty)', watts: 1200, dutyFactor: 0.8 }
      ]
    },
    {
      id: 'iron', name: 'Electric Iron', category: 'Utility', selected: false,
      quantity: 1, watts: 1000, hoursPerDay: 0.5, dutyFactor: 0.7, selectedSpecIndex: 0,
      specs: [
        { label: '1000W Dry Iron (70% thermostat)', watts: 1000, dutyFactor: 0.7 },
        { label: '1200W Steam Iron (70% thermostat)', watts: 1200, dutyFactor: 0.7 }
      ]
    },
    {
      id: 'geyser', name: 'Water Geyser', category: 'Utility', selected: false,
      quantity: 1, watts: 2000, hoursPerDay: 1, dutyFactor: 0.8, selectedSpecIndex: 0,
      specs: [
        { label: '15L Storage Geyser (2000W, 80% thermostat)', watts: 2000, dutyFactor: 0.8 },
        { label: '3L Instant Geyser (3000W)', watts: 3000, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'pc-wifi', name: 'Wi-Fi / Laptop / PC', category: 'Electronics', selected: false,
      quantity: 1, watts: 65, hoursPerDay: 8, dutyFactor: 1.0, selectedSpecIndex: 1,
      specs: [
        { label: 'Wi-Fi Router (12W)', watts: 12, dutyFactor: 1.0 },
        { label: 'Laptop Charger (65W)', watts: 65, dutyFactor: 1.0 },
        { label: 'Desktop PC + Monitor (250W)', watts: 250, dutyFactor: 1.0 }
      ]
    },
    {
      id: 'ro-purifier', name: 'RO Water Purifier', category: 'Kitchen', selected: false,
      quantity: 1, watts: 50, hoursPerDay: 2, dutyFactor: 1.0, selectedSpecIndex: 0,
      specs: [
        { label: 'RO + UV Purifier (50W)', watts: 50, dutyFactor: 1.0 }
      ]
    }
  ];

  const state = {
    activeTab: 'note',
    // Note tab
    plantType: 'Ongrid',
    dailyUnits: 10,
    backupUnits: 5,
    backupDays: 1,
    lithiumVoltage: 48,
    lithiumAh: 141.67,
    tubularVoltage: 48,
    tubularAh: 226.04,
    copied: false,
    loadItems: DEFAULT_LOAD_ITEMS.map(i => ({ ...i })),
    isLoadModalOpen: false,
    // Specs tab
    specPlantType: 'Ongrid',
    specSearch: '',
    specLimit: 50,
    specBatteryOverrides: {},
    selectedMonthlySpec: null,
    selectedBackupSpec: null,
    selectedBackupBatteryType: 'lithium',
    backupGraphLoadPct: 50,
    // Daily Units tab
    dailyAppliances: DEFAULT_DAILY_APPLIANCES.map(a => ({ ...a, specs: a.specs.map(s => ({ ...s })) }))
  };

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function fmt(num, decimals = 2) {
    return Number(num || 0).toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtInt(num) {
    return Math.round(Number(num || 0)).toLocaleString('en-IN');
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Note Calculations ---
  function getNoteMetrics() {
    const type = state.plantType;
    const daily = Math.max(0, Number(state.dailyUnits) || 0);
    const bUnits = Math.max(0, Number(state.backupUnits) || 0);
    const days = Math.max(1, Number(state.backupDays) || 1);
    const genFactor = type === 'Ongrid' ? 3.5 : type === 'Hybrid' ? 3.2 : 2.9;
    const plantKw = daily > 0 ? daily / genFactor : 0;
    const monthlyUnits = plantKw * genFactor * 30;
    const panelCount = plantKw > 0 ? Math.ceil((plantKw * 1000) / STANDARD_PANEL_WP) : 0;
    const actualPanelKw = (panelCount * STANDARD_PANEL_WP) / 1000;
    const roofAreaSqFt = Math.round(actualPanelKw * 95);

    const invMinFactor = type === 'Hybrid' ? 0.9 : 0.8;
    const invMinKw = plantKw * invMinFactor;
    const invMaxKw = plantKw;
    const minReq = plantKw * (type === 'Hybrid' ? 0.95 : 0.85);
    const slabs = type === 'Hybrid'
      ? [2, 3, 3.6, 5, 6, 8, 10, 12, 15, 20, 25, 30]
      : [1, 2, 3, 3.3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 50];
    const stdGridInvKw = minReq <= 0 ? 0 : (slabs.find(s => s >= minReq) ?? Math.ceil(minReq));
    const phaseLabel = stdGridInvKw > 5 ? '3-Phase (415V)' : '1-Phase (230V)';

    const invTypeLabel =
      type === 'Ongrid' ? 'Grid-Tied String Inverter (Net Metering, No Battery)' :
      type === 'Offgrid' ? 'Offgrid Solar PCU (MPPT Inverter + Battery Charger)' :
      'Hybrid Bi-Directional Inverter (Solar + Battery + Grid)';

    const totalLoadW = state.loadItems.reduce((s, it) => it.selected ? s + Math.max(0, it.capacityW) * Math.max(0, it.quantity) : s, 0);
    const totalLoadKw = totalLoadW / 1000;
    const offgridMinKva = plantKw;
    const offgridLoadKva = totalLoadKw / 0.8;
    const offgridReqKva = Math.max(offgridMinKva, offgridLoadKva);
    const offgridSlabs = [1, 1.5, 2, 2.5, 3, 3.75, 5, 6, 7.5, 10, 12.5, 15, 20];
    const offgridStdKva = offgridReqKva <= 0 ? 0 : (offgridSlabs.find(s => s >= offgridReqKva) ?? Math.ceil(offgridReqKva));

    const showBattery = type === 'Hybrid' || type === 'Offgrid';
    const liKwh = bUnits > 0 ? bUnits * days * 1.36 : 0;
    const tubKwh = bUnits > 0 ? bUnits * days * 2.17 : 0;

    const solarNeededLi = bUnits > 0 ? bUnits / 0.85 : 0;
    const solarNeededTub = bUnits > 0 ? bUnits / 0.78 : 0;
    const maxLiBackup = daily * 0.85;
    const maxTubBackup = daily * 0.78;
    const isBackupExceeding = solarNeededLi > daily;
    const daytimeBalance = Math.max(0, daily - solarNeededLi);
    const chargeDays = daily > 0 ? solarNeededLi / daily : 0;
    const minSolarKw = solarNeededLi > 0 ? solarNeededLi / genFactor : 0;

    const liV = Number(state.lithiumVoltage) || 0;
    const liAh = Number(state.lithiumAh) || 0;
    const tubV = Number(state.tubularVoltage) || 0;
    const tubAh = Number(state.tubularAh) || 0;
    const tubNos = tubV > 0 ? Math.max(1, Math.round(tubV / 12)) : 0;

    return {
      type, daily, bUnits, days, genFactor, plantKw, monthlyUnits, panelCount, actualPanelKw, roofAreaSqFt,
      invMinFactor, invMinKw, invMaxKw, stdGridInvKw, phaseLabel, invTypeLabel,
      totalLoadW, totalLoadKw, offgridMinKva, offgridLoadKva, offgridReqKva, offgridStdKva,
      showBattery, liKwh, tubKwh, solarNeededLi, solarNeededTub, maxLiBackup, maxTubBackup,
      isBackupExceeding, daytimeBalance, chargeDays, minSolarKw,
      liV, liAh, tubV, tubAh, tubNos,
      liCalcKwh: (liV * liAh) / 1000,
      tubCalcKwh: (tubV * tubAh) / 1000
    };
  }

  function syncNoteBatteryAhFromKwh() {
    const m = getNoteMetrics();
    if (m.liKwh <= 0) {
      state.lithiumAh = 0;
    } else if ((Number(state.lithiumVoltage) || 0) > 0) {
      state.lithiumAh = round2((m.liKwh * 1000) / Number(state.lithiumVoltage));
    }
    if (m.tubKwh <= 0) {
      state.tubularAh = 0;
    } else if ((Number(state.tubularVoltage) || 0) > 0) {
      state.tubularAh = round2((m.tubKwh * 1000) / Number(state.tubularVoltage));
    }
  }

  function renderNoteTabShell() {
    const el = document.getElementById('tab-note');
    el.innerHTML = `
      <div class="ps-note-header">
        <div>
          <h2 class="ps-note-title">Plant Size Note</h2>
          <div class="ps-note-subtitle">Odisha solar sizing • point-wise</div>
        </div>
        <button type="button" id="copyNoteBtn" class="ps-copy-btn">Copy Note</button>
      </div>
      <div class="ps-inputs-grid" id="noteInputsGrid">
        <div class="ps-field">
          <label class="ps-field-label" for="plantType">Plant Type</label>
          <select id="plantType" class="form-select ps-input">
            <option value="Ongrid">Ongrid</option>
            <option value="Offgrid">Offgrid</option>
            <option value="Hybrid">Hybrid</option>
          </select>
        </div>
        <div class="ps-field">
          <label class="ps-field-label" for="dailyUnits">Daily Units (kWh)</label>
          <input id="dailyUnits" type="number" min="0" step="0.5" inputmode="decimal" class="form-control ps-input" value="${state.dailyUnits}" />
        </div>
        <div class="ps-field" id="backupUnitsWrap" hidden>
          <label class="ps-field-label" for="backupUnits">Backup Units (kWh)</label>
          <input id="backupUnits" type="number" min="0" step="0.5" inputmode="decimal" class="form-control ps-input" value="${state.backupUnits}" />
        </div>
      </div>
      <hr class="ps-divider" />
      <ol class="ps-points-list" id="notePointsList"></ol>
    `;

    const plantTypeEl = document.getElementById('plantType');
    const dailyUnitsEl = document.getElementById('dailyUnits');
    const backupUnitsEl = document.getElementById('backupUnits');
    const copyBtn = document.getElementById('copyNoteBtn');

    plantTypeEl.value = state.plantType;

    plantTypeEl.addEventListener('change', e => {
      state.plantType = e.target.value;
      updateNoteResults();
    });

    dailyUnitsEl.addEventListener('input', e => {
      state.dailyUnits = e.target.value === '' ? 0 : Number(e.target.value);
      updateNoteResults();
    });

    backupUnitsEl.addEventListener('input', e => {
      state.backupUnits = e.target.value === '' ? 0 : Number(e.target.value);
      syncNoteBatteryAhFromKwh();
      updateNoteResults();
    });

    copyBtn.addEventListener('click', copyNote);

    updateNoteResults();
  }

  function updateNoteResults() {
    const m = getNoteMetrics();
    const backupWrap = document.getElementById('backupUnitsWrap');
    if (backupWrap) backupWrap.hidden = !m.showBattery;

    const ptEl = document.getElementById('plantType');
    if (ptEl && ptEl.value !== state.plantType) ptEl.value = state.plantType;
    const duEl = document.getElementById('dailyUnits');
    if (duEl && document.activeElement !== duEl) duEl.value = state.dailyUnits;

    const listEl = document.getElementById('notePointsList');
    if (!listEl) return;

    const invPoint = m.type === 'Offgrid'
      ? `
        <span class="ps-point-result">${m.offgridStdKva} kVA <small class="ps-muted">(${fmt(m.offgridReqKva)} kVA req)</small></span>
      `
      : `
        <span class="ps-point-result">${m.stdGridInvKw} kW <small class="ps-muted">(${fmt(m.invMinKw)}–${fmt(m.invMaxKw)} kW)</small></span>
      `;

    const invSubpoints = m.type === 'Offgrid'
      ? `
        <li>Type: <strong>${esc(m.invTypeLabel)}</strong></li>
        <li>Solar Array Min: <strong>${fmt(m.offgridMinKva)} kVA</strong> <span class="ps-muted">(~1 kVA per kWp PV)</span></li>
        ${m.totalLoadW > 0 ? `
          <li>Simultaneous Load: ${fmtInt(m.totalLoadW)} W (${fmt(m.totalLoadKw)} kW) → <strong>${fmt(m.offgridLoadKva)} kVA</strong> <span class="ps-muted">(0.8 PF)</span></li>
          <li>Recommended Standard: <strong>${m.offgridStdKva} kVA</strong> <span class="ps-muted">(covers both solar &amp; load)</span></li>
        ` : ''}
        <li class="ps-action-li">
          <button type="button" id="openLoadModalBtn" class="ps-blink-warning">⚠ Actual calculation: Simultaneous Load Chart</button>
        </li>
      `
      : `
        <li>Type: <strong>${esc(m.invTypeLabel)}</strong></li>
        <li>${m.type} Sizing (${fmt(m.invMinFactor, 1)}–1.0× PV): ${fmt(m.plantKw)} × ${fmt(m.invMinFactor, 1)}–1.0 = <strong>${fmt(m.invMinKw)} – ${fmt(m.invMaxKw)} kW</strong> → Std: <strong>${m.stdGridInvKw} kW</strong></li>
        <li>Odisha DISCOM Phase: <strong>${esc(m.phaseLabel)}</strong></li>
      `;

    const batteryPoint = !m.showBattery ? '' : `
      <li class="ps-point-item">
        <div class="ps-point-head ps-point-head-wrap">
          <div class="ps-point-head-left">
            <span class="ps-point-num">3.</span>
            <span class="ps-point-title">Battery</span>
          </div>
        </div>
        <ul class="ps-subpoints">
          <li class="ps-charge-check-li">
            ${m.isBackupExceeding ? `
              <div class="ps-charge-warn">
                ⚠ <strong>Insufficient Solar:</strong> ${m.bUnits} kWh backup needs ~${fmt(m.solarNeededLi, 1)} kWh solar (Lithium) / ~${fmt(m.solarNeededTub, 1)} kWh (Tubular) due to charging losses.
                ${m.daily} kWh/day solar gives max <strong>${fmt(m.maxLiBackup, 1)} kWh</strong> (Li) / <strong>${fmt(m.maxTubBackup, 1)} kWh</strong> (Tubular) with zero daytime load
                ${m.chargeDays > 0 ? `<span>(needs ~${fmt(m.chargeDays, 1)} days, or min ${fmt(m.minSolarKw)} kWp solar)</span>.` : ''}
              </div>
            ` : `
              <div class="ps-charge-ok">
                ✓ Solar Charge OK: ${m.bUnits} kWh backup needs ~${fmt(m.solarNeededLi, 1)} kWh solar (Daytime left: ${fmt(m.daytimeBalance, 1)} kWh).
              </div>
            `}
          </li>
          <li>
            <div class="ps-sub-head-row">
              <div class="ps-sub-title">
                Lithium (LiFePO4): <strong id="liKwhLabel">${fmt(m.liKwh)} kWh</strong>
                <span class="ps-ah" id="liAhLabel">/ ${m.liAh} Ah (${m.liV}V)</span>
              </div>
              <div class="ps-bat-inline-inputs">
                <input id="liVInput" aria-label="Lithium Voltage" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-v" value="${state.lithiumVoltage ?? ''}" />
                <span class="ps-mini-unit">V</span>
                <input id="liAhInput" aria-label="Lithium Ah" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-ah" value="${state.lithiumAh ?? ''}" />
                <span class="ps-mini-unit">Ah</span>
              </div>
            </div>
            <div class="ps-sub-note">• 80% DoD, 92% eff: ${m.bUnits} × ${m.days} × 1.36 = ${fmt(m.liKwh)} kWh</div>
            <div class="ps-sub-note" id="liCalcNote">• (${m.liV}V × ${m.liAh}Ah) / 1000 = ${fmt(m.liCalcKwh)} kWh</div>
          </li>
          <li>
            <div class="ps-sub-head-row">
              <div class="ps-sub-title">
                Tubular (Lead-Acid): <strong id="tubKwhLabel">${fmt(m.tubKwh)} kWh</strong>
                <span class="ps-ah" id="tubAhLabel">/ ${m.tubAh} Ah (${m.tubV}V)</span>
                <span class="ps-bat-count" id="tubCountLabel" ${m.tubNos > 0 && m.tubAh > 0 ? '' : 'hidden'}>→ ${m.tubNos} Nos. (12V ${m.tubAh}Ah)</span>
              </div>
              <div class="ps-bat-inline-inputs">
                <input id="tubVInput" aria-label="Tubular Voltage" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-v" value="${state.tubularVoltage ?? ''}" />
                <span class="ps-mini-unit">V</span>
                <input id="tubAhInput" aria-label="Tubular Ah" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-ah" value="${state.tubularAh ?? ''}" />
                <span class="ps-mini-unit">Ah</span>
              </div>
            </div>
            <div class="ps-sub-note">• 50% DoD, 92% eff: ${m.bUnits} × ${m.days} × 2.17 = ${fmt(m.tubKwh)} kWh</div>
            <div class="ps-sub-note" id="tubCalcNote">
              • (${m.tubV}V × ${m.tubAh}Ah) / 1000 = ${fmt(m.tubCalcKwh)} kWh
              ${m.tubNos > 0 && m.tubAh > 0 ? `<span>(${m.tubNos} × 12V ${m.tubAh}Ah in series)</span>` : ''}
            </div>
          </li>
        </ul>
      </li>
    `;

    listEl.innerHTML = `
      <li class="ps-point-item">
        <div class="ps-point-head">
          <span class="ps-point-num">1.</span>
          <span class="ps-point-title">Plant Capacity:</span>
          <span class="ps-point-result">${fmt(m.plantKw)} kWp</span>
        </div>
        <ul class="ps-subpoints">
          <li>Odisha Yield (${m.type}): ${m.daily} / ${fmt(m.genFactor, 1)} = <strong>${fmt(m.plantKw)} kWp</strong> <span class="ps-muted">(~${fmtInt(m.monthlyUnits)} units/month)</span></li>
          <li>Panels (${STANDARD_PANEL_WP}Wp DCR): <strong>${m.panelCount} Nos.</strong> (${fmt(m.actualPanelKw)} kWp) • Roof: ~${fmtInt(m.roofAreaSqFt)} sq.ft</li>
        </ul>
      </li>
      <li class="ps-point-item">
        <div class="ps-point-head">
          <span class="ps-point-num">2.</span>
          <span class="ps-point-title">Inverter Capacity:</span>
          ${invPoint}
        </div>
        <ul class="ps-subpoints">${invSubpoints}</ul>
      </li>
      ${batteryPoint}
    `;

    const openLoadBtn = document.getElementById('openLoadModalBtn');
    if (openLoadBtn) {
      openLoadBtn.addEventListener('click', () => {
        state.isLoadModalOpen = true;
        renderModal();
      });
    }

    bindNoteBatteryInputs();
  }

  function bindNoteBatteryInputs() {
    const liVEl = document.getElementById('liVInput');
    const liAhEl = document.getElementById('liAhInput');
    const tubVEl = document.getElementById('tubVInput');
    const tubAhEl = document.getElementById('tubAhInput');

    if (liVEl) {
      liVEl.addEventListener('input', e => {
        const val = e.target.value === '' ? null : Number(e.target.value);
        state.lithiumVoltage = val;
        const kwh = getNoteMetrics().liKwh;
        if ((val || 0) > 0 && kwh > 0) {
          state.lithiumAh = round2((kwh * 1000) / val);
          if (liAhEl) liAhEl.value = state.lithiumAh;
        }
        refreshNoteBatteryText();
      });
    }

    if (liAhEl) {
      liAhEl.addEventListener('input', e => {
        const val = e.target.value === '' ? null : Number(e.target.value);
        state.lithiumAh = val;
        const kwh = getNoteMetrics().liKwh;
        if ((val || 0) > 0 && kwh > 0) {
          state.lithiumVoltage = round2((kwh * 1000) / val);
          if (liVEl) liVEl.value = state.lithiumVoltage;
        }
        refreshNoteBatteryText();
      });
    }

    if (tubVEl) {
      tubVEl.addEventListener('input', e => {
        const val = e.target.value === '' ? null : Number(e.target.value);
        state.tubularVoltage = val;
        const kwh = getNoteMetrics().tubKwh;
        if ((val || 0) > 0 && kwh > 0) {
          state.tubularAh = round2((kwh * 1000) / val);
          if (tubAhEl) tubAhEl.value = state.tubularAh;
        }
        refreshNoteBatteryText();
      });
    }

    if (tubAhEl) {
      tubAhEl.addEventListener('input', e => {
        const val = e.target.value === '' ? null : Number(e.target.value);
        state.tubularAh = val;
        const kwh = getNoteMetrics().tubKwh;
        if ((val || 0) > 0 && kwh > 0) {
          state.tubularVoltage = round2((kwh * 1000) / val);
          if (tubVEl) tubVEl.value = state.tubularVoltage;
        }
        refreshNoteBatteryText();
      });
    }
  }

  function refreshNoteBatteryText() {
    const m = getNoteMetrics();
    const liAhLabel = document.getElementById('liAhLabel');
    const liCalcNote = document.getElementById('liCalcNote');
    const tubAhLabel = document.getElementById('tubAhLabel');
    const tubCountLabel = document.getElementById('tubCountLabel');
    const tubCalcNote = document.getElementById('tubCalcNote');

    if (liAhLabel) liAhLabel.textContent = `/ ${m.liAh} Ah (${m.liV}V)`;
    if (liCalcNote) liCalcNote.textContent = `• (${m.liV}V × ${m.liAh}Ah) / 1000 = ${fmt(m.liCalcKwh)} kWh`;
    if (tubAhLabel) tubAhLabel.textContent = `/ ${m.tubAh} Ah (${m.tubV}V)`;
    if (tubCountLabel) {
      tubCountLabel.hidden = !(m.tubNos > 0 && m.tubAh > 0);
      tubCountLabel.textContent = `→ ${m.tubNos} Nos. (12V ${m.tubAh}Ah)`;
    }
    if (tubCalcNote) {
      tubCalcNote.innerHTML = `• (${m.tubV}V × ${m.tubAh}Ah) / 1000 = ${fmt(m.tubCalcKwh)} kWh ${m.tubNos > 0 && m.tubAh > 0 ? `<span>(${m.tubNos} × 12V ${m.tubAh}Ah in series)</span>` : ''}`;
    }
  }

  function copyNote() {
    const m = getNoteMetrics();
    const lines = [
      `Plant Size Note - Odisha (${m.type})`,
      `• Daily Units: ${m.daily} kWh (~${Math.round(m.monthlyUnits)} units/month)`
    ];
    if (m.showBattery) lines.push(`• Backup Units: ${m.bUnits} kWh`);
    lines.push('');
    lines.push(`1. Plant Capacity: ${m.plantKw.toFixed(2)} kWp`);
    lines.push(`   - Odisha Yield (${m.type}): ${m.daily} / ${m.genFactor.toFixed(1)} = ${m.plantKw.toFixed(2)} kWp`);
    lines.push(`   - Panels (${STANDARD_PANEL_WP}Wp): ${m.panelCount} Nos. (${m.actualPanelKw.toFixed(2)} kWp) | Roof: ~${m.roofAreaSqFt} sq.ft`);
    if (m.type === 'Offgrid') {
      lines.push(`2. Inverter Capacity: ${m.offgridStdKva} kVA (Req: ${m.offgridReqKva.toFixed(2)} kVA)`);
      lines.push(`   - Solar Min: ${m.offgridMinKva.toFixed(2)} kVA`);
      if (m.totalLoadW > 0) {
        lines.push(`   - Simultaneous Load: ${Math.round(m.totalLoadW)} W (${m.totalLoadKw.toFixed(2)} kW) -> ${m.offgridLoadKva.toFixed(2)} kVA (0.8 PF)`);
      }
    } else {
      lines.push(`2. Inverter Capacity: ${m.stdGridInvKw} kW (${m.phaseLabel})`);
      lines.push(`   - Sizing Range: ${m.invMinKw.toFixed(2)} - ${m.invMaxKw.toFixed(2)} kW`);
    }
    if (m.showBattery) {
      lines.push(`3. Battery (${m.days} Day):`);
      lines.push(`   - Lithium (${m.liV}V, ${m.liAh}Ah): ${m.liKwh.toFixed(2)} kWh`);
      lines.push(`   - Tubular (${m.tubV}V, ${m.tubAh}Ah): ${m.tubKwh.toFixed(2)} kWh (${m.tubNos} Nos. 12V ${m.tubAh}Ah)`);
    }
    const text = lines.join('\n');

    const markCopied = () => {
      const btn = document.getElementById('copyNoteBtn');
      if (btn) {
        btn.textContent = '✓ Copied';
        setTimeout(() => { btn.textContent = 'Copy Note'; }, 1800);
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(() => fallbackCopy(text, markCopied));
    } else {
      fallbackCopy(text, markCopied);
    }
  }

  function fallbackCopy(text, onDone) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); onDone(); } catch (_) {}
    document.body.removeChild(ta);
  }

  // --- Standard Specs Tab ---
  function getSpecYieldRatio() {
    return state.specPlantType === 'Ongrid' ? 1.0 : state.specPlantType === 'Hybrid' ? 0.9 : 0.8;
  }

  function getSpecInverterTypeLabel() {
    return state.specPlantType === 'Ongrid'
      ? 'Grid-Tied String Inverter'
      : state.specPlantType === 'Offgrid'
      ? 'Offgrid Solar PCU (MPPT)'
      : 'Hybrid Bi-Directional Inverter';
  }

  function getFilteredSpecs() {
    const q = state.specSearch.trim().toLowerCase();
    if (!q) {
      return {
        rows: ALL_STANDARD_SPECS.slice(0, state.specLimit),
        total: ALL_STANDARD_SPECS.length
      };
    }
    const cleanNum = q.replace(/[^0-9]/g, '');
    const matches = ALL_STANDARD_SPECS.filter(row => {
      if (cleanNum && String(row.kw) === cleanNum) return true;
      return (
        String(row.kw).includes(q) ||
        `${row.kw}kw`.includes(q.replace(/\s+/g, '')) ||
        row.phase.toLowerCase().includes(q) ||
        row.batteryVoltage.toLowerCase().includes(q)
      );
    });
    return { rows: matches.slice(0, 100), total: matches.length };
  }

  function getSpecOverride(kw) {
    return state.specBatteryOverrides[kw] || {};
  }

  function getSpecBatteryType(row) {
    return getSpecOverride(row.kw).type || 'lithium';
  }

  function getSpecLiV(row) {
    const ov = getSpecOverride(row.kw);
    return ov.liV !== undefined ? ov.liV : row.batteryVoltageNum;
  }

  function getSpecLiAh(row) {
    const ov = getSpecOverride(row.kw);
    return ov.liAh !== undefined ? ov.liAh : row.lithiumAh;
  }

  function getSpecTubV(row) {
    const ov = getSpecOverride(row.kw);
    return ov.tubV !== undefined ? ov.tubV : row.batteryVoltageNum;
  }

  function getSpecTubAh(row) {
    const ov = getSpecOverride(row.kw);
    return ov.tubAh !== undefined ? ov.tubAh : row.tubularAh;
  }

  function getSpecTubNos(row) {
    const v = Number(getSpecTubV(row)) || 0;
    return v > 0 ? Math.max(1, Math.round(v / 12)) : 0;
  }

  function renderSpecsTabShell() {
    const el = document.getElementById('tab-specs');
    el.innerHTML = `
      <div class="ps-specs-top">
        <div>
          <h2 class="ps-note-title">Standardized Specifications (1 – 1000 kW)</h2>
          <div class="ps-note-subtitle" id="specsSubtitle">Odisha solar reference • ${state.specPlantType} • search any kW (e.g. 125)</div>
        </div>
        <div class="ps-specs-filters">
          <select id="specPlantType" aria-label="Filter by Plant Type" class="form-select ps-spec-type-select">
            <option value="Ongrid">Ongrid</option>
            <option value="Offgrid">Offgrid</option>
            <option value="Hybrid">Hybrid</option>
          </select>
          <div class="ps-search-wrap">
            <input id="specSearchInput" type="text" class="form-control ps-search-input" placeholder="Search kW (e.g. 125)..." value="${esc(state.specSearch)}" />
            <button id="specSearchClear" type="button" class="ps-search-clear" title="Clear" ${state.specSearch ? '' : 'hidden'}>×</button>
          </div>
        </div>
      </div>
      <div class="ps-specs-meta" id="specsMeta"></div>
      <div class="ps-specs-table-wrap">
        <table class="table table-hover mb-0 ps-specs-table">
          <thead>
            <tr>
              <th>Plant Capacity</th>
              <th>Inverter Capacity</th>
              <th>Battery Capacity</th>
            </tr>
          </thead>
          <tbody id="specsTbody"></tbody>
        </table>
      </div>
      <div id="specsMoreWrap" class="text-center mt-2"></div>
    `;

    const typeSel = document.getElementById('specPlantType');
    const searchIn = document.getElementById('specSearchInput');
    const clearBtn = document.getElementById('specSearchClear');

    typeSel.value = state.specPlantType;
    typeSel.addEventListener('change', e => {
      state.specPlantType = e.target.value;
      updateSpecsTable();
    });

    searchIn.addEventListener('input', e => {
      state.specSearch = e.target.value;
      clearBtn.hidden = !state.specSearch;
      updateSpecsTable();
    });

    clearBtn.addEventListener('click', () => {
      state.specSearch = '';
      searchIn.value = '';
      clearBtn.hidden = true;
      updateSpecsTable();
    });

    updateSpecsTable();
  }

  function updateSpecsTable() {
    const sub = document.getElementById('specsSubtitle');
    if (sub) sub.textContent = `Odisha solar reference • ${state.specPlantType} • search any kW (e.g. 125)`;

    const { rows, total } = getFilteredSpecs();
    const meta = document.getElementById('specsMeta');
    if (meta) meta.textContent = `Showing ${rows.length} of ${total} sizes`;

    const ratio = getSpecYieldRatio();
    const invLabel = getSpecInverterTypeLabel();
    const tbody = document.getElementById('specsTbody');
    if (!tbody) return;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-muted">No plant size matches "${esc(state.specSearch)}". Enter a number from 1 to 1000.</td></tr>`;
    } else {
      tbody.innerHTML = rows.map(row => {
        const bType = getSpecBatteryType(row);
        const liV = getSpecLiV(row);
        const liAh = getSpecLiAh(row);
        const tubV = getSpecTubV(row);
        const tubAh = getSpecTubAh(row);
        const tubNos = getSpecTubNos(row);

        const invCell = state.specPlantType === 'Offgrid'
          ? `<div class="ps-cell-main">${row.offgridInverterKva} kVA</div><div class="ps-cell-sub">${invLabel}</div><div class="ps-cell-sub">0.8 PF • ${row.phase}</div>`
          : `<div class="ps-cell-main">${row.ongridInverterKw} kW</div><div class="ps-cell-sub">${invLabel}</div><div class="ps-cell-sub">${row.phase}</div>`;

        const batCell = state.specPlantType === 'Ongrid'
          ? `<div class="ps-cell-main text-muted">No Battery</div><div class="ps-cell-sub">Grid-Tied System</div>`
          : `
            <div class="ps-spec-bat-line" data-bat-kw="${row.kw}">
              <div class="ps-bat-inline-inputs mb-1">
                <select aria-label="Row Battery Type" class="form-select form-select-sm ps-mini-select" data-action="spec-btype" data-kw="${row.kw}">
                  <option value="lithium" ${bType === 'lithium' ? 'selected' : ''}>Lithium (LiFePO4)</option>
                  <option value="tubular" ${bType === 'tubular' ? 'selected' : ''}>Tubular (Lead-Acid)</option>
                </select>
                <span class="ps-cell-sub" data-bat-summary="${row.kw}">
                  ${bType === 'lithium'
                    ? `<strong>${row.lithiumKwh} kWh</strong> (${liV || 0}V × ${liAh || 0}Ah)`
                    : `<strong>${row.tubularKwh} kWh</strong> (${tubV || 0}V × ${tubAh || 0}Ah → <strong>${tubNos} Nos.</strong> <small>12V</small>)`
                  }
                </span>
              </div>
              <div class="ps-bat-inline-inputs">
                <input aria-label="Battery Voltage" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-v" data-action="spec-v" data-kw="${row.kw}" value="${bType === 'lithium' ? (liV ?? '') : (tubV ?? '')}" />
                <span class="ps-mini-unit">V</span>
                <input aria-label="Battery Ah" type="number" min="1" step="any" inputmode="decimal" class="form-control form-control-sm ps-mini-ah" data-action="spec-ah" data-kw="${row.kw}" value="${bType === 'lithium' ? (liAh ?? '') : (tubAh ?? '')}" />
                <span class="ps-mini-unit">Ah</span>
                <button type="button" class="ps-cell-btn ps-cell-btn-bat" data-action="open-backup" data-kw="${row.kw}">📈 Backup Graph</button>
              </div>
            </div>
          `;

        return `
          <tr>
            <td>
              <div class="ps-cell-main">${row.kw} kWp</div>
              <div class="ps-cell-sub">${row.panels550W} × 550Wp • ~${Math.round(row.dailyUnits * ratio)} u/day</div>
              <button type="button" class="ps-cell-btn mt-1" data-action="open-monthly" data-kw="${row.kw}">📅 Monthly Gen</button>
            </td>
            <td>${invCell}</td>
            <td>${batCell}</td>
          </tr>
        `;
      }).join('');
    }

    const moreWrap = document.getElementById('specsMoreWrap');
    if (moreWrap) {
      if (!state.specSearch && state.specLimit < 1000) {
        moreWrap.innerHTML = `<button type="button" id="showMoreSpecsBtn" class="btn btn-outline-secondary btn-sm">Show Next 50 (${state.specLimit} / 1000)</button>`;
        document.getElementById('showMoreSpecsBtn').addEventListener('click', () => {
          state.specLimit = Math.min(1000, state.specLimit + 50);
          updateSpecsTable();
        });
      } else {
        moreWrap.innerHTML = '';
      }
    }

    bindSpecsTableEvents();
  }

  function bindSpecsTableEvents() {
    const tbody = document.getElementById('specsTbody');
    if (!tbody) return;

    tbody.onclick = e => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const kw = Number(btn.dataset.kw);
      const row = ALL_STANDARD_SPECS[kw - 1];
      if (!row) return;

      if (btn.dataset.action === 'open-monthly') {
        state.selectedMonthlySpec = row;
        renderModal();
      } else if (btn.dataset.action === 'open-backup') {
        state.backupGraphLoadPct = 50;
        state.selectedBackupBatteryType = getSpecBatteryType(row);
        state.selectedBackupSpec = row;
        renderModal();
      }
    };

    tbody.onchange = e => {
      const sel = e.target.closest('select[data-action="spec-btype"]');
      if (!sel) return;
      const kw = Number(sel.dataset.kw);
      state.specBatteryOverrides[kw] = { ...getSpecOverride(kw), type: sel.value };
      updateSpecsTable();
    };

    tbody.oninput = e => {
      const inp = e.target.closest('input[data-action]');
      if (!inp) return;
      const kw = Number(inp.dataset.kw);
      const row = ALL_STANDARD_SPECS[kw - 1];
      if (!row) return;
      const bType = getSpecBatteryType(row);
      const parsed = inp.value === '' ? null : Number(inp.value);
      const ov = getSpecOverride(kw);
      const container = inp.closest('[data-bat-kw]');
      const vInp = container?.querySelector('input[data-action="spec-v"]');
      const ahInp = container?.querySelector('input[data-action="spec-ah"]');
      const summaryEl = container?.querySelector(`[data-bat-summary="${kw}"]`);

      if (inp.dataset.action === 'spec-v') {
        if (bType === 'lithium') {
          ov.liV = parsed;
          if ((parsed || 0) > 0 && row.lithiumKwh > 0) {
            ov.liAh = round2((row.lithiumKwh * 1000) / parsed);
            if (ahInp) ahInp.value = ov.liAh;
          }
        } else {
          ov.tubV = parsed;
          if ((parsed || 0) > 0 && row.tubularKwh > 0) {
            ov.tubAh = round2((row.tubularKwh * 1000) / parsed);
            if (ahInp) ahInp.value = ov.tubAh;
          }
        }
      } else if (inp.dataset.action === 'spec-ah') {
        if (bType === 'lithium') {
          ov.liAh = parsed;
          if ((parsed || 0) > 0 && row.lithiumKwh > 0) {
            ov.liV = round2((row.lithiumKwh * 1000) / parsed);
            if (vInp) vInp.value = ov.liV;
          }
        } else {
          ov.tubAh = parsed;
          if ((parsed || 0) > 0 && row.tubularKwh > 0) {
            ov.tubV = round2((row.tubularKwh * 1000) / parsed);
            if (vInp) vInp.value = ov.tubV;
          }
        }
      }
      state.specBatteryOverrides[kw] = ov;

      if (summaryEl) {
        if (bType === 'lithium') {
          summaryEl.innerHTML = `<strong>${row.lithiumKwh} kWh</strong> (${getSpecLiV(row) || 0}V × ${getSpecLiAh(row) || 0}Ah)`;
        } else {
          summaryEl.innerHTML = `<strong>${row.tubularKwh} kWh</strong> (${getSpecTubV(row) || 0}V × ${getSpecTubAh(row) || 0}Ah → <strong>${getSpecTubNos(row)} Nos.</strong> <small>12V</small>)`;
        }
      }
    };
  }

  // --- Daily Unit Calculation Tab ---
  function getApplianceDailyKwh(item) {
    if (!item.selected) return 0;
    const w = Math.max(0, Number(item.watts) || 0);
    const qty = Math.max(0, Number(item.quantity) || 0);
    const hrs = Math.max(0, Number(item.hoursPerDay) || 0);
    const duty = Math.min(1, Math.max(0.1, Number(item.dutyFactor) || 1));
    return (w * qty * hrs * duty) / 1000;
  }

  function getDailyCalcTotals() {
    let count = 0;
    let connectedW = 0;
    let totalUnits = 0;
    for (const a of state.dailyAppliances) {
      if (a.selected) {
        count++;
        connectedW += Math.max(0, a.watts) * Math.max(0, a.quantity);
        totalUnits += getApplianceDailyKwh(a);
      }
    }
    return { count, connectedW, totalUnits, monthlyUnits: totalUnits * 30 };
  }

  function renderDailyTabShell() {
    const el = document.getElementById('tab-daily-units');
    el.innerHTML = `
      <div class="ps-specs-top">
        <div>
          <h2 class="ps-note-title">Daily Unit Calculation</h2>
          <div class="ps-note-subtitle">Check appliances &amp; select rating/efficiency to calculate actual Daily Units (kWh/day)</div>
        </div>
        <div class="ps-daily-actions">
          <button type="button" id="clearDailyBtn" class="btn btn-outline-secondary btn-sm">Clear All</button>
          <button type="button" id="applyDailyBtn" class="btn btn-primary btn-sm">Apply 0.0 kWh to Note →</button>
        </div>
      </div>

      <div class="ps-daily-summary">
        <div class="ps-daily-stat">
          <span class="ps-daily-stat-label">Selected Items</span>
          <strong class="ps-daily-stat-val" id="dailyStatCount">0</strong>
        </div>
        <div class="ps-daily-stat">
          <span class="ps-daily-stat-label">Connected Load</span>
          <strong class="ps-daily-stat-val" id="dailyStatLoad">0 W <small>(0.00 kW)</small></strong>
        </div>
        <div class="ps-daily-stat ps-daily-stat-highlight">
          <span class="ps-daily-stat-label">Actual Daily Units</span>
          <strong class="ps-daily-stat-val" id="dailyStatUnits">0.00 kWh/day</strong>
        </div>
        <div class="ps-daily-stat">
          <span class="ps-daily-stat-label">Est. Monthly Units</span>
          <strong class="ps-daily-stat-val" id="dailyStatMonthly">~0 units/mo</strong>
        </div>
      </div>

      <div class="ps-specs-table-wrap" id="dailyTableWrap">
        <table class="table table-hover mb-0 ps-daily-table">
          <thead>
            <tr>
              <th>Appliance</th>
              <th>Rating / Star / Spec</th>
              <th class="text-end">Watts (W)</th>
              <th class="text-end">Qty</th>
              <th class="text-end">Hrs/Day</th>
              <th class="text-end">Daily Units</th>
            </tr>
          </thead>
          <tbody id="dailyTbody"></tbody>
        </table>
      </div>
    `;

    const wrap = document.getElementById('dailyTableWrap');
    wrap.addEventListener('scroll', () => {
      wrap.classList.toggle('is-scrolled-x', wrap.scrollLeft > 4);
    });

    document.getElementById('clearDailyBtn').addEventListener('click', () => {
      state.dailyAppliances.forEach(a => { a.selected = false; });
      renderDailyRows();
      updateDailySummary();
    });

    document.getElementById('applyDailyBtn').addEventListener('click', () => {
      const units = Math.round(getDailyCalcTotals().totalUnits * 10) / 10;
      if (units > 0) {
        state.dailyUnits = units;
      }
      switchTab('note');
    });

    renderDailyRows();
    updateDailySummary();
  }

  function renderDailyRows() {
    const tbody = document.getElementById('dailyTbody');
    if (!tbody) return;
    tbody.innerHTML = state.dailyAppliances.map(item => `
      <tr data-daily-id="${item.id}" class="${item.selected ? 'ps-daily-row-active' : ''}">
        <td>
          <label class="ps-load-check">
            <input type="checkbox" class="form-check-input" data-action="daily-check" data-id="${item.id}" ${item.selected ? 'checked' : ''} />
            <span>
              <span class="ps-load-name">${esc(item.name)}</span>
              <span class="ps-daily-cat">${esc(item.category)}</span>
            </span>
          </label>
        </td>
        <td>
          <select aria-label="${esc(item.name)} rating" class="form-select form-select-sm ps-daily-spec-select" data-action="daily-spec" data-id="${item.id}">
            ${item.specs.map((sp, idx) => `<option value="${idx}" ${item.selectedSpecIndex === idx ? 'selected' : ''}>${esc(sp.label)}</option>`).join('')}
          </select>
        </td>
        <td class="text-end">
          <input aria-label="${esc(item.name)} watts" type="number" min="1" inputmode="numeric" class="form-control form-control-sm ps-daily-num" data-action="daily-watts" data-id="${item.id}" value="${item.watts}" />
        </td>
        <td class="text-end">
          <input aria-label="${esc(item.name)} quantity" type="number" min="0" inputmode="numeric" class="form-control form-control-sm ps-daily-num ps-daily-num-sm" data-action="daily-qty" data-id="${item.id}" value="${item.quantity}" />
        </td>
        <td class="text-end">
          <input aria-label="${esc(item.name)} hours" type="number" min="0" max="24" step="0.5" inputmode="decimal" class="form-control form-control-sm ps-daily-num ps-daily-num-sm" data-action="daily-hrs" data-id="${item.id}" value="${item.hoursPerDay}" />
        </td>
        <td class="text-end">
          <strong data-daily-kwh="${item.id}" class="${item.selected ? '' : 'text-muted'}">${fmt(getApplianceDailyKwh(item))} kWh</strong>
        </td>
      </tr>
    `).join('');

    tbody.onchange = e => {
      const el = e.target;
      const id = el.dataset.id;
      const item = state.dailyAppliances.find(a => a.id === id);
      if (!item) return;

      if (el.dataset.action === 'daily-check') {
        item.selected = el.checked;
        const tr = tbody.querySelector(`tr[data-daily-id="${id}"]`);
        if (tr) tr.classList.toggle('ps-daily-row-active', item.selected);
        updateDailyRowKwh(item);
        updateDailySummary();
      } else if (el.dataset.action === 'daily-spec') {
        const idx = Math.max(0, Number(el.value) || 0);
        const spec = item.specs[idx] || item.specs[0];
        item.selectedSpecIndex = idx;
        item.watts = spec.watts;
        item.dutyFactor = spec.dutyFactor;
        const wattsEl = tbody.querySelector(`input[data-action="daily-watts"][data-id="${id}"]`);
        if (wattsEl) wattsEl.value = item.watts;
        updateDailyRowKwh(item);
        updateDailySummary();
      }
    };

    tbody.oninput = e => {
      const el = e.target;
      const id = el.dataset.id;
      const item = state.dailyAppliances.find(a => a.id === id);
      if (!item) return;
      const num = Math.max(0, Number(el.value) || 0);
      if (el.dataset.action === 'daily-watts') item.watts = num;
      else if (el.dataset.action === 'daily-qty') item.quantity = num;
      else if (el.dataset.action === 'daily-hrs') item.hoursPerDay = num;
      else return;
      updateDailyRowKwh(item);
      updateDailySummary();
    };
  }

  function updateDailyRowKwh(item) {
    const kwhEl = document.querySelector(`[data-daily-kwh="${item.id}"]`);
    if (kwhEl) {
      kwhEl.textContent = `${fmt(getApplianceDailyKwh(item))} kWh`;
      kwhEl.classList.toggle('text-muted', !item.selected);
    }
  }

  function updateDailySummary() {
    const t = getDailyCalcTotals();
    document.getElementById('dailyStatCount').textContent = t.count;
    document.getElementById('dailyStatLoad').innerHTML = `${fmtInt(t.connectedW)} W <small>(${fmt(t.connectedW / 1000)} kW)</small>`;
    document.getElementById('dailyStatUnits').textContent = `${fmt(t.totalUnits)} kWh/day`;
    document.getElementById('dailyStatMonthly').textContent = `~${fmtInt(t.monthlyUnits)} units/mo`;
    const clearBtn = document.getElementById('clearDailyBtn');
    const applyBtn = document.getElementById('applyDailyBtn');
    clearBtn.disabled = t.count === 0;
    applyBtn.disabled = t.totalUnits <= 0;
    applyBtn.textContent = `Apply ${fmt(t.totalUnits, 1)} kWh to Note →`;
  }

  // --- Modals ---
  function renderModal() {
    const root = document.getElementById('modalRoot');
    if (state.selectedMonthlySpec) {
      const mSpec = state.selectedMonthlySpec;
      const ratio = getSpecYieldRatio();
      const data = ODISHA_MONTHLY_YIELD.map(m => {
        const rate = Math.round(m.factor * ratio * 10) / 10;
        return { month: m.month, kwhPerKwDay: rate, kwh: Math.round(mSpec.kw * rate * m.days) };
      });
      const maxKwh = Math.max(...data.map(d => d.kwh), 1);
      const annual = data.reduce((s, d) => s + d.kwh, 0);

      root.innerHTML = `
        <div class="ps-modal-backdrop" id="modalBackdrop">
          <div class="ps-modal-dialog" role="dialog" aria-modal="true">
            <div class="ps-modal-header">
              <div>
                <span>Month-wise Generation — ${mSpec.kw} kWp (${state.specPlantType}, Odisha)</span>
                <div class="ps-modal-sub">Annual Total: ~${fmtInt(annual)} kWh/year</div>
              </div>
              <button type="button" class="btn-close" aria-label="Close" id="modalCloseBtn"></button>
            </div>
            <div class="ps-modal-body ps-modal-pad">
              <div class="ps-month-bars">
                ${data.map(m => `
                  <div class="ps-month-row">
                    <span class="ps-month-name">${m.month}</span>
                    <div class="ps-month-track"><div class="ps-month-fill" style="width:${(m.kwh / maxKwh) * 100}%"></div></div>
                    <span class="ps-month-val">${fmtInt(m.kwh)} <small>kWh</small></span>
                    <span class="ps-month-rate">(${m.kwhPerKwDay}/d)</span>
                  </div>
                `).join('')}
              </div>
            </div>
            <div class="ps-modal-footer">
              <button type="button" class="btn btn-primary btn-sm" id="modalDoneBtn">Close</button>
            </div>
          </div>
        </div>
      `;
      const close = () => { state.selectedMonthlySpec = null; renderModal(); };
      document.getElementById('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') close(); });
      document.getElementById('modalCloseBtn').addEventListener('click', close);
      document.getElementById('modalDoneBtn').addEventListener('click', close);
      return;
    }

    if (state.selectedBackupSpec) {
      const bSpec = state.selectedBackupSpec;
      const bType = state.selectedBackupBatteryType;
      const v = Number(bType === 'lithium' ? getSpecLiV(bSpec) : getSpecTubV(bSpec)) || 0;
      const ah = Number(bType === 'lithium' ? getSpecLiAh(bSpec) : getSpecTubAh(bSpec)) || 0;
      const kwh = v > 0 && ah > 0 ? round2((v * ah) / 1000) : (bType === 'lithium' ? bSpec.lithiumKwh : bSpec.tubularKwh);
      const loadKw = (bSpec.kw * state.backupGraphLoadPct) / 100;
      const dod = bType === 'lithium' ? 0.8 : 0.5;
      const hours = loadKw > 0 ? (kwh * dod * 0.92) / loadKw : 0;
      const maxH = Math.ceil(Math.max(hours, 1));
      const xEnd = Math.min(240, (hours / maxH) * 240);
      const yEnd = bType === 'lithium' ? 82 : 55;
      const points = hours <= 0 ? '20,10 236,10' : `20,10 ${(20 + xEnd * 0.9).toFixed(1)},${yEnd}`;

      root.innerHTML = `
        <div class="ps-modal-backdrop" id="modalBackdrop">
          <div class="ps-modal-dialog" role="dialog" aria-modal="true">
            <div class="ps-modal-header">
              <div>
                <span>${bType === 'lithium' ? 'Lithium (LiFePO4)' : 'Tubular (Lead-Acid)'} Backup Graph — ${bSpec.kw} kW (${v}V)</span>
                <div class="ps-modal-sub">${fmt(kwh)} kWh (${v}V × ${ah}Ah)${bType === 'tubular' ? ` • ${getSpecTubNos(bSpec)} Nos. (12V)` : ''}</div>
              </div>
              <button type="button" class="btn-close" aria-label="Close" id="modalCloseBtn"></button>
            </div>
            <div class="ps-modal-body ps-modal-pad">
              <div class="ps-load-pct-bar">
                <span class="ps-load-pct-label">Load: <strong>${fmt(loadKw)} kW</strong></span>
                <div class="ps-pct-btns">
                  ${[25, 50, 75, 100].map(pct => `<button type="button" class="ps-pct-btn ${state.backupGraphLoadPct === pct ? 'active' : ''}" data-pct="${pct}">${pct}%</button>`).join('')}
                </div>
              </div>
              <div class="ps-graph-card">
                <svg viewBox="0 0 260 115" class="ps-backup-svg" role="img" aria-label="Battery Backup Time Graph">
                  <line x1="20" y1="10" x2="245" y2="10" stroke="#e2e8f0" stroke-width="1" />
                  <line x1="20" y1="55" x2="245" y2="55" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3,3" />
                  ${bType === 'lithium' ? '<line x1="20" y1="82" x2="245" y2="82" stroke="#fecaca" stroke-width="1" stroke-dasharray="3,3" />' : ''}
                  <line x1="20" y1="100" x2="245" y2="100" stroke="#94a3b8" stroke-width="1" />
                  <line x1="20" y1="10" x2="20" y2="100" stroke="#94a3b8" stroke-width="1" />
                  <text x="2" y="13" font-size="7" fill="#64748b">100%</text>
                  <text x="5" y="57" font-size="7" fill="#64748b">50%</text>
                  ${bType === 'lithium' ? '<text x="5" y="84" font-size="7" fill="#dc2626">20%</text>' : ''}
                  <text x="8" y="102" font-size="7" fill="#64748b">0%</text>
                  <text x="20" y="111" font-size="7" fill="#64748b">0h</text>
                  <text x="125" y="111" font-size="7" fill="#64748b">${fmt(maxH / 2, 1)}h</text>
                  <text x="230" y="111" font-size="7" fill="#64748b">${maxH}h</text>
                  <polyline fill="none" stroke="${bType === 'lithium' ? '#ea580c' : '#0284c7'}" stroke-width="2.5" stroke-linecap="round" points="${points}" />
                </svg>
                <div class="ps-graph-legend">
                  <div class="ps-legend-item">
                    <span class="ps-dot ${bType === 'lithium' ? 'ps-dot-li' : 'ps-dot-tub'}"></span>
                    <span>${bType === 'lithium' ? 'Lithium (80% DoD)' : 'Tubular (50% DoD)'}: <strong>${fmt(hours, 1)} hrs</strong></span>
                  </div>
                </div>
              </div>
            </div>
            <div class="ps-modal-footer">
              <button type="button" class="btn btn-primary btn-sm" id="modalDoneBtn">Close</button>
            </div>
          </div>
        </div>
      `;
      const close = () => { state.selectedBackupSpec = null; renderModal(); };
      document.getElementById('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') close(); });
      document.getElementById('modalCloseBtn').addEventListener('click', close);
      document.getElementById('modalDoneBtn').addEventListener('click', close);
      root.querySelectorAll('.ps-pct-btn').forEach(b => {
        b.addEventListener('click', () => {
          state.backupGraphLoadPct = Number(b.dataset.pct);
          renderModal();
        });
      });
      return;
    }

    if (state.plantType === 'Offgrid' && state.isLoadModalOpen) {
      const m = getNoteMetrics();
      const selCount = state.loadItems.filter(i => i.selected).length;
      root.innerHTML = `
        <div class="ps-modal-backdrop" id="modalBackdrop">
          <div class="ps-modal-dialog" role="dialog" aria-modal="true">
            <div class="ps-modal-header">
              <div>
                <span>Simultaneous Load Chart (Offgrid)</span>
                <div class="ps-modal-sub" id="loadModalCount">${selCount} item(s) selected</div>
              </div>
              <button type="button" class="btn-close" aria-label="Close" id="modalCloseBtn"></button>
            </div>
            <div class="ps-modal-body">
              <div class="ps-load-list">
                <div class="ps-load-head">
                  <span>Select &amp; Item</span>
                  <span>Watts (W)</span>
                  <span>Qty</span>
                  <span class="text-end">Total</span>
                </div>
                ${state.loadItems.map(it => `
                  <div class="ps-load-row ${it.selected ? 'is-selected' : ''}" data-load-row="${it.id}">
                    <label class="ps-load-check">
                      <input type="checkbox" class="form-check-input" data-load-check="${it.id}" ${it.selected ? 'checked' : ''} />
                      <span class="ps-load-name">${esc(it.name)}</span>
                    </label>
                    <div class="ps-load-input-wrap">
                      <span class="ps-load-mini-label">W</span>
                      <input type="number" min="0" inputmode="numeric" class="form-control form-control-sm ps-load-num" data-load-w="${it.id}" value="${it.capacityW}" />
                    </div>
                    <div class="ps-load-input-wrap">
                      <span class="ps-load-mini-label">Qty</span>
                      <input type="number" min="0" inputmode="numeric" class="form-control form-control-sm ps-load-num" data-load-q="${it.id}" value="${it.quantity}" />
                    </div>
                    <div class="ps-load-total" data-load-total="${it.id}">${fmtInt(it.selected ? it.capacityW * it.quantity : 0)} W</div>
                  </div>
                `).join('')}
              </div>
              <div class="ps-load-summary" id="loadModalSummary">
                <div class="ps-load-sum-row">
                  <span>Total Simultaneous Load</span>
                  <strong>${fmtInt(m.totalLoadW)} W (${fmt(m.totalLoadKw)} kW)</strong>
                </div>
                <div class="ps-load-sum-row ps-load-sum-highlight">
                  <span>Inverter (Load / 0.8 PF)</span>
                  <strong>${fmt(m.offgridLoadKva)} kVA ${m.offgridStdKva > 0 ? `<span>(Std: ${m.offgridStdKva} kVA)</span>` : ''}</strong>
                </div>
              </div>
            </div>
            <div class="ps-modal-footer justify-content-between">
              <button type="button" class="btn btn-outline-secondary btn-sm" id="loadClearBtn" ${selCount === 0 ? 'disabled' : ''}>Clear</button>
              <button type="button" class="btn btn-primary btn-sm" id="modalDoneBtn">Done</button>
            </div>
          </div>
        </div>
      `;

      const close = () => {
        state.isLoadModalOpen = false;
        renderModal();
        updateNoteResults();
      };
      const updateLoadModalSummary = () => {
        const nm = getNoteMetrics();
        const cnt = state.loadItems.filter(i => i.selected).length;
        document.getElementById('loadModalCount').textContent = `${cnt} item(s) selected`;
        document.getElementById('loadClearBtn').disabled = cnt === 0;
        document.getElementById('loadModalSummary').innerHTML = `
          <div class="ps-load-sum-row">
            <span>Total Simultaneous Load</span>
            <strong>${fmtInt(nm.totalLoadW)} W (${fmt(nm.totalLoadKw)} kW)</strong>
          </div>
          <div class="ps-load-sum-row ps-load-sum-highlight">
            <span>Inverter (Load / 0.8 PF)</span>
            <strong>${fmt(nm.offgridLoadKva)} kVA ${nm.offgridStdKva > 0 ? `<span>(Std: ${nm.offgridStdKva} kVA)</span>` : ''}</strong>
          </div>
        `;
        updateNoteResults();
      };

      document.getElementById('modalBackdrop').addEventListener('click', e => { if (e.target.id === 'modalBackdrop') close(); });
      document.getElementById('modalCloseBtn').addEventListener('click', close);
      document.getElementById('modalDoneBtn').addEventListener('click', close);
      document.getElementById('loadClearBtn').addEventListener('click', () => {
        state.loadItems.forEach(i => { i.selected = false; });
        renderModal();
        updateNoteResults();
      });

      root.querySelectorAll('input[data-load-check]').forEach(cb => {
        cb.addEventListener('change', () => {
          const item = state.loadItems.find(i => i.id === cb.dataset.loadCheck);
          if (!item) return;
          item.selected = cb.checked;
          const rowEl = root.querySelector(`[data-load-row="${item.id}"]`);
          if (rowEl) rowEl.classList.toggle('is-selected', item.selected);
          const totEl = root.querySelector(`[data-load-total="${item.id}"]`);
          if (totEl) totEl.textContent = `${fmtInt(item.selected ? item.capacityW * item.quantity : 0)} W`;
          updateLoadModalSummary();
        });
      });

      root.querySelectorAll('input[data-load-w], input[data-load-q]').forEach(inp => {
        inp.addEventListener('input', () => {
          const id = inp.dataset.loadW || inp.dataset.loadQ;
          const item = state.loadItems.find(i => i.id === id);
          if (!item) return;
          const val = Math.max(0, Number(inp.value) || 0);
          if (inp.dataset.loadW) item.capacityW = val;
          else item.quantity = val;
          const totEl = root.querySelector(`[data-load-total="${item.id}"]`);
          if (totEl) totEl.textContent = `${fmtInt(item.selected ? item.capacityW * item.quantity : 0)} W`;
          updateLoadModalSummary();
        });
      });
      return;
    }

    root.innerHTML = '';
  }

  // --- Tabs & PWA Lifecycle ---
  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.ps-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.getElementById('tab-note').hidden = tab !== 'note';
    document.getElementById('tab-specs').hidden = tab !== 'specs';
    document.getElementById('tab-daily-units').hidden = tab !== 'daily-units';

    if (tab === 'note') updateNoteResults();
  }

  function initPwa() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(() => {
        const badge = document.getElementById('offlineBadge');
        if (badge) badge.hidden = false;
      }).catch(() => {});
    }

    let deferredPrompt = null;
    const installBtn = document.getElementById('installBtn');
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      if (installBtn) installBtn.hidden = false;
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.ps-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    renderNoteTabShell();
    renderSpecsTabShell();
    renderDailyTabShell();
    initPwa();
  });
})();
