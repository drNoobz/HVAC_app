// Captures the pictures for the tutorials (src/tutorials/smallOffice, then src/tutorials/ownData).
//
//   npm run dev                                  # in another terminal, port 3100
//   node scripts/tutorial-screenshots.mjs        # writes public/tutorials/simple-office/*.webp
//
// It drives the running app in a headless Chrome with its own empty profile (your projects are not touched),
// builds the office step by step, draws the numbered orange markers, and saves one picture per step.
// The marker numbers must match the callouts of the steps: change both together.
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome } from './lib/cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/tutorials/simple-office');
const OUT_OWN = join(ROOT, 'public/tutorials/own-equipment');
const BASE = process.env.APP_URL ?? 'http://127.0.0.1:3100';
const ONLY = process.argv.slice(2); // optional: picture names to keep, e.g. 11-drag-rtu

/** Helpers installed in the page as window.__t. Plan points are in metres, +y up. */
function pageHelpers() {
  const t = {
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    // Not those of other screen sizes.
    buttons: (root = document) => [...root.querySelectorAll('button')].filter(b => b.getClientRects().length > 0),
    btn(text, root = document) {
      const all = t.buttons(root);
      const found = all.find(b => b.textContent.trim() === text) ?? all.find(b => b.textContent.trim().startsWith(text));
      if (!found) throw new Error(`No button "${text}"`);
      return found;
    },
    side: () => document.querySelector('.side'),
    /** A row of the open Layers menu, by its text. */
    layersRow: text => [...document.querySelectorAll('.layers-menu label')].find(label => label.textContent.trim() === text),
    inspector: () => document.querySelector('.inspector'),
    labelOf(field) {
      return t.labelText(field).trim();
    },
    labelText: label => label.querySelector(':scope > span')?.textContent ?? [...label.childNodes].find(node => node.nodeType === 3)?.textContent ?? '',
    fieldLabel(label, root = t.inspector()) {
      const found = [...root.querySelectorAll('label')].find(item => t.labelText(item).trim() === label);
      if (!found) throw new Error(`No field "${label}"`);
      return found;
    },
    field: (label, root) => t.fieldLabel(label, root).querySelector('input, select, textarea'),
    async set(el, value) {
      el.focus();
      if (el.tagName === 'SELECT') {
        const options = [...el.options];
        const option = options.find(o => o.textContent.trim() === value) ?? options.find(o => o.textContent.includes(value));
        if (!option) throw new Error(`No option "${value}"`);
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, option.value);
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(value));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        el.blur();
      }
      await t.sleep(120);
    },
    async phase(name) {
      [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes(name)).click();
      await t.sleep(400);
    },
    async tab(name) {
      t.btn(name, t.side()).click();
      await t.sleep(300);
    },
    async expand(label, nth = 0) {
      const matches = [...t.side().querySelectorAll('button.tree-exp')].filter(b => b.getAttribute('aria-label') === label);
      const button = matches[nth];
      if (button && button.getAttribute('aria-expanded') === 'false') {
        button.click();
        await t.sleep(250);
      }
    },
    treeRow(label, nth = 0) {
      return [...t.side().querySelectorAll('button.tree-exp')].filter(b => b.getAttribute('aria-label') === label)[nth]?.closest('.tree-row');
    },
    /** Once the station is named, the climate row shows it instead of "Site climate". */
    climateRow: () => [...t.side().querySelectorAll('.tree-item')].find(e => /Site climate|Chicago O'Hare/.test(e.textContent)),
    plan: () => document.querySelector('.stage svg'),
    toClient(x, y) {
      const svg = t.plan();
      const point = svg.createSVGPoint();
      point.x = x;
      point.y = -y;
      const at = point.matrixTransform(svg.getScreenCTM());
      return { x: at.x, y: at.y };
    },
    row(text) {
      const rows = [...t.side().querySelectorAll('[draggable="true"]')];
      const found = rows.find(e => e.textContent.trim() === text) ?? rows.find(e => e.textContent.trim().startsWith(text)) ?? rows.find(e => e.textContent.includes(text));
      if (!found) throw new Error(`No catalogue row "${text}"`);
      return found;
    },
    startDrag(row) {
      row.scrollIntoView({ block: 'nearest' });
      const dataTransfer = new DataTransfer();
      row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
      return dataTransfer;
    },
    dragOver(dataTransfer, x, y) {
      const c = t.toClient(x, y);
      const el = document.elementFromPoint(c.x, c.y);
      for (const type of ['dragenter', 'dragover']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX: c.x, clientY: c.y }));
    },
    drop(row, dataTransfer, x, y) {
      const c = t.toClient(x, y);
      document.elementFromPoint(c.x, c.y).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer, clientX: c.x, clientY: c.y }));
      row.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer }));
    },
    cancelDrag(row) {
      row.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: new DataTransfer() }));
      t.plan().dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
    },
    async dropAt(rowOrText, x, y) {
      const row = typeof rowOrText === 'string' ? t.row(rowOrText) : rowOrText;
      const dataTransfer = t.startDrag(row);
      await t.sleep(50);
      t.dragOver(dataTransfer, x, y);
      await t.sleep(80);
      t.drop(row, dataTransfer, x, y);
      await t.sleep(300);
    },
    async clickClient(x, y) {
      const el = document.elementFromPoint(x, y);
      const base = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1, isPrimary: true, pointerType: 'mouse' };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, buttons: 1 }));
      el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
      await t.sleep(30);
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, buttons: 0 }));
      el.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
      el.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0 }));
      await t.sleep(300);
    },
    clickAt: (x, y) => {
      const c = t.toClient(x, y);
      return t.clickClient(c.x, c.y);
    },
    clickEl(el) {
      const r = el.getBoundingClientRect();
      return t.clickClient(r.left + r.width / 2, r.top + r.height / 2);
    },
    equipment: label => [...t.plan().querySelectorAll('g[data-hit="equipment"]')].find(g => (g.getAttribute('aria-label') ?? '').includes(label)),
    project() {
      const state = JSON.parse(localStorage.getItem('hvac-planner-state-v1'));
      return state.projects[0];
    },
    /** Elements from one prop-section heading up to the next. */
    section(title) {
      const heads = [...t.inspector().querySelectorAll('.prop-section')];
      const head = heads.find(h => h.textContent.trim() === title);
      const items = [head];
      for (let el = head.nextElementSibling; el && !el.classList.contains('prop-section'); el = el.nextElementSibling) items.push(el);
      return items;
    },
    /**
     * Numbered markers. Each item is an element, a list of elements (boxed together), or
     * { el, pad, inset } where pad grows the box and inset keeps it inside large panels.
     */
    mark(items) {
      t.unmark();
      document.querySelectorAll('nextjs-portal').forEach(el => (el.style.display = 'none'));
      const W = innerWidth;
      const H = innerHeight;
      const layer = document.createElement('div');
      layer.id = '__tutorial-marks';
      layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:"IBM Plex Sans","Segoe UI",sans-serif';
      items.forEach((item, index) => {
        if (!item) throw new Error(`Marker ${index + 1} has no element`);
        const spec = item instanceof Element || Array.isArray(item) ? { el: item } : item;
        const els = [].concat(spec.el).filter(Boolean);
        if (els.length === 0) throw new Error(`Marker ${index + 1} has no element`);
        const rects = els.map(el => el.getBoundingClientRect());
        const pad = spec.inset ? -4 : spec.pad ?? 4;
        let left = Math.min(...rects.map(r => r.left)) - pad;
        let top = Math.min(...rects.map(r => r.top)) - pad;
        let right = Math.max(...rects.map(r => r.right)) + pad;
        let bottom = Math.max(...rects.map(r => r.bottom)) + pad;
        left = Math.max(2, left);
        top = Math.max(2, top);
        right = Math.min(W - 2, right);
        bottom = Math.min(H - 2, bottom);
        const box = document.createElement('div');
        box.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;border:3px solid #e8590c;border-radius:8px;box-shadow:0 0 0 4px rgba(232,89,12,0.22);box-sizing:border-box`;
        const badge = document.createElement('div');
        const size = 28;
        // The badge sits on the box edge: tl (default), tr, bl, br, l, r or t. Inset boxes pull it inside.
        const where = spec.badge ?? 'tl';
        const inward = spec.inset ? size / 2 + 6 : 0;
        const cx = where.includes('l') ? left + inward : where.includes('r') ? right - inward : (left + right) / 2;
        const cy = where.startsWith('t') ? top + inward : where.startsWith('b') ? bottom - inward : (top + bottom) / 2;
        const bx = Math.min(Math.max(4, cx - size / 2), W - size - 4);
        const by = Math.min(Math.max(4, cy - size / 2), H - size - 4);
        badge.textContent = String(spec.n ?? index + 1);
        badge.style.cssText = `position:absolute;left:${bx}px;top:${by}px;width:${size}px;height:${size}px;border-radius:50%;background:#e8590c;color:white;font-weight:700;font-size:15px;line-height:${size - 4}px;text-align:center;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.35);box-sizing:border-box`;
        layer.append(box, badge);
      });
      // An open dialog lies over the page.
      (document.querySelector('dialog[open]') ?? document.body).append(layer);
    },
    unmark() {
      document.getElementById('__tutorial-marks')?.remove();
    },
  };
  window.__t = t;
}

