// SVG drawings and charts. Colours come from CSS classes, so day, night and print need no redraw.
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const m = (v, d = 2) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)} m`;
  // Same rounding as the result: room down, requirement up.
  const down = (v) => m(Math.floor(v * 100 + 1e-6) / 100);
  const up = (v) => m(Math.ceil(v * 100 - 1e-6) / 100);
  const isNarrow = () => matchMedia('(max-width: 899px)').matches;

  function add(parent, name, attrs = {}, text) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  function canvas(host, height, label) {
    const w = Math.max(280, Math.round(host.clientWidth || 600));
    host.replaceChildren();
    const svg = add(host, 'svg', { viewBox: `0 0 ${w} ${height}`, width: '100%', role: 'img', 'aria-label': label });
    return { svg, w };
  }

  // Redraw on width changes with the arguments of the last call.
  function responsive(draw) {
    const last = new WeakMap(), widths = new WeakMap();
    const observer = new ResizeObserver(entries => entries.forEach(({ target }) => {
      if (target.clientWidth && widths.get(target) !== target.clientWidth) run(target);
    }));
    function run(host) { widths.set(host, host.clientWidth); draw(host, ...last.get(host)); }
    return (host, ...args) => { last.set(host, args); observer.observe(host); run(host); };
  }

  // The black and white scale from the border of a paper chart. Each block is `step` metres.
  function scaleBar(svg, x, y, from, to, step, every) {
    for (let k = Math.floor(from / step); k * step < to - 1e-9; k++) {
      const a = Math.max(from, k * step), b = Math.min(to, (k + 1) * step);
      if (b > a) add(svg, 'rect', { x, y: y(b), width: 7, height: y(a) - y(b), class: k % 2 ? 'scale-a' : 'scale-b' });
      if (k % every === 0 && k * step >= from) add(svg, 'text', { x: x - 5, y: y(k * step) + 4, class: 'tick end' }, Number(Math.abs(k * step).toFixed(1)));
    }
  }

  const labelEvery = (stepPx, minPx) => [1, 2, 5, 10].find(k => k * stepPx >= minPx) || 20;
  const niceStep = (perMetre, minPx) => [0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find(s => s * perMetre >= minPx) || 50;

  function dimension(svg, x, yTop, yBottom, name, value, cls = '') {
    const g = add(svg, 'g', { class: `dim ${cls}` });
    add(g, 'path', { d: `M${x} ${yTop}V${yBottom}M${x - 5} ${yTop}h10M${x - 5} ${yBottom}h10` });
    const mid = (yTop + yBottom) / 2;
    add(g, 'text', { x: x + 9, y: mid - 3 }, name);
    add(g, 'text', { x: x + 9, y: mid + 13, class: 'strong' }, value);
  }

  // Bridge, ship and seabed on one true scale, horizontally as well as vertically.
  const drawWhole = responsive((host, r) => {
    const b = r.bridge, T = Math.max(0.1, r.adjustedDraft), depth = Math.max(0.1, r.totalDepth);
    const air = b.enabled ? b.airDraft : 0, beam = Math.max(1, r.input.beam);
    const H = isNarrow() ? 390 : 440, bed = 30, deck = b.enabled ? 24 : 0, pad = b.enabled ? 0 : 14;
    const top = b.enabled ? Math.max(b.currentVerticalClearance, b.effectiveAirDraft, 1) : Math.max(T * 1.5, 10);
    const label = b.enabled
      ? `Ship with ${m(T)} draft in ${m(depth)} of water under a bridge with ${m(b.currentVerticalClearance)} clearance. Gap above the ship ${down(b.availableAirClearance)}.`
      : `Ship with ${m(T)} draft in ${m(depth)} of water.`;
    const { svg, w } = canvas(host, H, label);
    const s = Math.min((H - bed - deck - pad) / (top + depth), (w - 232) / beam);
    const surface = H - bed - depth * s, y = v => surface - v * s;

    add(svg, 'rect', { x: 0, y: 0, width: w, height: H, class: 'sky' });
    add(svg, 'rect', { x: 0, y: surface, width: w, height: H - surface, class: 'water' });
    add(svg, 'rect', { x: 0, y: H - bed, width: w, height: bed, class: 'land' });
    add(svg, 'text', { x: 52, y: H - 11, class: 'land-text' }, 'Seabed');

    const left = 46, right = w - 176, cx = (left + right) / 2 + 4, half = beam * s / 2;
    const channel = r.input.channelWidth > 0 ? r.effectiveWidth * s / 2 : Infinity;
    if (cx - channel > left) add(svg, 'path', { d: `M0 ${surface}H${cx - channel - 6}L${cx - channel} ${H - bed + 1}H0Z`, class: 'land' });
    if (cx + channel < w) add(svg, 'path', { d: `M${w} ${surface}H${cx + channel + 6}L${cx + channel} ${H - bed + 1}H${w}Z`, class: 'land' });

    const airNow = air || T * 1.2, deckY = y(Math.min(airNow * 0.22, T)), keel = y(-T), bilge = Math.min(half * 0.25, T * s * 0.35);
    const ship = add(svg, 'g', { class: 'ship' });
    if (air) add(ship, 'path', { d: `M${cx} ${y(air * 0.6)}V${y(air)}M${cx - 9} ${y(air * 0.86)}h18M${cx - 6} ${y(air * 0.93)}h12`, class: 'mast' });
    add(ship, 'rect', { x: cx - half * 0.7, y: y(airNow * 0.62), width: half * 1.4, height: Math.max(0, deckY - y(airNow * 0.62)), class: 'house' });
    const winY = y(airNow * 0.55);
    add(ship, 'rect', { x: cx - half, y: winY - 5, width: half * 2, height: Math.max(3, half * 0.12) + 10, class: 'house' });
    if (airNow * s > 90) for (let k = -2; k <= 2; k++) add(ship, 'rect', { x: cx + k * half * 0.25 - half * 0.08, y: winY, width: half * 0.16, height: Math.max(3, half * 0.12), class: 'window' });
    add(ship, 'path', { d: `M${cx - half} ${deckY}H${cx + half}V${keel - bilge}Q${cx + half} ${keel} ${cx + half - bilge} ${keel}H${cx - half + bilge}Q${cx - half} ${keel} ${cx - half} ${keel - bilge}Z`, class: 'hull' });
    add(svg, 'path', { d: `M0 ${surface}H${w}`, class: 'surface' });

    const step = niceStep(s, 9);
    scaleBar(svg, 34, y, -depth, b.enabled ? b.currentVerticalClearance : top, step, labelEvery(step * s, 26));

    const x1 = w - 162, x2 = w - 80;
    if (b.enabled) {
      const deckBottom = y(b.currentVerticalClearance), envelope = y(b.effectiveAirDraft);
      add(svg, 'rect', { x: 0, y: deckBottom - deck, width: w, height: deck, class: 'bridge-deck' });
      add(svg, 'text', { x: 52, y: deckBottom - 8, class: 'bridge-text' }, 'Bridge');
      add(svg, 'path', { d: `M${cx - half} ${envelope}H${x1}`, class: 'limit' });
      dimension(svg, x1, envelope, surface, 'Air draft', m(b.effectiveAirDraft));
      const gap = add(svg, 'g', { class: `dim gap ${b.status.toLowerCase()}` });
      add(gap, 'path', { d: `M${x1} ${deckBottom}V${envelope}` });
      const gy = clamp((deckBottom + envelope) / 2 + 5, deckBottom + 16, H);
      add(gap, 'text', { x: x1 - 9, y: gy, class: 'end strong' }, `Gap ${down(b.availableAirClearance)}`);
      dimension(svg, x2, deckBottom, surface, 'Clearance', m(b.currentVerticalClearance));
    }
    dimension(svg, x1, surface, keel, 'Draft', m(T));
    dimension(svg, x2, surface, H - bed, 'Depth', m(depth));
  });

  // Keel to seabed, enlarged: what the allowances use up, and what is left against the requirement.
  const drawKeel = responsive((host, r) => {
    const H = isNarrow() ? 360 : 440, bed = 30, hullPx = 34;
    const { svg, w } = canvas(host, H, `Of ${m(r.grossUKC)} under the keel, ${down(r.dynamicUKC)} is left after squat and allowances. Required: ${up(r.requiredUKC)}. Margin ${down(r.margin)}.`);
    const aground = r.grossUKC <= 0, lo = Math.min(0, r.dynamicUKC);
    // Aground, the requirement is far above the picture: show the keel in the bottom instead.
    const hi = aground ? -lo * 0.3 : Math.max(r.grossUKC, r.requiredUKC * 1.08, 0.5);
    const s = (H - bed - hullPx) / (hi - lo), y = v => H - bed - (v - lo) * s;
    const barX = 52, barW = clamp(w * 0.24, 70, 130), textX = barX + barW + 12;

    add(svg, 'defs').innerHTML = '<pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="7" class="hatch-ink"/></pattern>';
    add(svg, 'rect', { x: 0, y: 0, width: w, height: H, class: 'water' });
    add(svg, 'rect', { x: 0, y: y(0), width: w, height: H - y(0), class: 'land' });
    add(svg, 'text', { x: textX, y: Math.min(H - 10, y(0) + 20), class: 'land-text' }, 'Seabed');

    // Required zone, measured up from the seabed.
    if (!aground) add(svg, 'rect', { x: 0, y: y(r.requiredUKC), width: w, height: y(0) - y(r.requiredUKC), class: 'required' });

    const keelY = y(r.grossUKC);
    add(svg, 'path', { d: `M0 0H${w}V${keelY}H0Z`, class: 'hull' });
    add(svg, 'text', { x: textX, y: Math.max(20, keelY - 12), class: 'hull-text' }, aground ? `Aground, keel ${m(-r.grossUKC)} into the seabed` : `Keel, ${m(r.grossUKC)} above seabed`);
    if (aground) add(svg, 'path', { d: `M0 ${y(0)}H${w}`, class: 'bed-line' });

    const parts = [
      ['Squat', r.squat, 'squat'], ['Heel', r.heelAllowance, 'other'], ['Waves', r.waveAllowance, 'other'],
      ['Survey', r.surveyAllowance, 'other'], ['Other', r.otherAllowance, 'other']
    ].filter(p => p[1] > 0.0005);
    // Labels go last, over the limit line.
    const labels = document.createElementNS(NS, 'g');
    let level = r.grossUKC, labelY = keelY + 4;
    const floor = H - 8 - (parts.length - 1) * 18;
    parts.forEach(([name, value, cls], k) => {
      const a = y(level), b = y(level - value), mid = (a + b) / 2;
      add(svg, 'rect', { x: barX, y: a + 1, width: barW, height: Math.max(1.5, b - a - 2), rx: Math.min(3, (b - a) / 3), class: cls });
      labelY = Math.min(Math.max(labelY + (k ? 18 : 12), mid + 4), floor + k * 18);
      add(labels, 'path', { d: `M${barX + barW} ${mid}L${textX - 3} ${labelY - 4}`, class: 'leader' });
      const t = add(labels, 'text', { x: textX, y: labelY, class: aground ? 'halo on-land' : 'halo' });
      add(t, 'tspan', {}, `${name} `); add(t, 'tspan', { class: 'strong' }, value.toFixed(2));
      level -= value;
    });

    // What is left, inside the same column.
    const dyn = y(r.dynamicUKC), req = y(r.requiredUKC), state = r.status.toLowerCase();
    if (r.dynamicUKC > 0) {
      add(svg, 'rect', { x: barX, y: dyn + 1, width: barW, height: Math.max(1, y(0) - dyn - 1), class: `left ${state}` });
      if (y(0) - dyn > 44) {
        add(svg, 'text', { x: barX + barW / 2, y: (dyn + y(0)) / 2 - 4, class: 'mid' }, 'Left');
        add(svg, 'text', { x: barX + barW / 2, y: (dyn + y(0)) / 2 + 15, class: 'mid big' }, down(r.dynamicUKC));
      }
    }
    if (!aground) {
      add(svg, 'path', { d: `M42 ${req}H${w}`, class: 'limit' });
      const inHull = req + 22 < keelY;
      const reqLabel = add(svg, 'text', { x: w - 10, y: Math.min(req + 18, y(0) - 6), class: inHull ? 'end hull-text' : 'end halo' });
      add(reqLabel, 'tspan', {}, 'Required '); add(reqLabel, 'tspan', { class: 'strong' }, up(r.requiredUKC));
    }
    svg.appendChild(labels);

    const step = niceStep(s, 11);
    scaleBar(svg, 34, y, lo, aground ? r.grossUKC : Math.min(hi, r.grossUKC), step, labelEvery(step * s, 24));
  });

  function niceTicks(min, max, count) {
    const raw = (max - min) / count || 1, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
    const out = [];
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v);
    return { ticks: out, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (/^2.5/.test(String(step / mag)) ? 1 : 0)) };
  }

  // Panels stacked over one x axis: one measure per panel, so each keeps its own honest scale.
  const drawStrip = responsive((host, o) => {
    const L = 46, R = 14, head = o.strip ? 34 : 4, gap = 34, ph = o.panelHeight || 104;
    const H = head + o.panels.length * (ph + gap) + 26;
    const { svg, w } = canvas(host, H, o.label);
    svg.setAttribute('tabindex', '0');
    const x = v => L + (v - o.xMin) / (o.xMax - o.xMin) * (w - L - R);
    const bottom = H - 26;

    if (o.strip) o.strip.forEach(p => {
      const a = x(p.from), b = x(p.to);
      add(svg, 'rect', { x: a + (p.ok ? 0 : 1), y: 2, width: Math.max(1.5, b - a - (p.ok ? 0 : 2)), height: 22, rx: 3, class: p.ok ? 'strip ok' : 'strip no' });
      if (b - a > p.text.length * 7.4 + 12) add(svg, 'text', { x: (a + b) / 2, y: 17.5, class: `mid strip-text ${p.ok ? 'ok' : 'no'}` }, p.text);
    });

    const ticks = o.xTicks(Math.floor((w - L - R) / 62));
    o.panels.forEach((p, k) => {
      const y0 = head + k * (ph + gap) + 24, y1 = y0 + ph;
      const limits = p.limit ? p.limit.values : [];
      let lo = Math.min(0, ...p.values, ...limits), hi = Math.max(...p.values, ...limits, 0.1);
      const t = niceTicks(lo, hi, 3), span = hi - lo;
      hi = Math.max(hi + span * 0.06, t.ticks[t.ticks.length - 1]); lo = lo < 0 ? lo - span * 0.06 : 0;
      const y = v => y1 - (v - lo) / (hi - lo) * ph;

      (o.noGo || []).forEach(([a, b]) => add(svg, 'rect', { x: x(a), y: y0, width: Math.max(0, x(b) - x(a)), height: ph, class: 'nogo' }));
      t.ticks.forEach(v => {
        add(svg, 'path', { d: `M${L} ${y(v)}H${w - R}`, class: v === 0 ? 'axis' : 'grid' });
        add(svg, 'text', { x: L - 7, y: y(v) + 4, class: 'tick end' }, v.toFixed(t.digits).replace('-', '−'));
      });
      add(svg, 'text', { x: L, y: y0 - 9, class: 'panel-title' }, p.title);

      const line = vals => vals.map((v, i) => `${i ? 'L' : 'M'}${x(o.x[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('');
      if (p.area) add(svg, 'path', { d: `${line(p.values)}L${x(o.x[o.x.length - 1])} ${y(Math.max(0, lo))}L${x(o.x[0])} ${y(Math.max(0, lo))}Z`, class: 'area' });
      if (p.limit) add(svg, 'path', { d: line(p.limit.values), class: 'limit' });
      add(svg, 'path', { d: line(p.values), class: 'series' });
      if (p.limit) {
        // Put the name where the data line is furthest from the limit.
        const n = p.values.length, share = Math.min(0.9, p.limit.label.length * 7 / (w - L - R));
        const room = f => Math.min(...p.values.map((v, i) => Math.abs(i / (n - 1) - f) <= share / 2 ? Math.abs(v - p.limit.values[i]) : Infinity));
        const spots = [0, 0.25, 0.5, 0.75, 1].map(f => clamp(f, share / 2, 1 - share / 2));
        const at = spots.reduce((a, b) => room(b) > room(a) ? b : a);
        const ly = y(p.limit.values[0]);
        add(svg, 'text', { x: L + at * (w - L - R), y: ly - 6 < y0 + 10 ? ly + 15 : ly - 6, class: 'mid halo note' }, p.limit.label);
      }
      p.yOf = y; p.y0 = y0; p.y1 = y1;
    });
    ticks.forEach(t => add(svg, 'text', { x: clamp(x(t.v), L, w - R - 6), y: bottom + 6, class: 'tick mid' }, t.label));
    add(svg, 'text', { x: L, y: bottom + 23, class: 'tick' }, o.xTitle);

    (o.markers || []).filter(k => k.v >= o.xMin && k.v <= o.xMax).forEach(k => {
      const mx = x(k.v), flip = k.before ? mx > L + 70 : mx > w - 80;
      o.panels.forEach(p => add(svg, 'path', { d: `M${mx} ${p.y0}V${p.y1}`, class: `marker ${k.cls || ''}` }));
      add(svg, 'text', { x: mx + (flip ? -6 : 6), y: o.panels[0].y0 + 13, class: `halo note ${flip ? 'end' : ''}` }, k.label);
    });

    // Crosshair and readout: pointer, touch and arrow keys.
    const cross = add(svg, 'g', { class: 'cross', visibility: 'hidden' });
    const hair = add(cross, 'path');
    const dots = o.panels.map(() => add(cross, 'circle', { r: 4.5 }));
    const tip = document.createElement('div');
    tip.className = 'tip'; tip.hidden = true; host.appendChild(tip);
    let at = 0;
    function show(i) {
      at = clamp(i, 0, o.x.length - 1);
      const px = x(o.x[at]);
      hair.setAttribute('d', `M${px} ${o.panels[0].y0}V${o.panels[o.panels.length - 1].y1}`);
      dots.forEach((c, k) => { c.setAttribute('cx', px); c.setAttribute('cy', o.panels[k].yOf(o.panels[k].values[at])); });
      cross.setAttribute('visibility', 'visible');
      const info = o.tip(at);
      tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: info.title }));
      for (const [value, name] of info.rows) {
        const row = document.createElement('div');
        row.append(Object.assign(document.createElement('strong'), { textContent: value }), Object.assign(document.createElement('span'), { textContent: name }));
        tip.appendChild(row);
      }
      tip.hidden = false;
      const ratio = host.clientWidth / w, tx = px * ratio;
      tip.style.left = `${tx > host.clientWidth / 2 ? Math.max(0, tx - tip.offsetWidth - 14) : tx + 14}px`;
      tip.style.top = `${(o.panels[0].y0 + 4) * ratio}px`;
    }
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    const move = e => {
      const box = svg.getBoundingClientRect(), v = o.xMin + ((e.clientX - box.left) / box.width * w - L) / (w - L - R) * (o.xMax - o.xMin);
      show(o.x.reduce((best, q, i) => Math.abs(q - v) < Math.abs(o.x[best] - v) ? i : best, 0));
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
      if (step) { e.preventDefault(); show(tip.hidden ? at : at + step); }
      if (e.key === 'Escape') hide();
    });
  });

  window.UKCVisuals = { drawWhole, drawKeel, drawStrip };
})();
