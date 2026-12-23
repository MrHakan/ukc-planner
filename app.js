(() => {
  'use strict';

  const E = window.UKCEngine;
  const V = window.UKCVisuals;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Limits and room to spare are rounded down and shortfalls up, so the screen never looks safer than the sum.
  const fmt = (v, d = 2) => Number.isFinite(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : '—';
  const fmtDown = (v, d = 1) => fmt(Math.floor(v * 10 ** d + 1e-6) / 10 ** d, d);
  const fmtUp = (v, d = 2) => fmt(Math.ceil(v * 10 ** d - 1e-6) / 10 ** d, d);
  const signed = (v) => (v >= 0 ? '+' : '') + fmtDown(v, 2);

  const DEFAULTS = {
    lbp: 176.1, beam: 29.4, draftForward: 9.00, draftAft: 9.07, displacement: 35900, cbOverride: 0,
    chartedDepth: 11.69, tideHeight: 0.80, speed: 10.0, waterDensity: 1.025, channelWidth: 0, fwaMm: 180,
    squatMethod: 'barrass-blockage', heelAngle: 0, heelAllowanceManual: 0.07, waveAllowance: 0.20,
    manualDraftCorrection: 0, catzoc: 'MANUAL', surveyAllowanceManual: 0.60, otherAllowance: 0,
    requiredFixed: 1.50, requiredPercent: 15, additionalSafetyMargin: 0,
    bridgeEnabled: '1', chartedBridgeClearance: 60.00, bridgeReferenceTide: 3.78, airDraft: 51.72,
    verticalMotionAllowance: 0.50, bridgeSurveyAllowance: 0.20, requiredAirClearance: 2.00, bridgeSquatCredit: '0'
  };

  const DEFAULT_TIDE_PLAN = {
    start: '00:00', duration: 24, step: 10, maxSpeed: 20,
    events: [
      { time: '00:30', height: 0.40 },
      { time: '06:45', height: 2.40 },
      { time: '13:05', height: 0.50 },
      { time: '19:20', height: 2.50 }
    ]
  };

  // Which field each validation message is about, so the message can lead there.
  const ERROR_FIELDS = [
    [/^LBP/, 'lbp'], [/^Beam/, 'beam'], [/^Forward and aft/, 'draftForward'], [/^Provide displacement/, 'displacement'],
    [/^Charted depth/, 'chartedDepth'], [/^Total water depth/, 'tideHeight'], [/^Water density/, 'waterDensity'],
    [/^CATZOC/, 'surveyAllowanceManual'], [/^Charted bridge/, 'chartedBridgeClearance'], [/air draft/, 'airDraft'],
    [/^Required air/, 'requiredAirClearance']
  ];

  function stored(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }

  const scenariosSaved = stored('ukcPlannerScenarios', []);
  const state = { input: { ...DEFAULTS }, scenarios: Array.isArray(scenariosSaved) ? scenariosSaved.slice(0, 8) : [], heroVisible: true };

  /* ---------- Form ---------- */

  const field = (name) => $(`[data-field="${name}"]`);

  function readForm() {
    const next = {};
    $$('[data-field]').forEach(el => {
      next[el.dataset.field] = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.tagName === 'SELECT' ? el.value : Number(el.value || 0);
    });
    state.input = next;
    return next;
  }

  function writeForm(data) {
    const merged = { ...DEFAULTS, ...data };
    $$('[data-field]').forEach(el => {
      const v = merged[el.dataset.field];
      if (el.type === 'checkbox') el.checked = Number(v) > 0.5;
      else if (v !== undefined && v !== null) el.value = v;
    });
    state.input = merged;
  }

  function timeToMinutes(value) {
    const m = String(value || '00:00').match(/^(\d{1,2}):(\d{2})$/);
    return m ? (Number(m[1]) % 24) * 60 + clamp(Number(m[2]), 0, 59) : 0;
  }

  function formatClock(minute) {
    const total = Math.round(minute), day = Math.floor(total / 1440), m = ((total % 1440) + 1440) % 1440;
    const text = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return day > 0 ? `${text} +${day}d` : text;
  }

  const tideRows = () => $$('#tideEvents .tide-event').map(row => ({
    label: row.querySelector('b'), time: row.querySelector('[data-tide-time]'), height: row.querySelector('[data-tide-height]')
  }));

  function readTidePlan() {
    return {
      start: $('#tideStart').value || '00:00',
      duration: clamp(Number($('#tideDuration').value) || 24, 1, 48),
      step: clamp(Number($('#tideStep').value) || 10, 5, 60),
      maxSpeed: clamp(Number($('#tideMaxSpeed').value) || 20, 5, 30),
      events: tideRows().map(row => ({ time: row.time.value, height: row.height.value }))
    };
  }

  function writeTidePlan(plan) {
    const p = { ...DEFAULT_TIDE_PLAN, ...(plan || {}) };
    $('#tideStart').value = p.start;
    $('#tideDuration').value = p.duration;
    $('#tideStep').value = p.step;
    $('#tideMaxSpeed').value = p.maxSpeed;
    tideRows().forEach((row, i) => {
      const e = p.events?.[i] || { time: '', height: '' };
      row.time.value = e.time;
      row.height.value = e.height;
    });
  }

  // A row without a time or a height is not an event (some days have only three), not a 0.00 m tide at 00:00.
  function tideEventsForEngine(plan) {
    return plan.events.filter(e => e.time && e.height !== '').map(e => ({ minute: timeToMinutes(e.time), height: Number(e.height) }));
  }

  /* ---------- Feedback ---------- */

  function toast(text, undo) {
    const t = $('#toast'), button = t.querySelector('button');
    t.querySelector('span').textContent = text;
    button.hidden = !undo;
    button.onclick = () => { undo(); t.hidden = true; };
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 2500);
  }

  function setBadge(el, status) {
    const text = { PASS: '✓ PASS', TIGHT: '! TIGHT', FAIL: '✕ FAIL', INPUT: '! CHECK INPUT' }[status];
    el.className = `badge ${status.toLowerCase()}`;
    el.textContent = text;
  }

  /* ---------- Result ---------- */

  function verdictText(r, safe) {
    const b = r.bridge, ukcBad = r.margin < 0, airBad = b.enabled && b.margin < 0;
    const limits = b.enabled ? 'both limits' : 'the UKC limit';
    let title, advice;
    if (ukcBad && airBad) title = `UKC is ${fmtUp(-r.margin)} m short and air clearance is ${fmtUp(-b.margin)} m short`;
    else if (ukcBad) title = `UKC is ${fmtUp(-r.margin)} m short of the requirement`;
    else if (airBad) title = `Air clearance is ${fmtUp(-b.margin)} m short of the requirement`;
    else if (r.overallStatus === 'TIGHT') title = `Meets ${limits}, with only ${fmtDown(Math.min(r.status === 'TIGHT' ? r.margin : Infinity, b.status === 'TIGHT' ? b.margin : Infinity), 2)} m to spare`;
    else title = `Meets ${limits} at ${fmt(r.input.speed, 1)} kn`;

    if (airBad) advice = ukcBad ? 'Slowing down cannot fix the air clearance. Look for another time in the tide window.' : 'Air clearance needs a lower tide. Look for another time in the tide window.';
    else if (ukcBad) advice = safe.speed >= 0.1 ? `At this tide, ${fmtDown(safe.speed)} kn or less meets it.` : 'No speed meets it at this tide. Look for a higher tide in the tide window.';
    else advice = safe.bounded ? `At this tide it stays within limits up to ${fmtDown(safe.speed)} kn.` : `At this tide it stays within limits at every speed checked, up to ${fmtDown(safe.speed)} kn.`;
    return { title, advice };
  }

  function renderVerdict(r, safe) {
    const { title, advice } = verdictText(r, safe), b = r.bridge;
    $('#now').dataset.status = r.overallStatus;
    setBadge($('#statusBadge'), r.overallStatus);
    $('#verdictTitle').textContent = title;
    $('#verdictAdvice').textContent = advice;
    $('#margin').textContent = signed(r.margin);
    $('#margin').className = r.status.toLowerCase();
    $('#ukcSub').textContent = `${fmtDown(r.dynamicUKC, 2)} m left, ${fmtUp(r.requiredUKC)} m required`;
    $('#airMargin').textContent = b.enabled ? signed(b.margin) : 'Off';
    $('#airMargin').className = b.enabled ? b.status.toLowerCase() : '';
    $('#airUnit').hidden = !b.enabled;
    $('#airSub').textContent = b.enabled ? `${fmtDown(b.availableAirClearance, 2)} m gap, ${fmtUp(b.requiredAirClearance)} m required` : 'No bridge included';
    $('#safeSpeed').textContent = fmtDown(safe.speed);
    $('#speedSub').textContent = safe.bounded ? 'at this tide' : 'highest speed checked';
    setBadge($('#liveBadge'), r.overallStatus);
    $('#liveText').textContent = `UKC ${signed(r.margin)} m${b.enabled ? `, air ${signed(b.margin)} m` : ''}`;
    $('#liveMax').textContent = `, max ${fmtDown(safe.speed)} kn`;
  }

  function renderErrors(errors) {
    $('#now').dataset.status = 'INPUT';
    setBadge($('#statusBadge'), 'INPUT');
    setBadge($('#liveBadge'), 'INPUT');
    $('#liveText').textContent = errors.length === 1 ? '1 value to fix' : `${errors.length} values to fix`;
    $('#liveMax').textContent = '';
    $('#verdictTitle').textContent = 'No result until the input is fixed';
    $('#verdictAdvice').textContent = '';
    $('#errors').replaceChildren(...errors.map(text => {
      const li = document.createElement('li'), name = ERROR_FIELDS.find(([pattern]) => pattern.test(text))?.[1];
      li.append(text + ' ');
      if (name) {
        const go = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Go to field' });
        go.dataset.goto = name;
        li.append(go);
      }
      return li;
    }));
  }

  function markInvalid(errors) {
    const bad = new Set(errors.map(text => ERROR_FIELDS.find(([pattern]) => pattern.test(text))?.[1]));
    $$('[data-field]').forEach(el => bad.has(el.dataset.field) ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid'));
  }

  /* ---------- Inputs panel ---------- */

  function renderInputsPanel(input, r, safe, events) {
    const sum = (...values) => values.reduce((a, v) => a + Math.max(0, v), 0);
    $('#recapShip').textContent = `${fmt(input.lbp, 1)} × ${fmt(input.beam, 1)} m, ${fmt(input.draftForward)} / ${fmt(input.draftAft)} m`;
    $('#recapBridge').textContent = Number(input.bridgeEnabled) ? `${fmt(input.chartedBridgeClearance)} m, air draft ${fmt(input.airDraft)} m` : 'Not included';
    $('#recapAllowances').textContent = r ? `${fmt(sum(r.heelAllowance, r.waveAllowance, r.surveyAllowance, r.otherAllowance))} m in total` : '';
    $('#recapWater').textContent = `${{ 'barrass-blockage': 'Barrass', 'simple-confined': 'Simple confined', 'simple-open': 'Simple open' }[input.squatMethod]}, ${fmt(input.waterDensity, 3)} t/m³`;
    $('#recapPolicy').textContent = `${fmt(input.requiredFixed)} m or ${fmt(input.requiredPercent, 0)}%${input.additionalSafetyMargin > 0 ? ` + ${fmt(input.additionalSafetyMargin)} m` : ''}`;
    $('#bridgeFields').disabled = !Number(input.bridgeEnabled);
    $('#heelHint').textContent = input.heelAllowanceManual > 0 && input.heelAngle ? 'The heel angle is not used while the override is above 0.' : 'A heel override above 0 replaces the heel angle.';
    $('#formulaNote').innerHTML = {
      'simple-open': 'Squat = Cb × V² / 100',
      'simple-confined': 'Squat = 2 × Cb × V² / 100',
      'barrass-blockage': 'Squat = Cb × S<sup>0.81</sup> × V<sup>2.08</sup> / 20, where S is the share of the channel section the ship fills'
    }[input.squatMethod];

    const speed = $('#speedSlider'), tide = $('#tideSlider');
    speed.max = Math.max(25, Math.ceil(input.speed));
    speed.value = input.speed;
    speed.style.setProperty('--limit', safe ? `${clamp(safe.speed / speed.max * 100, 0, 100)}%` : '100%');
    $('#speedHint').textContent = !safe ? '' : safe.bounded ? `Max at this tide: ${fmtDown(safe.speed)} kn.` : 'Within limits at every speed checked.';
    const heights = [input.tideHeight, ...events.map(e => e.height)];
    tide.min = Math.min(0, Math.floor(Math.min(...heights)));
    tide.max = Math.max(1, Math.ceil(Math.max(...heights)));
    tide.value = input.tideHeight;
  }

  /* ---------- Tide window ---------- */

  function labelTideRows() {
    const rows = tideRows(), used = rows.filter(row => row.time.value && row.height.value !== '');
    const mean = used.reduce((a, row) => a + Number(row.height.value), 0) / (used.length || 1);
    rows.forEach(row => { row.label.textContent = !used.includes(row) ? '—' : Number(row.height.value) >= mean ? 'HW' : 'LW'; });
  }

  function hourTicks(start, end) {
    return (room) => {
      const step = [60, 120, 180, 240, 360, 720].find(s => (end - start) / s <= room) || 1440;
      const out = [];
      for (let t = Math.ceil(start / step) * step; t <= end; t += step) out.push({ v: t, label: formatClock(t).replace(/ .*/, '') });
      return out;
    };
  }

  function renderTide(input, plan, events) {
    const usable = events.length >= 2;
    $('#tideBody').hidden = !usable;
    if (!usable) {
      $('#tideSummary').textContent = 'Enter at least two predictions, each with a time and a height.';
      return;
    }
    const start = timeToMinutes(plan.start), end = start + plan.duration * 60;
    const options = { startMinute: start, durationMinutes: plan.duration * 60, stepMinutes: plan.step, maxSpeed: plan.maxSpeed };
    const series = E.tideWindowSeries(input, events, options);
    const windows = E.safeWindows(input, events, options);
    const bridge = Number(input.bridgeEnabled) > 0.5;
    const at = `at ${fmt(input.speed, 1)} kn`;
    const allDay = windows.length === 1 && windows[0].startMinute === start && windows[0].endMinute === end;
    $('#tideSummary').textContent = !windows.length ? `No time in this period meets the limits ${at}. Try a lower speed.`
      : allDay ? `Within limits for the whole period ${at}.`
      : `${windows.length} ${windows.length === 1 ? 'window' : 'windows'} within limits ${at}.`;

    // The minute after a window ends is already outside it, so NO-GO blocks start one minute later.
    const strip = [], noGo = [];
    let cursor = start;
    for (const w of windows) {
      if (w.startMinute > cursor) noGo.push([cursor, w.startMinute]);
      strip.push({ from: w.startMinute, to: w.endMinute, ok: true, text: `✓ ${formatClock(w.startMinute)} to ${formatClock(w.endMinute)}` });
      cursor = w.endMinute;
    }
    if (cursor < end) noGo.push([cursor, end]);
    noGo.forEach(([a, b]) => strip.push({ from: a, to: b, ok: false, text: '✕ NO-GO' }));

    const zero = (label) => ({ values: series.map(() => 0), label });
    const panels = [
      { title: 'Tide height, m', values: series.map(p => p.tide), area: true },
      { title: 'UKC margin, m', values: series.map(p => p.ukcMargin), limit: zero('Limit') }
    ];
    if (bridge) panels.push({ title: 'Air margin, m', values: series.map(p => p.airMargin), limit: zero('Limit') });
    V.drawStrip($('#tideChart'), {
      label: `Tide height and margins from ${formatClock(start)} to ${formatClock(end)}. ${$('#tideSummary').textContent}`,
      x: series.map(p => p.minute), xMin: start, xMax: end, xTicks: hourTicks(start, end), xTitle: 'Time', panels, strip, noGo, panelHeight: 92,
      tip: i => {
        const p = series[i], rows = [[p.safe ? '✓ Within limits' : '✕ NO-GO', ''], [`${fmt(p.tide)} m`, 'tide'], [`${signed(p.ukcMargin)} m`, 'UKC margin']];
        if (p.airMargin !== null) rows.push([`${signed(p.airMargin)} m`, 'air margin']);
        rows.push([`${fmtDown(p.safeSpeed)} kn`, 'max speed']);
        return { title: formatClock(p.minute), rows };
      }
    });

    $('#tideWindows').innerHTML = windows.map(w => `<li><b>${formatClock(w.startMinute)} to ${formatClock(w.endMinute)}</b>
      <span>${Math.floor(w.durationMinutes / 60)} h ${String(w.durationMinutes % 60).padStart(2, '0')} min</span>
      <span>Tightest point: UKC ${signed(w.minimumUKCMargin)} m${w.minimumAirMargin === null ? '' : `, air ${signed(w.minimumAirMargin)} m`}</span>
      <span>Lowest max speed ${fmtDown(w.minimumSpeedCeiling)} kn</span></li>`).join('');

    const every = Math.max(1, Math.round(60 / plan.step));
    const rows = series.filter((_, i) => i % every === 0 || i === series.length - 1);
    $('#tideTable').innerHTML = `<thead><tr><th>Time</th><th>Tide</th><th>UKC left</th><th>UKC margin</th>${bridge ? '<th>Bridge clearance</th><th>Air margin</th>' : ''}<th>Max speed</th><th>Status</th></tr></thead><tbody>${rows.map(p => `<tr class="${p.safe ? '' : 'no'}"><th scope="row">${formatClock(p.minute)}</th><td>${fmt(p.tide)} m</td><td>${fmt(p.dynamicUKC)} m</td><td>${signed(p.ukcMargin)} m</td>${bridge ? `<td>${fmt(p.bridgeClearance)} m</td><td>${signed(p.airMargin)} m</td>` : ''}<td>${fmtDown(p.safeSpeed)} kn</td><td>${p.safe ? '✓ OK' : '✕ NO-GO'}</td></tr>`).join('')}</tbody>`;
  }

  /* ---------- Speed ---------- */

  function renderSpeed(input, safe) {
    const top = clamp(Number($('#chartMaxSpeed').value) || 20, 5, 30);
    const series = E.speedSeries(input, top, 0.25);
    const first = series[0];
    V.drawStrip($('#speedChart'), {
      label: `Squat and UKC from 0 to ${top} knots. Highest speed within limits ${fmtDown(safe.speed)} knots.`,
      x: series.map(p => p.speed), xMin: 0, xMax: top, xTitle: 'Speed through water, kn', panelHeight: 120,
      xTicks: room => { const step = [1, 2, 5, 10].find(s => top / s <= room) || 10; return Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => ({ v: i * step, label: String(i * step) })); },
      panels: [
        { title: 'Squat, m', values: series.map(p => p.squat), area: true },
        { title: 'UKC left, m', values: series.map(p => p.dynamicUKC), limit: { values: series.map(p => p.requiredUKC), label: `Required ${fmtUp(first.requiredUKC)} m` } }
      ],
      noGo: safe.bounded && safe.speed < top ? [[safe.speed, top]] : [],
      markers: [{ v: input.speed, label: `Now ${fmt(input.speed, 1)}`, before: input.speed <= safe.speed }, ...(safe.bounded ? [{ v: safe.speed, label: `Max ${fmtDown(safe.speed)}`, cls: 'edge', before: input.speed > safe.speed }] : [])],
      tip: i => {
        const p = series[i], rows = [[p.overallSafe ? '✓ Within limits' : '✕ NO-GO', ''], [`${fmt(p.squat)} m`, 'squat'], [`${fmt(p.dynamicUKC)} m`, 'UKC left'], [`${fmtUp(p.requiredUKC)} m`, 'required']];
        return { title: `${fmt(p.speed, 1)} kn`, rows };
      }
    });
    renderSquatTable(input);
  }

  function renderSquatTable(input) {
    const depthNow = input.chartedDepth + input.tideHeight, from = Math.max(5, Math.floor(Math.max(5, depthNow) - 3));
    // The current depth and speed take the place of the nearest round value, so the outlined cell is this passage.
    const withNow = (list, now) => {
      const near = list.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a);
      return list.map(v => v === near ? now : v);
    };
    const depths = withNow(Array.from({ length: 9 }, (_, i) => from + i), depthNow), speeds = withNow([4, 6, 8, 10, 12, 14, 16, 18, 20], input.speed);
    const head = (v, now, unit, d) => v === now ? `<b>${fmt(v, d)} ${unit}</b>` : `${v} ${unit}`;
    $('#squatTable').innerHTML = `<thead><tr><th>Total depth</th>${speeds.map(v => `<th>${head(v, input.speed, 'kn', 1)}</th>`).join('')}</tr></thead><tbody>${
      E.squatMatrix(input, depths, speeds).map(row => `<tr><th scope="row">${head(row.depth, depthNow, 'm', 2)}</th>${row.cells.map(c =>
        `<td class="${c.safe ? 'ok' : 'no'}${row.depth === depthNow && c.speed === input.speed ? ' here' : ''}" title="${c.safe ? 'Meets' : 'Does not meet'} the UKC requirement. UKC left: ${fmtDown(c.dynamicUKC, 2)} m">${fmt(c.squat)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  }

  /* ---------- Compare ---------- */

  function renderScenarios() {
    const host = $('#scenarios');
    if (!state.scenarios.length) {
      host.innerHTML = '<p class="empty">Add this passage, change the speed or tide, then add it again to see them side by side.</p>';
      return;
    }
    host.innerHTML = `<div class="scroll"><table><thead><tr><th>Passage</th><th>Speed</th><th>Tide</th><th>Total depth</th><th>Draft</th><th>Squat</th><th>UKC margin</th><th>Air margin</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${
      state.scenarios.map((s, i) => {
        const r = E.calculate(s.input), valid = !E.validate(s.input).length;
        const status = !valid ? '! CHECK INPUT' : { PASS: '✓ PASS', TIGHT: '! TIGHT', FAIL: '✕ FAIL' }[r.overallStatus];
        return `<tr class="${valid && r.overallStatus !== 'FAIL' ? '' : 'no'}"><th scope="row">${esc(s.name)}</th><td>${fmt(s.input.speed, 1)} kn</td><td>${fmt(s.input.tideHeight)} m</td><td>${fmt(r.totalDepth)} m</td><td>${fmt(r.adjustedDraft)} m</td><td>${fmt(r.squat)} m</td><td>${valid ? `${signed(r.margin)} m` : '—'}</td><td>${valid && r.bridge.enabled ? `${signed(r.bridge.margin)} m` : '—'}</td><td>${status}</td><td class="row-actions"><button type="button" data-load="${i}" aria-label="Load ${esc(s.name)}">Load</button><button type="button" data-delete="${i}" aria-label="Delete ${esc(s.name)}">Delete</button></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function storeScenarios() {
    localStorage.setItem('ukcPlannerScenarios', JSON.stringify(state.scenarios));
    renderScenarios();
  }

  function addScenario() {
    const input = readForm();
    if (E.validate(input).length) return toast('Fix the input first, then add the passage.');
    const next = state.scenarios.reduce((max, s) => Math.max(max, Number(String(s.name).match(/\d+/)?.[0]) || 0), 0) + 1;
    state.scenarios.push({ name: `Passage ${next}`, input: { ...input }, createdAt: Date.now() });
    const dropped = state.scenarios.length > 8 ? state.scenarios.shift() : null;
    storeScenarios();
    toast(dropped ? `Passage added. ${dropped.name} was removed, the list holds 8.` : 'Passage added');
  }

  /* ---------- Working ---------- */

  const sumRows = (title, rows) => `<h3>${title}</h3><dl>${rows.map(([name, value, total]) => `<div class="${total ? 'total' : ''}"><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  const plus = (v) => `${v >= 0 ? '+' : '−'} ${fmt(Math.abs(v))} m`;
  const minus = (v) => `${v >= 0 ? '−' : '+'} ${fmt(Math.abs(v))} m`;

  function renderWorking(r) {
    const i = r.input, b = r.bridge;
    const end = r.trim > 0 ? 'aft' : r.trim < 0 ? 'forward' : 'even keel';
    $('#breakdown').innerHTML = sumRows('Under keel clearance', [
      ['Charted depth', plus(i.chartedDepth)],
      ['Tide height', plus(i.tideHeight)],
      ['Total water depth', `${fmt(r.totalDepth)} m`, true],
      [`Deepest draft (${end})`, minus(r.deepestDraft)],
      ['Density and manual draft correction', minus(r.densityDraftCorrection)],
      ['Static UKC', `${fmt(r.grossUKC)} m`, true],
      ['Squat', minus(r.squat)],
      [i.heelAllowanceManual > 0 && i.heelAngle ? 'Heel (override; heel angle not used)' : 'Heel', minus(r.heelAllowance)],
      ['Waves', minus(r.waveAllowance)],
      ['Survey and CATZOC', minus(r.surveyAllowance)],
      ['Other', minus(r.otherAllowance)],
      ['UKC left', `${fmtDown(r.dynamicUKC, 2)} m`, true],
      ['Required UKC', `− ${fmtUp(r.requiredUKC)} m`],
      ['UKC margin', `${signed(r.margin)} m`, true]
    ]);
    $('#bridgeBreakdown').innerHTML = !b.enabled ? '<h3>Air clearance</h3><p class="empty">No bridge included. Turn it on under Bridge in the inputs.</p>' : sumRows('Air clearance', [
      ['Charted vertical clearance', plus(b.chartedVerticalClearance)],
      ['Reference tide', plus(b.referenceTide)],
      ['Tide height', minus(b.tideHeight)],
      ['Bridge clearance now', `${fmt(b.currentVerticalClearance)} m`, true],
      ["Ship's air draft", minus(b.airDraft)],
      ['Vertical motion', minus(b.verticalMotionAllowance)],
      ['Survey allowance', minus(b.surveyAllowance)],
      ['Squat credit', plus(b.squatCredit)],
      ['Gap above the ship', `${fmt(b.availableAirClearance)} m`, true],
      ['Required air margin', minus(b.requiredAirClearance)],
      ['Air margin', `${signed(b.margin)} m`, true]
    ]);

    const squat = { 'barrass-blockage': 'Cb × S^0.81 × V^2.08 / 20', 'simple-confined': '2 × Cb × V² / 100', 'simple-open': 'Cb × V² / 100' }[r.squatMethod];
    const rows = [
      ['Mean draft', `(${fmt(i.draftForward)} + ${fmt(i.draftAft)}) / 2`, `${fmt(r.meanDraft, 3)} m`],
      ['Adjusted draft', `max(${fmt(i.draftForward)}, ${fmt(i.draftAft)}) ${r.densityDraftCorrection >= 0 ? '+' : '−'} ${fmt(Math.abs(r.densityDraftCorrection), 3)}`, `${fmt(r.adjustedDraft, 3)} m`],
      ['Block coefficient Cb', i.cbOverride > 0 ? 'entered by hand' : '(displacement / density) / (LBP × beam × mean draft)', fmt(r.cb, 3)],
      ['Barrass width of influence', 'beam × (7.7 + 20 × (1 − Cb)²)', `${fmt(r.widthInfluence, 1)} m`],
      ['Channel width used', i.channelWidth > 0 ? 'channel width, up to the width of influence' : 'width of influence (open water)', `${fmt(r.effectiveWidth, 1)} m`],
      ['Blockage factor S', '(beam × mean draft) / (channel width × total depth)', fmt(r.blockage, 4)],
      ['Squat', squat, `${fmt(r.squat, 3)} m`],
      ['Required UKC', `max(${fmt(i.requiredFixed)} m, ${fmt(i.requiredPercent, 0)}% × adjusted draft) + ${fmt(Math.max(0, i.additionalSafetyMargin))} m`, `${fmtUp(r.requiredUKC)} m`]
    ];
    $('#formulaTrace').innerHTML = rows.map(([name, formula, value]) => `<div><dt>${name}</dt><dd><code>${formula}</code><b>${value}</b></dd></div>`).join('');
  }

  /* ---------- Flow ---------- */

  function recalc() {
    const input = readForm(), plan = readTidePlan(), events = tideEventsForEngine(plan), errors = E.validate(input);
    const invalid = errors.length > 0;
    labelTideRows();
    markInvalid(errors);
    // Results of the previous input must not stay on screen as if they belonged to this one.
    $('#layout').classList.toggle('invalid-input', invalid);
    $('#errors').hidden = !invalid;
    $('#readouts').hidden = invalid;
    if (invalid) {
      renderInputsPanel(input, null, null, events);
      renderErrors(errors);
      return;
    }
    const r = E.calculate(input), safe = E.maxSafeSpeed(input, Math.max(25, input.speed + 5));
    renderInputsPanel(input, r, safe, events);
    renderVerdict(r, safe);
    V.drawWhole($('#sectionWhole'), r);
    V.drawKeel($('#sectionKeel'), r);
    renderTide(input, plan, events);
    renderSpeed(input, safe);
    renderWorking(r);
  }

  function schedule() {
    cancelAnimationFrame(schedule.frame);
    schedule.frame = requestAnimationFrame(recalc);
  }

  function replaceAll(input, plan, message) {
    const before = { input: readForm(), plan: readTidePlan() };
    writeForm(input);
    if (plan) writeTidePlan(plan);
    recalc();
    toast(message, () => { writeForm(before.input); writeTidePlan(before.plan); recalc(); });
  }

  function goToField(name) {
    const el = field(name), group = el.closest('details');
    if (group) group.open = true;
    el.focus();
    el.scrollIntoView({ block: 'center' });
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('meta[name="theme-color"]').content = theme === 'night' ? '#0a1014' : '#e4edf1';
    $$('[data-set-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setTheme === theme)));
  }

  function bind() {
    $('#inputs').addEventListener('input', e => {
      if (e.target.id === 'speedSlider') field('speed').value = e.target.value;
      if (e.target.id === 'tideSlider') field('tideHeight').value = e.target.value;
      schedule();
    });
    $('#tide').addEventListener('input', e => { if (e.target.id !== 'tideAt') schedule(); });
    $('#chartMaxSpeed').addEventListener('input', schedule);
    $('#errors').addEventListener('click', e => { if (e.target.dataset.goto) goToField(e.target.dataset.goto); });

    $('#sampleBtn').addEventListener('click', () => replaceAll(DEFAULTS, DEFAULT_TIDE_PLAN, 'Example loaded'));
    $('#saveBtn').addEventListener('click', () => {
      localStorage.setItem('ukcPlannerCurrent', JSON.stringify({ input: readForm(), tidePlan: readTidePlan() }));
      toast('Passage saved in this browser');
    });
    $('#printBtn').addEventListener('click', () => window.print());
    $('#applyTide').addEventListener('click', () => {
      const events = tideEventsForEngine(readTidePlan());
      if (events.length < 2) return toast('Enter at least two predictions first.');
      const time = $('#tideAt').value || '00:00', height = E.tideHeightAt(events, timeToMinutes(time)).toFixed(2);
      replaceAll({ ...readForm(), tideHeight: height }, null, `Tide height set to ${height} m, predicted for ${time}`);
    });

    $('#addScenarioBtn').addEventListener('click', addScenario);
    $('#scenarios').addEventListener('click', e => {
      const { load, delete: del } = e.target.dataset;
      if (load !== undefined) replaceAll(state.scenarios[Number(load)].input, null, `${state.scenarios[Number(load)].name} loaded`);
      if (del !== undefined) {
        const index = Number(del), [removed] = state.scenarios.splice(index, 1);
        storeScenarios();
        toast(`${removed.name} deleted`, () => { state.scenarios.splice(index, 0, removed); storeScenarios(); });
      }
    });

    $$('[data-set-theme]').forEach(b => b.addEventListener('click', () => {
      setTheme(b.dataset.setTheme);
      localStorage.setItem('ukcPlannerTheme', b.dataset.setTheme);
    }));

    // Closed groups print as headings only, so open them for the report and close them again.
    let closed = [];
    window.addEventListener('beforeprint', () => { closed = $$('details:not([open])'); closed.forEach(d => { d.open = true; }); });
    window.addEventListener('afterprint', () => closed.forEach(d => { d.open = false; }));

    // The short result bar takes over when the full result scrolls out of view.
    new IntersectionObserver(([entry]) => { $('#livebar').hidden = entry.isIntersecting; }, { rootMargin: '-56px 0px 0px' }).observe($('#now'));
  }

  const saved = stored('ukcPlannerCurrent', null);
  writeForm(saved?.input || saved || DEFAULTS);
  writeTidePlan(saved?.tidePlan || DEFAULT_TIDE_PLAN);
  const now = new Date();
  $('#tideAt').value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (matchMedia('(max-width: 899px)').matches) $('[data-group="ship"]').open = false;
  setTheme(document.documentElement.dataset.theme);
  bind();
  renderScenarios();
  recalc();
})();