const W = 18.288; // 60 ft
const H = 12.192; // 40 ft

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(OUT_OWN, { recursive: true });
  const { page, close } = await launchChrome();
  const run = async (fn, arg) => {
    const ready = await page.evaluate('!!window.__t');
    if (!ready) await page.evaluate(`(${pageHelpers.toString()})()`);
    return page.evaluate(`(${fn.toString()})(window.__t, ${JSON.stringify(arg ?? null)})`);
  };
  const shot = async (name, marks, out = OUT) => {
    if (marks) await run(marks);
    await new Promise(resolve => setTimeout(resolve, 250));
    if (ONLY.length === 0 || ONLY.includes(name)) {
      await page.screenshot(join(out, `${name}.webp`));
      console.log(`saved ${name}.webp`);
    }
    await run(t => t.unmark());
  };

  try {
    // The pictures are always in the light theme, whatever the computer prefers.
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await page.navigate(`${BASE}/`);
    await page.evaluate("localStorage.setItem('hvac-theme', 'light')");
    await page.navigate(`${BASE}/`);
    await run(async t => {
      for (let i = 0; i < 50 && !document.querySelector('.start'); i += 1) await t.sleep(200);
    });

    // 1. Start page
    await shot('01-start', t => t.mark([t.btn('Blank project'), { el: document.querySelectorAll('.start-grid > section')[1], pad: 8 }]));

    // 2. Workspace tour
    await run(async t => {
      t.btn('Blank project').click();
      for (let i = 0; i < 50 && !document.querySelector('.studio-body'); i += 1) await t.sleep(200);
      await t.sleep(600);
    });
    await shot('02-workspace', t =>
      t.mark([
        { el: document.querySelector('.step-bar'), inset: true, badge: 'tr' },
        { el: t.side(), inset: true, badge: 'br' },
        { el: document.querySelector('.stage'), inset: true, badge: 't' },
        { el: t.inspector(), inset: true, badge: 'tr' },
        [t.btn('Undo'), t.btn('Redo')],
        document.querySelector('.settings-button'),
        { el: document.querySelector('.help-button'), badge: 'bl' },
      ])
    );

    // 3. Project settings
    await run(async t => {
      await t.set(t.field('Name'), 'Small office');
      await t.set(t.field('Building type'), 'Commercial');
      await t.set(t.field('Construction'), 'Steel frame, brick or panel cladding');
    });
    await shot('03-project', t => t.mark([t.fieldLabel('Name'), t.fieldLabel('Building type'), t.fieldLabel('Construction'), t.fieldLabel('Display units')]));

    // 4. Add a space by size
    await run(async t => {
      t.btn('+ By size').click();
      await t.sleep(300);
      await t.set(t.field('Length X', t.side()), 60);
      await t.set(t.field('Width Y', t.side()), 40);
      await t.set(t.field('Height Z', t.side()), 10);
    });
    await shot('04-add-space', t =>
      t.mark([t.btn('+ By size'), ['Length X', 'Width Y', 'Height Z'].map(label => t.fieldLabel(label, t.side())), t.btn('Add space', t.side())])
    );

    // 5. Space settings
    await run(async t => {
      t.btn('Add space', t.side()).click();
      await t.sleep(500);
      t.btn('Fit').click();
      await t.sleep(300);
      await t.set(t.field('Name'), 'Open office');
      await t.set(t.field('Use'), 'Office');
      await t.set(t.field('Floor'), 'Slab on grade 4 in, carpet');
      await t.set(t.field('Ceiling'), 'Exposed roof deck, membrane on R-30 polyiso');
    });
    await shot('05-space-settings', t =>
      t.mark([t.fieldLabel('Name'), t.fieldLabel('Use'), t.fieldLabel('People for ventilation'), t.fieldLabel('Floor'), t.fieldLabel('Floor finish'), t.fieldLabel('Ceiling'), { el: t.plan().querySelector('rect[data-hit="room"]'), pad: 6 }])
    );

    // 6. Walls, door, windows
    await run(
      async (t, { W, H }) => {
        await t.tab('Catalogue');
        await t.expand('Walls');
        await t.expand('Openings');
        await t.dropAt('Exterior wall', W / 2, 0);
        await t.dropAt('Exterior wall', W / 2, H);
        await t.dropAt('Exterior wall', 0, H / 2);
        await t.dropAt('Exterior wall', W, H / 2);
        await t.dropAt('Door', W / 2, 0);
        await t.dropAt('Window', W / 3, H);
        await t.dropAt('Window', (2 * W) / 3, H);
        const door = t.project().rooms[0].openings.find(o => o.kind === 'door');
        await t.clickEl(t.plan().querySelector(`[data-opening="${door.id}"]`));
      },
      { W, H }
    );
    await shot('06-walls', t => {
      const row = el => ({ el, pad: 1, badge: 'r' });
      const door = t.project().rooms[0].openings.find(o => o.kind === 'door');
      t.mark([t.btn('Catalogue', t.side()), row(t.row('Exterior wall')), row(t.row('Door')), row(t.row('Window')), { el: t.plan().querySelector(`[data-opening="${door.id}"]`), pad: 14 }]);
    });

    // 6a. The optional Fixtures phase
    await run(async t => {
      await t.clickAt(-1.5, 6);
    });
    await shot('06a-fixtures-phase', t => t.mark([t.btn('+ Fixtures')]));

    // 6b. Fixtures and furniture
    await run(
      async (t, { W }) => {
        t.btn('+ Fixtures').click();
        await t.sleep(400);
        await t.expand('Tables and seating');
        await t.expand('Decor');
        await t.expand('Storage and office');
        await t.dropAt('Potted plant', 0.5, 5.2);
        await t.dropAt('Rug', 2.1, 3.4);
        await t.dropAt('Sofa', 0.9, 3.4);
        await t.dropAt('Meeting table', W - 2.6, 2.6);
        t.row('Sofa').scrollIntoView({ block: 'center' });
        await t.sleep(400);
      },
      { W }
    );
    await shot('06b-furnish', t => {
      const placed = id => t.plan().querySelector(`[data-fixture][data-id="${t.project().loads.find(item => item.loadId === id).id}"]`);
      t.mark([{ el: t.treeRow('Tables and seating'), pad: 1, badge: 'r' }, { el: placed('fix-sofa'), pad: 6 }, { el: placed('fix-meeting'), pad: 6 }, ['Length', 'Depth', 'Height'].map(label => t.fieldLabel(label))]);
    });

    // 7. People
    await run(async t => {
      await t.phase('Loads');
      await t.tab('Catalogue');
      t.btn('People', t.side()).click();
      await t.sleep(250);
      await t.dropAt('Moderately active office work', 9, 6);
      await t.set(t.field('People'), 15);
      await t.sleep(300);
    });
    await shot('07-people', t =>
      t.mark([
        [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Loads')),
        t.btn('People', t.side()),
        t.row('Moderately active office work'),
        t.fieldLabel('People'),
        t.fieldLabel('Type'),
        t.fieldLabel('Seating'),
        t.fieldLabel('Clothing'),
      ])
    );

    // 8. Lighting and plug loads
    await run(async t => {
      t.btn('Lighting', t.side()).click();
      await t.sleep(250);
      await t.dropAt('Office, 13.9 m', 5, 9);
      t.btn('Office and plug loads', t.side()).click();
      await t.sleep(250);
      await t.dropAt('Office, medium, 100% laptop', 13, 9);
      t.btn('Lighting', t.side()).click();
      await t.sleep(250);
      await t.clickEl(t.plan().querySelector('[data-cell="0,0"]'));
    });
    await shot('08-lights', t => t.mark([{ el: t.btn('Lighting', t.side()), badge: 'r' }, { el: t.row('Office, 13.9 m'), pad: 1, badge: 'r' }, { el: t.btn('Office and plug loads', t.side()), badge: 'r' }, ['Lights', 'Columns', 'Rows'].map(label => t.fieldLabel(label)), { el: t.plan().querySelector('[data-cell="1,1"]'), pad: 6 }]));

    // 9. Climate
    await run(async t => {
      await t.tab('Project');
      t.climateRow().click();
      await t.sleep(400);
      const values = [
        ['Station', "Chicago O'Hare"],
        ['Latitude', 41.98],
        ['Longitude', -87.92],
        ['Time zone', -6],
        ['Elevation', 659],
        ['Heating dry bulb (99.6%)', -4],
        ['Cooling dry bulb (0.4%)', 91.9],
        ['Coincident wet bulb', 74.7],
        ['Daily range', 18.9],
        ['Infiltration default', 0.25],
        ['taub (beam)', 0.455],
        ['taud (diffuse)', 2.05],
      ];
      for (const [label, value] of values) await t.set(t.field(label), value);
      t.inspector().scrollTop = 0;
      await t.sleep(300);
    });
    await shot('09-climate', t =>
      t.mark([
        { el: t.climateRow(), badge: 'r' },
        { el: t.btn('Import .epw'), badge: 'r' },
        ['Latitude', 'Longitude', 'Time zone', 'Elevation'].map(label => t.fieldLabel(label)),
        ['Heating dry bulb (99.6%)', 'Cooling dry bulb (0.4%)', 'Coincident wet bulb', 'Daily range'].map(label => t.fieldLabel(label)),
      ])
    );

    // 10. Design loads
    await run(async t => {
      t.section('Design loads')[0].scrollIntoView({ block: 'start' });
      await t.sleep(300);
    });
    await shot('10-design-loads', t => t.mark([{ el: t.section('Design loads'), pad: 6 }, { el: t.inspector().querySelector('.prop-links button'), pad: 1, badge: 'r' }]));

    // 10a. What one space needs
    await run(async t => {
      [...t.inspector().querySelectorAll('.prop-links button')][0].click();
      await t.sleep(500);
      t.fieldLabel('Kept').scrollIntoView({ block: 'start' });
      await t.sleep(300);
    });
    await shot('10a-space-load', t =>
      t.mark([
        ['Kept', 'Cooled to', 'Heated to'].map(label => t.fieldLabel(label)),
        ['Hours of use', 'Air leakage'].map(label => t.fieldLabel(label)),
        { el: t.inspector().querySelector('.day-chart'), pad: 4 },
        { el: [...t.inspector().querySelectorAll('summary')].find(e => e.textContent.startsWith('What the cooling')), pad: 4 },
      ])
    );

    // 11. Drag the rooftop unit
    await run(async t => {
      t.inspector().scrollTop = 0;
      await t.phase('Systems');
      await t.clickAt(-1.5, 6); // empty canvas: nothing selected, the project shows on the right
      await t.tab('Catalogue');
      await t.expand('System equipment', 0);
      await t.expand('Rooftop unit');
      const row = t.row('1,600 CFM');
      window.__rtuDrag = t.startDrag(row);
      await t.sleep(80);
      t.dragOver(window.__rtuDrag, 5, 6);
      await t.sleep(250);
    });
    await shot('11-drag-rtu', t =>
      t.mark([
        [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Systems')),
        { el: t.btn('Catalogue', t.side()), badge: 'r', n: 2 },
        { el: t.treeRow('Rooftop unit'), pad: 1, badge: 'r', n: 2 },
        { el: t.row('1,600 CFM'), pad: 1, badge: 'r', n: 3 },
        { el: document.querySelector('.drop-hint'), pad: 5, n: 4 },
      ])
    );

    // 12. Placement menu
    await run(async t => {
      t.drop(t.row('1,600 CFM'), window.__rtuDrag, 5, 6);
      await t.sleep(400);
    });
    await shot('12-place-menu', t => {
      const items = [...document.querySelectorAll('.context-menu button')];
      t.mark([items[0], items[1]]);
    });

    // 13. The system
    await run(async t => {
      document.querySelector('.context-menu button').click();
      await t.sleep(600);
      await t.set(t.field('Name'), 'Office RTU');
      await t.sleep(200);
    });
    await shot('13-system', t =>
      t.mark([t.fieldLabel('Name'), { el: t.equipment('rooftop'), pad: 8 }, { el: t.equipment('supply diffuser'), pad: 6 }, { el: t.equipment('return grille'), pad: 6 }])
    );

    // 14. Outdoor air
    await run(async t => {
      const unit = t.project().equipment.find(item => item.catalogId === 'rtu-4');
      await t.clickAt(unit.xM, unit.yM);
      await t.set(t.field('Minimum outdoor air (CFM)'), 300);
      await t.sleep(300);
    });
    await shot('14-outdoor-air', t => {
      const unit = t.project().equipment.find(item => item.catalogId === 'rtu-4');
      t.mark([
        { el: t.plan().querySelector(`g[data-hit="equipment"][data-id="${unit.id}"]`), pad: 6 },
        { el: t.fieldLabel('Supply airflow (CFM)'), badge: 'l' },
        { el: t.fieldLabel('Minimum outdoor air (CFM)'), badge: 'l' },
      ]);
    });

    // 14a. Air at design on the unit, and the Air chart on the canvas.
    await run(async t => {
      t.inspector().querySelector('.air-block')?.scrollIntoView({ block: 'start' });
      t.inspector().scrollTop -= 12;
      t.btn('Air chart', t.inspector()).click();
      await t.sleep(500);
    });
    await shot('14a-air-chart', t =>
      t.mark([
        { el: t.inspector().querySelector('.air-block .spec-list'), pad: 4, badge: 'l' },
        { el: t.btn('Air chart', t.inspector()), pad: 2, badge: 'bl' },
        { el: document.querySelector('.air-chart svg'), pad: 2 },
        { el: document.querySelector('.air-chart .seg-row'), pad: 2 },
      ])
    );
    await run(async t => {
      document.querySelector('.air-chart [aria-label="Close the Air chart"]')?.click();
      t.inspector().scrollTop = 0;
      await t.sleep(200);
    });

    // 14c. Fan and ducts on the unit, with its worst paths on the plan.
    await run(async t => {
      const heading = [...t.inspector().querySelectorAll('.prop-section')].find(el => el.textContent === 'Fan and ducts');
      heading?.scrollIntoView({ block: 'start' });
      t.inspector().scrollTop -= 12;
      t.btn('Show worst paths', t.inspector()).click();
      await t.sleep(400);
    });
    await shot('14c-ducts-fan', t => {
      const block = [...t.inspector().querySelectorAll('.prop-section')].find(el => el.textContent === 'Fan and ducts')?.closest('section');
      t.mark([
        { el: block?.querySelector('.spec-list'), pad: 4, badge: 'l' },
        { el: t.btn('Hide worst paths', t.inspector()), pad: 2, badge: 'bl' },
        { el: t.plan().querySelector('[data-paths="worst"]'), pad: 6 },
      ]);
    });
    await run(async t => {
      t.btn('Hide worst paths', t.inspector()).click();
      t.inspector().scrollTop = 0;
      await t.sleep(200);
    });

    // 14b. Tags and the Systems tree: click a diffuser on the plan, the tree opens to its row.
    await run(async t => {
      await t.tab('Project');
      const diffuser = t.project().equipment.find(item => item.catalogId.startsWith('diff'));
      await t.clickAt(diffuser.xM, diffuser.yM);
      await t.sleep(300);
    });
    await shot('14b-tree', t => {
      const diffuser = t.project().equipment.find(item => item.catalogId.startsWith('diff'));
      const active = t.side().querySelector('.tree-row.active');
      t.mark([
        { el: t.plan().querySelector(`g[data-hit="equipment"][data-id="${diffuser.id}"]`), pad: 8 },
        { el: active, pad: 1, badge: 'r' },
        { el: t.treeRow('Collapse Supply air'), pad: 1, badge: 'r' },
        { el: t.treeRow('Expand Supply ducts'), pad: 1, badge: 'r' },
        { el: t.fieldLabel('Tag'), badge: 'r' },
      ]);
    });
    await run(async t => {
      await t.tab('Catalogue');
      const unit = t.project().equipment.find(item => item.catalogId === 'rtu-4');
      await t.clickAt(unit.xM, unit.yM);
    });

    // 15. Branch
    await run(async t => {
      await t.expand('Ducts');
      await t.expand('Space equipment');
      await t.expand('Air terminal');
      await t.dropAt('Supply diffuser, 24', 15.5, 8);
      const duct = t.row('G90 galvanized');
      window.__ductDrag = t.startDrag(duct);
      await t.sleep(80);
      t.dragOver(window.__ductDrag, 10.6, 6);
      await t.sleep(250);
    });
    // Each marker appears twice: the catalogue row, and what it does on the plan.
    await shot('15-branch', t => {
      const added = t.project().equipment.at(-1);
      t.mark([
        { el: t.row('Supply diffuser, 24'), pad: 1, badge: 'r', n: 1 },
        { el: t.plan().querySelector(`g[data-hit="equipment"][data-id="${added.id}"]`), pad: 6, n: 1 },
        { el: t.row('G90 galvanized'), pad: 1, badge: 'r', n: 2 },
        { el: document.querySelector('.drop-hint'), pad: 5, n: 2 },
      ]);
    });

    // 15a. Controls: the points of the unit (the optional diffuser is undone first so the project checks clean)
    await run(async t => {
      t.cancelDrag(t.row('G90 galvanized'));
      await t.sleep(200);
      t.btn('Undo').click();
      await t.sleep(300);
      await t.phase('Controls');
      await t.tab('Project');
      await t.clickAt(-1.5, 6);
      await t.sleep(300);
      for (let i = 0; i < 4; i += 1) {
        t.side().querySelectorAll('.tree-exp[aria-expanded="false"]').forEach(b => b.click());
        await t.sleep(200);
      }
    });
    await shot('15a-points', t => {
      const sensor = tag => t.plan().querySelector(`g[data-hit="sensor"][aria-label="Sensor ${tag}"]`);
      t.mark([
        [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Controls')),
        { el: [...t.side().querySelectorAll('.panel-section')].find(section => section.querySelector('h3')?.textContent.startsWith('Points')), pad: -2, badge: 'r' },
        { el: sensor('T-1'), pad: 5 },
        { el: sensor('SAT'), pad: 5 },
      ]);
    });

    // 15b. A CO2 sensor by the wall
    await run(async t => {
      await t.tab('Catalogue');
      for (const group of ['Room sensors', 'Duct and unit sensors', 'Valves']) await t.expand(group);
      window.__co2 = t.startDrag(t.row('CO₂ sensor'));
      await t.sleep(80);
      t.dragOver(window.__co2, 17.6, 8.6);
      await t.sleep(250);
    });
    await shot('15b-room-sensor', t =>
      t.mark([
        { el: t.btn('Catalogue', t.side()), badge: 'r' },
        { el: t.row('CO₂ sensor'), pad: 1, badge: 'r' },
        { el: document.querySelector('.drop-hint'), pad: 5 },
      ])
    );

    // 15c. A smoke detector on the return duct
    await run(async t => {
      t.drop(t.row('CO₂ sensor'), window.__co2, 17.6, 8.6);
      await t.sleep(400);
      // The middle of the longest return run segment.
      let best = null;
      for (const run of t.project().ducts.filter(run => run.service === 'return'))
        for (let i = 1; i < run.points.length; i += 1) {
          const [a, b] = [run.points[i - 1], run.points[i]];
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          if (!best || length > best.length) best = { length, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        }
      await t.dropAt('Duct smoke detector', best.x, best.y);
      await t.sleep(400);
    });
    await shot('15c-duct-sensor', t =>
      t.mark([
        { el: t.row('Duct smoke detector'), pad: 1, badge: 'r', n: 1 },
        { el: t.plan().querySelector('g[data-hit="sensor"][aria-label="Sensor SMK-1"]'), pad: 6, n: 2 },
        { el: [...t.inspector().querySelectorAll('.prop-head, .mini-title')].slice(0, 1).concat(t.fieldLabel('Reads')), badge: 'l', n: 3 },
      ])
    );

    // 16. Check
    await run(async t => {
      await t.phase('Check');
      await t.tab('Project');
      await t.clickAt(-1.5, 6);
    });
    await shot('16-check', t =>
      t.mark([[...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Check')), { el: t.side().querySelector('.panel-section') ?? t.side(), pad: -2 }, { el: [...t.side().querySelectorAll('.panel-section')].find(el => el.querySelector('h3')?.textContent.trim() === 'Air balance'), pad: -2 }])
    );

    // 17. 3D
    await run(async t => {
      t.btn('3D').click();
      await t.sleep(2500);
    });
    await shot('17-3d', t => t.mark([[t.btn('Plan'), t.btn('3D')]]));

    // 17b. Visibility and graphics: ghost surfaces on, with the Layers menu open
    await run(async t => {
      t.btn('Layers ▾').click();
      await t.sleep(300);
      t.layersRow('Ghost surfaces').querySelector('input').click();
      // The whole list of categories shows once the menu is scrolled down.
      document.querySelector('.vg-grid').lastElementChild.scrollIntoView({ block: 'end' });
      await t.sleep(1200);
    });
    await shot('17b-3d-graphics', t =>
      t.mark([t.btn('Layers ▾'), { el: [t.layersRow('Fade by phase'), t.layersRow('Ghost surfaces'), t.layersRow('Realistic materials'), t.layersRow('Shadows'), t.layersRow('Sky and horizon')], badge: 'l' }, { el: document.querySelector('.vg-grid'), pad: 2, badge: 'l' }])
    );

    await run(async t => {
      t.layersRow('Ghost surfaces').querySelector('input').click();
      await t.sleep(200);
      t.btn('Layers ▾').click();
      await t.sleep(200);
    });

    // 17d. The site around the building (before the walk, which shows it through the windows)
    await run(async t => {
      [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Spaces')).click();
      await t.sleep(500);
      await t.tab('Project');
      t.btn('Default surroundings').click();
      await t.sleep(600);
      t.btn('Layers ▾').click();
      await t.sleep(1500);
    });
    await shot('17d-site', t =>
      t.mark([
        [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Spaces')),
        { el: [...document.querySelectorAll('.panel-section')].find(section => section.querySelector('h3')?.textContent === 'Site'), pad: -2, badge: 'r' },
        { el: t.layersRow('Site'), badge: 'l' },
      ])
    );
    await run(async t => {
      t.btn('Layers ▾').click();
      [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Check')).click();
      await t.sleep(600);
    });

    // 17e. The simulation, held still for the picture
    await run(async t => {
      t.btn('Simulate').click();
      const canvas = document.querySelector('.viewport canvas');
      for (let i = 0; i < 4; i += 1) {
        const r = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
        await t.sleep(120);
      }
      await t.sleep(9000);
      document.querySelector('.canvas-sim button[aria-label="Pause"]').click();
      await t.sleep(800);
    });
    await shot('17e-simulate', t => {
      const part = label => [...document.querySelectorAll('.canvas-sim button')].find(b => b.textContent.trim() === label);
      t.mark([
        t.btn('Simulate'),
        { el: [document.querySelector('.canvas-sim button'), document.querySelector('.canvas-sim .seg')], pad: 1 },
        { el: ['Air', 'People', 'Vehicles', 'See inside'].map(part), pad: 1, badge: 'tr' },
      ]);
    });
    await run(async t => {
      document.querySelector('.canvas-sim button[aria-label="Stop the simulation"]').click();
      await t.sleep(800);
    });

    // 17c. Walking inside
    await run(async t => {
      t.btn('Walk').click();
      await t.sleep(3000);
    });
    await shot('17c-walk', t => t.mark([document.querySelector('.walk-keys'), document.querySelector('.walk-map'), document.querySelector('.walk-room')]));
    await run(async t => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      await t.sleep(1500);
    });

    // 18. Schedule and export
    await run(async t => {
      t.btn('Plan').click();
      await t.sleep(300);
      t.btn('Schedule').click();
      await t.sleep(600);
      // Opens at the item selected on the plan: start from the overview.
      document.querySelector('.sched-close')?.click();
      document.querySelector('.sched-nav-list button').click();
      await t.sleep(400);
    });
    await shot('18a-schedule', t =>
      t.mark([
        { el: t.btn('Schedule'), badge: 'tr' },
        { el: document.querySelector('.sched-nav-list'), badge: 'tr' },
        { el: document.querySelector('.sched-cards'), badge: 'tr' },
        { el: document.querySelector('.sched-tofix'), badge: 'tr' },
      ]),
    );
    await run(async t => {
      [...document.querySelectorAll('.sched-nav-list button')].find(b => b.innerText.startsWith('Diffusers')).click();
      await t.sleep(400);
      [...document.querySelectorAll('.sched-name')].find(b => b.innerText.includes('SD-2')).click();
      await t.sleep(900);
    });
    await shot('18b-table', t => {
      const tools = [...document.querySelectorAll('.sched-tools > *')];
      const named = name => tools.find(el => el.innerText.startsWith(name));
      t.mark([
        { el: document.querySelector('tr.is-selected .sched-name'), pad: 1, badge: 'r' },
        { el: [...document.querySelectorAll('.sched-side > header .panel-btn')], badge: 'r' },
        named('Group by'),
        named('Columns'),
        { el: named('Download'), n: 5 },
        { el: named('Print'), n: 5 },
      ]);
    });
    await run(async t => {
      document.querySelector('.sched-close').click();
      t.btn('Export ▾').click();
      await t.sleep(400);
    });
    await shot('18-export', t => t.mark([{ el: t.btn('Export ▾'), badge: 'tl' }, { el: document.querySelector('.menu-panel'), pad: -1, badge: 'bl' }]));

    // ---- Use your own equipment: its own pictures, in the same office.
    const own = (name, marks) => shot(name, marks, OUT_OWN);
    await run(async t => {
      t.btn('Export ▾').click();
      t.btn('Library').click();
      await t.sleep(800);
    });
    await own('01-library', t => t.mark([t.btn('Library'), { el: document.querySelector('.import-drop'), pad: 2 }, { el: document.querySelector('.import-templates'), badge: 'br' }]));

    const give = files =>
      run(async (t, list) => {
        const input = document.querySelector('.import-panel input[type=file]');
        const data = new DataTransfer();
        for (const { name, text } of list) data.items.add(new File([text], name));
        input.files = data.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await t.sleep(800);
        for (let i = 0; i < 60 && document.querySelector('.import-panel > .import-info'); i += 1) await t.sleep(300);
        await t.sleep(500);
      }, files);
    const rows = [
      'Code,Category,Description,Maker,Model,Airflow,Cooling tons,L (in),W (in),H (in)',
      'R-1,Roof unit,Office roof unit,Example maker,RX-4,1600,4,74,47,33',
      'R-2,Roof unit,Shop roof unit,Example maker,RX-7,2650,7.5,88,59,46',
      'F-1,Exhaust fan,Restroom fan,Example maker,TF-2,200,,18,18,16',
      'D-1,Supply diffuser,Square diffuser,Example maker,SD-24,400,,24,24,8',
      'D-2,Supply diffuser,Linear diffuser,Example maker,LD-48,300,,48,6,',
      'X-1,Flux box,Mystery box,Example maker,Z-1,100,,30,30,30',
    ];
    await give([{ name: 'my equipment.csv', text: rows.join('\n') }]);
    await own('02-match', t => {
      const row = [...document.querySelectorAll('.import-match tbody tr')].find(item => item.cells[0].innerText === 'Airflow');
      t.mark([
        { el: document.querySelectorAll('.import-match tbody tr')[1].querySelector('select'), pad: 4 },
        { el: row.querySelectorAll('select')[1], pad: 4 },
        { el: document.querySelector('.import-types ul'), pad: 4 },
        t.btn('Check items'),
      ]);
    });
    await run(async t => {
      const row = [...document.querySelectorAll('.import-match tbody tr')].find(item => item.cells[0].innerText === 'Airflow');
      await t.set(row.querySelectorAll('select')[1], 'CFM');
      t.btn('Check items').click();
      await t.sleep(500);
    });
    await own('03-check', t =>
      t.mark([{ el: document.querySelector('.import-filters'), pad: 4, badge: 'r' }, { el: [...document.querySelectorAll('.import-check tbody tr')].slice(0, 2).map(item => item.querySelector('.is-name')), pad: 4 }, document.querySelector('.import-foot .btn.primary')])
    );
    await run(async t => {
      document.querySelector('.import-foot .btn.primary').click();
      await t.sleep(900);
    });
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 74 47" fill="none" stroke="#000" stroke-width="1.6"><rect x="1" y="1" width="72" height="45"/><circle cx="54" cy="23.5" r="15"/><path d="M54 8.5V38.5M39 23.5H69M4 6H28V41H4ZM4 41L28 6"/></svg>';
    await give([
      { name: 'RX-4.svg', text: drawing },
      { name: 'RX-4.stp', text: readFileSync(join(ROOT, 'public/models/rtu-4.stp'), 'utf8') },
    ]);
    await run(async t => {
      t.btn('Items and pictures').click();
      await t.sleep(2500);
      document.querySelector('.pick-pictures').querySelectorAll('button')[1].click();
      await t.sleep(4000);
    });
    await own('04-pictures', t => {
      const options = [...document.querySelectorAll('.look-option')];
      t.mark([
        { el: [...document.querySelectorAll('.look-tabs [role=tab]')], pad: 2 },
        { el: t.btn('Add an STP file'), pad: 3 },
        { el: options.slice(0, 2), pad: 2 },
        { el: options.slice(2, 6), pad: 2 },
        { el: document.querySelector('.look-now'), inset: true, badge: 'br' },
      ]);
    });
    await run(async t => {
      t.btn('Done').click();
      await t.sleep(300);
      t.btn('See in Catalogue').click();
      await t.sleep(900);
      await t.dropAt('Office roof unit', 15.5, 9.6);
      await t.sleep(400);
      [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('RX-4 only')).click();
      await t.sleep(900);
    });
    await own('05-place', t => {
      const placed = [...document.querySelectorAll('[data-hit="equipment"]')].find(g => /Office roof unit/.test(g.getAttribute('aria-label')));
      t.mark([
        [...document.querySelectorAll('.step-bar button')].find(b => b.textContent.includes('Systems')),
        { el: document.querySelector('.catalog-from'), pad: 2 },
        { el: t.row('Office roof unit'), pad: 2 },
        { el: placed.querySelector('rect'), pad: 6 },
      ]);
    });

    // Materials and stackups, in a database of their own
    await run(async t => {
      t.btn('Library').click();
      await t.sleep(800);
    });
    const materials = ['Code,Material,Type,Thickness (in),R-value,Conductivity W/mK,U-factor,SHGC', 'M-1,Hempcrete block,Wall,12,,0.07,,', 'M-2,Wood fibre board,Insulation,4,14,,,', 'M-3,Lime plaster,Wall,0.75,0.3,,,', 'M-4,Triple glazing unit,Window,1.5,,,0.17,0.35'];
    await give([{ name: 'natural building.csv', text: materials.join('\n') }]);
    const unitOf = `(t, column) => [...document.querySelectorAll('.import-match tbody tr')].find(item => item.cells[0].innerText === column).querySelectorAll('select')[1]`;
    await page.evaluate(`window.__unitOf = ${unitOf}`);
    await own('06-materials', t =>
      t.mark([
        { el: document.querySelector('.import-into .field'), pad: 4, badge: 'r' },
        { el: [...document.querySelectorAll('.import-match tbody tr')].slice(0, 4).map(item => item.querySelector('select')), pad: 4 },
        { el: window.__unitOf(t, 'R-value'), pad: 4 },
        t.btn('Check items'),
      ])
    );
    const addAll = () =>
      run(async t => {
        t.btn('Check items').click();
        await t.sleep(500);
        document.querySelector('.import-foot .btn.primary').click();
        await t.sleep(900);
      });
    await run(async t => {
      for (const column of ['R-value', 'U-factor']) {
        const select = window.__unitOf(t, column);
        await t.set(select, select.options[1].textContent.trim());
      }
    });
    await addAll();
    const stackups = ['Code,Stackup,Surface,Layer 1,Layer 2,Thickness 2 (in),Layer 3', 'W-1,Hempcrete wall,Wall,Lime plaster,Hempcrete block,14,Plaster', 'R-1,Wood fibre roof,Roof,Wood fibre board,Lime plaster,,'];
    await give([{ name: 'natural stackups.csv', text: stackups.join('\n') }]);
    await run(async t => {
      const into = [...document.querySelectorAll('.import-into select')].at(-1);
      await t.set(into, 'natural building');
      into.scrollIntoView({ block: 'end' });
      await t.sleep(300);
    });
    await own('07-stackups', t => {
      const rows = [...document.querySelectorAll('.import-match tbody tr')].filter(item => /^(Layer|Thickness)/.test(item.cells[0].innerText));
      t.mark([{ el: rows.map(item => item.querySelector('select')), pad: 4 }, { el: document.querySelector('.import-types ul'), pad: 4 }, { el: [...document.querySelectorAll('.import-into')].at(-1).querySelector('.field'), pad: 4, badge: 'r' }]);
    });
    await run(async t => {
      await t.set(document.querySelector('.import-types select'), 'Lime plaster');
      await t.sleep(200);
    });
    await addAll();
    await run(
      async (t, { H }) => {
        t.btn('Build').click();
        await t.sleep(500);
        await t.phase('Spaces');
        await t.tab('Catalogue');
        await t.set(document.querySelector('.catalog-from select'), 'natural building');
        await t.sleep(300);
        await t.expand('Walls');
        await t.dropAt('Hempcrete wall', 0, H / 2);
        await t.sleep(500);
      },
      { H }
    );
    await own('08-use', t =>
      t.mark([{ el: document.querySelector('.catalog-from'), pad: 2 }, { el: t.row('Hempcrete wall'), pad: 2, badge: 'r' }, { el: t.section('Specs'), pad: 4 }])
    );
    await run(async t => {
      t.btn('Library').click();
      await t.sleep(800);
    });
    await own('09-databases', t => {
      const rows = [...document.querySelectorAll('.import-databases tbody tr')].filter(item => item.querySelector('input[type=checkbox]'));
      t.mark([
        { el: rows.map(item => item.cells[0]), pad: 1 },
        { el: rows.flatMap(item => [item.cells[2], item.cells[3]]), pad: 1 },
        { el: rows.map(item => item.querySelector('.import-row-actions')).filter(Boolean), pad: 2 },
        t.btn('Back up the Library'),
      ]);
    });
    await run(async t => {
      const row = [...document.querySelectorAll('.import-databases tbody tr')].find(item => [...item.querySelectorAll('input')].some(input => input.value === 'natural building'));
      t.btn('Import newer file', row).click();
      await t.sleep(300);
    });
    const newer = materials.map(line => line.replace('4,14', '4,15.5')).filter(line => !line.startsWith('M-4'));
    await give([{ name: 'natural building 2027.csv', text: [...newer, 'M-5,Cork sheet,Insulation,2,7,,,'].join('\n') }]);
    await run(async t => {
      t.btn('Check items').click();
      await t.sleep(500);
    });
    await own('10-newer', t =>
      t.mark([
        { el: document.querySelector('.import-filters'), pad: 4, badge: 'r' },
        { el: [...document.querySelectorAll('.import-changes')], pad: 2, badge: 'tr' },
        { el: document.querySelector('.import-gone'), pad: 6, badge: 'r' },
        document.querySelector('.import-foot .btn.primary'),
      ])
    );

    // Keep your projects safe: the start page, with the office's menu open. Last, so it leaves the project only once.
    await run(async t => {
      t.btn('‹ Projects').click();
      for (let i = 0; i < 50 && !document.querySelector('.start-grid'); i += 1) await t.sleep(200);
      document.querySelector('.project-list .menu > .btn').click();
      await t.sleep(300);
    });
    await shot('19-projects', t => t.mark([t.btn('Back up all'), t.btn('Open file'), { el: document.querySelector('.project-list .menu-panel'), pad: 2, badge: 'bl' }]));
  } finally {
    await close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
