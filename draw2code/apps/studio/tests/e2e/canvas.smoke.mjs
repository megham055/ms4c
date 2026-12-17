/**
 * End-to-end smoke test for the cloud canvas. Drives a real browser through
 * the main flows: palette drop, containers, linking, freehand, picture book
 * pages, autosave across reload, and presentation mode.
 *
 *   pnpm dev                      # in another terminal
 *   pnpm test:e2e                 # uses installed Chrome via playwright-core
 *
 * Env: D2C_URL (default http://127.0.0.1:5173), D2C_CHROME (browser path),
 *      D2C_SHOTS (folder for screenshots, default tests/e2e/screenshots).
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const URL = process.env.D2C_URL ?? 'http://127.0.0.1:5173/';
const SHOTS = process.env.D2C_SHOTS ?? 'tests/e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });

const launch = process.env.D2C_CHROME
  ? { executablePath: process.env.D2C_CHROME }
  : { channel: 'chrome' };

let failures = 0;
function check(cond, msg) {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
}

const browser = await chromium.launch({ ...launch, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const records = () => page.evaluate(() => window.__draw2code.controller.toRecords());
const book = () => page.evaluate(() => window.__draw2code.book());
const kinds = async () => (await records()).map((r) => r.kind);

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__draw2code?.controller);
await page.waitForTimeout(300);

const canvas = page.getByTestId('canvas');
const box = await canvas.boundingBox();
const at = (x, y) => ({ x: box.x + x, y: box.y + y });

// 1. Drop a VPC container, then two resources inside it.
await page.getByRole('button', { name: 'VPC', exact: true }).dragTo(canvas, { targetPosition: { x: 140, y: 140 } });
await page.getByPlaceholder('Search AWS icons').fill('EC2');
await page.locator('.icon-tile', { hasText: /^Amazon EC2$/ }).first().dragTo(canvas, { targetPosition: { x: 210, y: 240 } });
await page.getByPlaceholder('Search AWS icons').fill('RDS');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 390, y: 240 } });
let recs = await records();
check(recs.filter((r) => r.kind === 'group').length === 1, 'VPC container dropped');
check(recs.filter((r) => r.kind === 'icon').length === 2, 'two resources dropped');
const group = recs.find((r) => r.kind === 'group');
check(recs.filter((r) => r.kind === 'icon').every((r) => r.parent === group.id), 'resources landed inside the VPC');

// 2. Link the two resources with the Link tool.
const icons = recs.filter((r) => r.kind === 'icon');
const center = (r) => {
  return page.evaluate((id) => {
    const g = window.__draw2code.controller.graph;
    const s = g.getView().getState(g.getDataModel().getCell(id));
    return { x: s.getCenterX(), y: s.getCenterY() };
  }, r.id);
};
const a = await center(icons[0]);
const b = await center(icons[1]);
await page.keyboard.press('l');
await page.mouse.move(box.x + a.x, box.y + a.y);
await page.mouse.down();
await page.mouse.move(box.x + (a.x + b.x) / 2, box.y + a.y + 20, { steps: 8 });
await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 8 });
await page.mouse.up();
recs = await records();
const edge = recs.find((r) => r.kind === 'edge');
check(Boolean(edge && edge.source && edge.target), 'link created between resources');
check(Boolean(edge?.id) && new Set(recs.map((r) => r.id)).size === recs.length, 'every cell, link included, has its own id');

// 3. Freehand: pen stroke and highlighter.
await page.keyboard.press('p');
const p0 = at(160, 470);
await page.mouse.move(p0.x, p0.y);
await page.mouse.down();
for (let i = 1; i <= 30; i++) await page.mouse.move(p0.x + i * 10, p0.y + Math.sin(i / 3) * 25);
await page.mouse.up();
await page.keyboard.press('m');
await page.mouse.move(p0.x, p0.y + 60);
await page.mouse.down();
await page.mouse.move(p0.x + 300, p0.y + 60, { steps: 15 });
await page.mouse.up();
check((await kinds()).filter((k) => k === 'stroke').length === 2, 'pen and highlighter strokes recorded');

// 4. Text, then undo and redo it.
await page.keyboard.press('t');
await page.mouse.click(box.x + 600, box.y + 120);
await page.keyboard.type('Production');
await page.keyboard.press('Escape');
await page.mouse.click(box.x + 700, box.y + 600);
const texts = (await records()).filter((r) => r.kind === 'text');
check(texts.length === 1 && texts[0].label === 'Production', 'text label typed and kept on Escape');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
check((await kinds()).filter((k) => k === 'text').length === 0, 'undo removes the text');
await page.keyboard.press('Control+Shift+z');
await page.keyboard.press('Control+Shift+z');
check((await kinds()).filter((k) => k === 'text').length === 1, 'redo restores the text');

// Hovering a resource in select mode shows the connect arrow.
await page.keyboard.press('v');
await page.mouse.move(box.x + a.x, box.y + a.y);
await page.waitForTimeout(150);
const arrowVisible = await page.evaluate(() => {
  const h = window.__draw2code.controller.graph.getPlugin('ConnectionHandler');
  return Boolean(h.icons && h.icons.length);
});
check(arrowVisible, 'connect arrow shown on hover');
await page.screenshot({ path: `${SHOTS}/1-canvas.png` });

// 5. Eraser removes a stroke.
await page.keyboard.press('e');
await page.mouse.move(p0.x + 150, p0.y + 55);
await page.mouse.down();
await page.mouse.move(p0.x + 150, p0.y + 65, { steps: 4 });
await page.mouse.up();
check((await kinds()).filter((k) => k === 'stroke').length === 1, 'eraser removed the highlighter stroke');
await page.keyboard.press('v');

// 5b. Azure and Google Cloud palettes.
await page.getByRole('tab', { name: /Azure/ }).click();
await page.getByPlaceholder('Search Azure icons').fill('');
await page.getByRole('button', { name: 'Resource group', exact: true }).dragTo(canvas, { targetPosition: { x: 700, y: 420 } });
await page.getByPlaceholder('Search Azure icons').fill('virtual machine');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 800, y: 520 } });
await page.getByRole('tab', { name: /GCP/ }).click();
await page.getByPlaceholder('Search GCP icons').fill('bigquery');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 760, y: 140 } });
recs = await records();
check(recs.some((r) => r.provider === 'azure' && r.kind === 'icon' && r.parent), 'Azure resource dropped into a resource group');
check(recs.some((r) => r.provider === 'gcp' && r.kind === 'icon'), 'Google Cloud resource dropped');

// 5a. Provider boundaries: an Azure resource cannot go into the AWS VPC.
const before = (await records()).length;
await page.getByRole('tab', { name: /Azure/ }).click();
await page.getByPlaceholder('Search Azure icons').fill('virtual machine');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 300, y: 200 } });
check((await records()).length === before, 'Azure resource refused inside the AWS VPC');
check(await page.locator('.canvas-notice').isVisible(), 'refusal explained to the user');
const gcpIcon = (await records()).find((r) => r.provider === 'gcp' && r.kind === 'icon');
const moved = await page.evaluate((id) => {
  const c = window.__draw2code.controller;
  const cell = c.graph.getDataModel().getCell(id);
  const g0 = cell.getGeometry();
  c.graph.moveCells([cell], 300 - g0.x, 250 - g0.y);
  const g1 = c.graph.getDataModel().getCell(id).getGeometry();
  return g1.x !== g0.x || g1.y !== g0.y;
}, gcpIcon.id);
check(!moved, 'moving a Google Cloud resource into the AWS VPC is undone');
await page.getByRole('tab', { name: /AWS/ }).click();
await page.screenshot({ path: `${SHOTS}/1b-multicloud.png` });

// 5c. Exports embed the icons; wrapping a selection creates a container.
const exported = await page.evaluate(async () => {
  const c = window.__draw2code.controller;
  const svg = await c.exportSvg();
  const png = await c.exportPng();
  return { svgInline: svg.includes('data:image/svg+xml'), pngBytes: png.size };
});
check(exported.svgInline, 'SVG export embeds icon images');
check(exported.pngBytes > 5000, `PNG export renders (${exported.pngBytes} bytes)`);
const wrapped = await page.evaluate(() => {
  const c = window.__draw2code.controller;
  const g = c.graph;
  const gcp = c.toRecords().find((r) => r.provider === 'gcp' && r.kind === 'icon');
  g.setSelectionCell(g.getDataModel().getCell(gcp.id));
  c.wrapSelection({ id: 'gcp:project', provider: 'gcp', name: 'Project', strokeColor: '#5F6368', fillColor: '#F8F9FA', fontColor: '#3C4043', size: [1, 1] });
  return c.toRecords().find((r) => r.id === gcp.id).parent;
});
check(Boolean(wrapped), 'wrap selection puts the resource in a new container');

// 5d. Hybrid: two clouds' boundaries side by side on a fresh plate.
await page.getByRole('button', { name: 'Blank' }).click();
await page.waitForTimeout(300);
await page.getByPlaceholder('Search AWS icons').fill('');
await page.getByRole('button', { name: 'AWS Cloud', exact: true }).dragTo(canvas, { targetPosition: { x: 60, y: 60 } });
await page.getByRole('tab', { name: /Azure/ }).click();
await page.getByPlaceholder('Search Azure icons').fill('');
await page.getByRole('button', { name: 'Subscription', exact: true }).dragTo(canvas, { targetPosition: { x: 540, y: 60 } });
await page.getByPlaceholder('Search Azure icons').fill('virtual machine');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 680, y: 220 } });
await page.getByRole('tab', { name: /AWS/ }).click();
await page.getByPlaceholder('Search AWS icons').fill('Amazon EC2');
await page.locator('.icon-tile').first().dragTo(canvas, { targetPosition: { x: 200, y: 220 } });
recs = await records();
const hybridGroups = recs.filter((r) => r.kind === 'group' && !r.parent);
check(hybridGroups.length === 2 && new Set(hybridGroups.map((g) => g.provider)).size === 2, 'AWS and Azure boundaries side by side');
check(recs.filter((r) => r.kind === 'icon' && r.parent).length === 2, 'each cloud holds its own resource');
await page.screenshot({ path: `${SHOTS}/1c-hybrid.png` });
await page.locator('.plate-thumb').first().click();
await page.waitForTimeout(300);

// 5e. Drag and drop with step-by-step mouse moves (as a person drags).
async function mouseDrag(from, to, { hold } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 8 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  if (hold) await hold();
  await page.mouse.up();
  await page.waitForTimeout(150);
}
const mid = async (loc) => { const bb = await loc.boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
const screenCenter = (id) => page.evaluate((id) => {
  const g = window.__draw2code.controller.graph;
  const s = g.getView().getState(g.getDataModel().getCell(id));
  return { x: s.getCenterX(), y: s.getCenterY() };
}, id);
const plateBefore = (await book()).pages.length;
await page.getByRole('button', { name: 'Blank' }).click();
await page.waitForTimeout(300);
await page.getByRole('tab', { name: /AWS/ }).click();
await page.getByPlaceholder('Search AWS icons').fill('');
await mouseDrag(await mid(page.getByRole('button', { name: 'VPC', exact: true })), at(100, 160));
await page.getByPlaceholder('Search AWS icons').fill('Amazon EC2');
const tile = page.locator('.icon-tile').first();
await mouseDrag(await mid(tile), at(220, 260));
await mouseDrag(await mid(tile), at(620, 460));
recs = await records();
const dVpc = recs.find((r) => r.kind === 'group');
const inside = recs.find((r) => r.kind === 'icon' && r.parent === dVpc?.id);
const loose = recs.find((r) => r.kind === 'icon' && !r.parent);
check(Boolean(dVpc && inside && loose), 'palette drag: container, resource into it, resource outside');
let c0 = await screenCenter(loose.id);
await mouseDrag({ x: box.x + c0.x, y: box.y + c0.y }, at(330, 260));
check((await records()).find((r) => r.id === loose.id).parent === dVpc.id, 'dragging a resource into a container nests it');
c0 = await screenCenter(loose.id);
await mouseDrag({ x: box.x + c0.x, y: box.y + c0.y }, at(640, 500));
check(!(await records()).find((r) => r.id === loose.id).parent, 'dragging it out of the container un-nests it');
const vb = (await records()).find((r) => r.id === dVpc.id).bounds;
const vs = await page.evaluate((id) => {
  const g = window.__draw2code.controller.graph; const s = g.getView().getState(g.getDataModel().getCell(id));
  return { x: s.x + s.width / 2, y: s.y + 3 };
}, dVpc.id);
await mouseDrag({ x: box.x + vs.x, y: box.y + vs.y }, { x: box.x + vs.x + 60, y: box.y + vs.y + 40 });
const vb2 = (await records()).find((r) => r.id === dVpc.id).bounds;
check(vb2.x - vb.x === 60 && vb2.y - vb.y === 40, 'dragging a container moves it with its contents');
await page.getByRole('tab', { name: /Azure/ }).click();
await page.getByPlaceholder('Search Azure icons').fill('virtual machine');
const cnt = (await records()).length;
let ghostState = '';
await mouseDrag(await mid(page.locator('.icon-tile').first()), at(vs.x + 60, vs.y + 100), {
  hold: async () => { ghostState = await page.locator('.drag-ghost').getAttribute('data-state'); },
});
check(ghostState === 'blocked' && (await records()).length === cnt, 'dragging over another cloud shows red and refuses the drop');
await mouseDrag(await mid(page.locator('.icon-tile').first()), at(700, 300), {
  hold: async () => { ghostState = await page.locator('.drag-ghost').getAttribute('data-state'); await page.keyboard.press('Escape'); },
});
check(ghostState === 'ok' && (await records()).length === cnt, 'Escape cancels a palette drag');
await page.getByRole('tab', { name: /AWS/ }).click();
await page.locator('.icon-tile').first().click();
check((await records()).length === cnt + 1, 'a plain click still adds the icon');
await page.locator('.plate-thumb').first().click();
await page.waitForTimeout(300);
check((await book()).pages.length === plateBefore + 1, 'drag test plate kept');

// 5b2. Right-click properties on a resource and on a link.
const ec2Rec = (await records()).find((r) => r.kind === 'icon' && r.provider === 'aws');
const ec2Pos = await screenCenter(ec2Rec.id);
await page.mouse.click(box.x + ec2Pos.x, box.y + ec2Pos.y, { button: 'right' });
await page.screenshot({ path: `${SHOTS}/4a-context-menu.png` });
await page.getByRole('menuitem', { name: /Properties/ }).click();
await page.getByLabel('Key 1').fill('instanceType');
await page.getByLabel('Value 1').fill('t3.medium');
await page.getByLabel('Key 2').fill('env');
await page.getByLabel('Value 2').fill('prod');
await page.screenshot({ path: `${SHOTS}/4b-properties.png` });
await page.locator('.properties-dialog').getByRole('button', { name: 'Save' }).click();
let props = (await records()).find((r) => r.id === ec2Rec.id).properties;
check(props?.instanceType === 't3.medium' && props?.env === 'prod', 'right-click → Properties saves key-value pairs');
check(await page.locator('.props-summary dt', { hasText: 'instanceType' }).isVisible(), 'properties shown in the side panel');
await page.mouse.move(box.x + ec2Pos.x + 80, box.y + ec2Pos.y + 80);
await page.mouse.move(box.x + ec2Pos.x - 6, box.y + ec2Pos.y - 6, { steps: 5 });
await page.waitForTimeout(1200);
check(await page.locator('.d2c-tooltip').filter({ hasText: 't3.medium' }).isVisible(), 'hover tooltip lists the properties');
await page.screenshot({ path: `${SHOTS}/4c-properties-saved.png` });
await page.mouse.click(box.x + ec2Pos.x, box.y + ec2Pos.y, { button: 'right' });
await page.getByRole('menuitem', { name: /Properties/ }).click();
await page.getByLabel('Key 3').fill('ENV');
await page.getByLabel('Value 3').fill('dev');
await page.locator('.properties-dialog').getByRole('button', { name: 'Save' }).click();
check(await page.locator('.prop-error').isVisible(), 'duplicate key is flagged, dialog stays open');
await page.keyboard.press('Escape');
check((await records()).find((r) => r.id === ec2Rec.id).properties.env === 'prod', 'cancel keeps the saved properties');
await page.keyboard.press('Control+z');
check(!(await records()).find((r) => r.id === ec2Rec.id).properties, 'undo removes the properties');
await page.keyboard.press('Control+Shift+z');
const edgeRec = (await records()).find((r) => r.kind === 'edge');
const edgeMid = await page.evaluate((id) => {
  const g = window.__draw2code.controller.graph; const s = g.getView().getState(g.getDataModel().getCell(id));
  // Halfway along the longest drawn segment, so the point sits on the line.
  const pts = s.absolutePoints; let best = [pts[0], pts[1]];
  for (let i = 1; i < pts.length - 1; i++) {
    const len = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
    if (len(pts[i], pts[i + 1]) > len(best[0], best[1])) best = [pts[i], pts[i + 1]];
  }
  return { x: (best[0].x + best[1].x) / 2, y: (best[0].y + best[1].y) / 2 };
}, edgeRec.id);
await page.mouse.click(box.x + edgeMid.x, box.y + edgeMid.y, { button: 'right' });
await page.getByRole('menuitem', { name: /Properties/ }).click();
await page.getByLabel('Key 1').fill('protocol');
await page.getByLabel('Value 1').fill('TCP 5432');
await page.keyboard.press('Control+Enter');
check((await records()).find((r) => r.id === edgeRec.id).properties?.protocol === 'TCP 5432', 'links take properties too (Ctrl+Enter saves)');
await page.mouse.click(box.x + 5, box.y + 5, { button: 'right' });
check(await page.getByRole('menuitem', { name: 'Paste' }).isVisible(), 'right-click on empty canvas shows the canvas menu');
await page.keyboard.press('Escape');

// 5f. Generic shapes go anywhere (inside any cloud's container) and link like resources.
await page.getByRole('tab', { name: /Shapes/ }).click();
await page.getByPlaceholder('Search shapes and your icons').fill('');
let recsF = await records();
const vpcF = recsF.find((r) => r.kind === 'group' && r.provider === 'aws');
const vpcBox = await page.evaluate((id) => {
  const g = window.__draw2code.controller.graph; const s = g.getView().getState(g.getDataModel().getCell(id));
  return { x: s.x, y: s.y, w: s.width, h: s.height };
}, vpcF.id);
let shapeGhost = '';
await mouseDrag(await mid(page.locator('[data-shape=triangle]')), at(vpcBox.x + vpcBox.w / 2, vpcBox.y + vpcBox.h - 40), {
  hold: async () => { shapeGhost = await page.locator('.drag-ghost').getAttribute('data-state'); },
});
recsF = await records();
const tri = recsF.find((r) => r.kind === 'shape' && r.shape === 'triangle');
check(shapeGhost === 'ok' && tri?.parent === vpcF.id, 'a generic shape drops inside an AWS container (no provider rule)');
const azGroup = recsF.find((r) => r.kind === 'group' && r.provider === 'azure');
const azBox = await page.evaluate((id) => {
  const g = window.__draw2code.controller.graph; const s = g.getView().getState(g.getDataModel().getCell(id));
  return { x: s.x, y: s.y, w: s.width, h: s.height };
}, azGroup.id);
await mouseDrag(await mid(page.locator('[data-shape=cloud]')), at(azBox.x + 70, azBox.y + azBox.h - 50));
check((await records()).find((r) => r.kind === 'shape' && r.shape === 'cloud')?.parent === azGroup.id,
  'and inside an Azure container too');
for (const id of ['square', 'circle', 'diamond', 'arrow-right', 'arrow-double']) await page.locator(`[data-shape=${id}]`).click();
check((await records()).filter((r) => r.kind === 'shape').length === 7, 'clicking shape tiles adds square, circle, diamond and arrows');
await page.keyboard.press('Control+z');
check((await records()).filter((r) => r.kind === 'shape').length === 6, 'adding a shape undoes');
const triC = await screenCenter(tri.id);
const ec2F = recsF.find((r) => r.kind === 'icon' && r.provider === 'aws');
const ec2C = await screenCenter(ec2F.id);
await page.keyboard.press('l');
await mouseDrag(at(triC.x, triC.y + 10), at(ec2C.x, ec2C.y));
await page.keyboard.press('v');
check((await records()).some((r) => r.kind === 'edge' && r.source === tri.id && r.target === ec2F.id), 'a shape links to a resource');

// 5g. Your own icons: upload (sanitized), URL, drop on the canvas, place anywhere.
await page.setInputFiles('[data-testid=icon-upload]', { name: 'kubernetes-logo.svg', mimeType: 'image/svg+xml',
  buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="alert(1)"><script>alert(2)</script>' +
    '<a href="javascript:alert(3)"><circle cx="20" cy="20" r="18" fill="#326CE5"/></a><image href="https://example.com/x.png"/></svg>') });
await page.waitForTimeout(400);
let assets = Object.values((await book()).assets ?? {});
const svgText = assets[0] ? Buffer.from(assets[0].data.split(',')[1], 'base64').toString() : '';
check(assets.length === 1 && assets[0].name === 'kubernetes logo', 'uploaded SVG joins “Your icons”');
check(svgText.includes('<circle') && !/script|onload|javascript:|example\.com/i.test(svgText), 'uploaded SVG is sanitized (no script, handlers or outside links)');
await mouseDrag(await mid(page.locator('.asset-tile .icon-tile').first()), at(azBox.x + 170, azBox.y + 60));
const img = (await records()).find((r) => r.kind === 'image');
check(img?.assetId === assets[0].id && img.parent === azGroup.id && img.label === 'kubernetes logo',
  'your icon drops anywhere, here inside the Azure container');
check(!('image' in (img?.style ?? {})), 'the picture is stored once in the series, not in every cell');
const iconUrlF = new globalThis.URL(recsF.find((r) => r.kind === 'icon').style.image, URL).href;
await page.getByLabel('Icon URL').fill(iconUrlF);
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.waitForFunction(() => Object.keys(window.__draw2code.book().assets ?? {}).length === 2);
check(true, 'an icon is added from a pasted URL');
await page.getByLabel('Icon URL').fill('http://127.0.0.1:9/nothing.png');
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.waitForSelector('.canvas-notice');
check(/does not let other pages|answered/.test(await page.locator('.canvas-notice').innerText()), 'an unreadable URL explains why');
await page.locator('.canvas-notice').click();
await page.evaluate(async ([x, y]) => {
  const c = new OffscreenCanvas(64, 64); const g = c.getContext('2d'); g.fillStyle = '#E8590C'; g.fillRect(8, 8, 48, 48);
  const blob = await c.convertToBlob({ type: 'image/png' });
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'grafana.png', { type: 'image/png' }));
  const target = document.querySelector('.canvas-area');
  target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
}, [box.x + 120, box.y + 560]);
await page.waitForTimeout(500);
check((await records()).some((r) => r.kind === 'image' && r.label === 'grafana'), 'an image file dropped on the canvas is added and placed');
await page.locator('.asset-tile').first().hover();
await page.locator('.asset-remove').first().click();
check(/still used/.test(await page.locator('.canvas-notice').innerText()) &&
  Object.keys((await book()).assets).length === 3, 'an icon still in use cannot be removed');
await page.locator('.canvas-notice').click();
const svgOut = await page.evaluate(() => window.__draw2code.controller.exportSvg());
check(svgOut.includes(assets[0].data.slice(0, 60)), 'SVG export embeds your icons');
await page.screenshot({ path: `${SHOTS}/5-shapes-and-own-icons.png` });

// 5h. Arrow tools in the top toolbar: single and double, free or attached.
const edgesNow = async () => (await records()).filter((r) => r.kind === 'edge');
let edgeCount = (await edgesNow()).length;
await page.keyboard.press('a');
check(await page.locator('button[data-tool=arrow]').getAttribute('aria-pressed') === 'true', 'A picks the arrow tool');
await mouseDrag(at(450, 610), at(650, 610));
let arrows = (await edgesNow()).filter((r) => r.arrow);
const free = arrows[0];
check(arrows.length === 1 && free.arrow === 'single' && !free.source && !free.target && free.sourcePoint && free.targetPoint &&
  free.style.endArrow === 'block' && free.style.startArrow === 'none', 'a single arrow is drawn in free space');
await page.keyboard.press('a');
await mouseDrag(at(300, 640), at(303, 641));
check((await edgesNow()).length === edgeCount + 1, 'a click with the arrow tool draws nothing');
await page.locator('button[data-tool=arrow2]').click();
const triC2 = await screenCenter(tri.id);
const grafana = (await records()).find((r) => r.kind === 'image' && r.label === 'grafana');
const grC = await screenCenter(grafana.id);
await mouseDrag(at(triC2.x, triC2.y + 15), at(grC.x, grC.y));
arrows = (await edgesNow()).filter((r) => r.arrow);
const dbl = arrows.find((r) => r.arrow === 'double');
check(dbl && dbl.source === tri.id && dbl.target === grafana.id && dbl.style.startArrow === 'block' && dbl.style.endArrow === 'block',
  'a double arrow drawn between a shape and an icon attaches to both');
check(dbl.style.noEdgeStyle === true && await page.locator('.segmented [aria-checked=true]', { hasText: 'Straight' }).count() === 1,
  'arrows are straight lines, and the inspector says so');
check(await page.locator('.inspector h2').innerText().then((t) => t.startsWith('Arrow')), 'the inspector calls it an arrow');
await page.keyboard.press('Control+z');
check(!(await edgesNow()).some((r) => r.arrow === 'double'), 'drawing an arrow undoes');
await page.keyboard.press('Control+Shift+z');
await page.keyboard.press('v');
const fs = free.sourcePoint;
await page.evaluate((id) => { const g = window.__draw2code.controller.graph; g.setSelectionCell(g.getDataModel().getCell(id)); }, free.id);
await mouseDrag(at(535, 610), at(535, 650));
const movedArrow = (await records()).find((r) => r.id === free.id);
check(movedArrow.sourcePoint[1] - fs[1] === 40 && movedArrow.targetPoint[1] - free.targetPoint[1] === 40, 'a free arrow moves as a whole');
await page.screenshot({ path: `${SHOTS}/6-arrows.png` });

await page.getByRole('tab', { name: /AWS/ }).click();

// 6. Picture book: next plate copies the picture; edit it independently.
await page.waitForTimeout(600);
await page.getByRole('button', { name: 'Next plate' }).click();
await page.waitForTimeout(300);
let bk = await book();
check(bk.pages.length === 4, 'next plate added');
check(bk.activePageId === bk.pages[1].id, 'next plate is active (after plate 1)');
const copyCount = (await records()).length;
check(copyCount === bk.pages[0].cells.length, `next plate starts as a copy (${copyCount} cells)`);
await page.getByPlaceholder('Search AWS icons').fill('Lambda');
await page.locator('.icon-tile').first().click();
await page.waitForTimeout(700);
bk = await book();
check(bk.pages[1].cells.length === bk.pages[0].cells.length + 1, 'second plate evolves without changing the first');

// 7. Autosave survives reload.
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__draw2code?.controller);
await page.waitForTimeout(500);
bk = await book();
check(bk.pages.length === 4 && bk.pages[1].cells.length === copyCount + 1, 'book restored after reload');
check((await records()).length === copyCount + 1, 'active plate reloaded on canvas');
check(bk.pages[0].cells.some((c) => c.properties?.instanceType === 't3.medium'), 'properties survive reload');
check(bk.pages[0].cells.some((c) => c.arrow === 'single' && c.sourcePoint && c.targetPoint) &&
  bk.pages[0].cells.some((c) => c.arrow === 'double' && c.source && c.target), 'arrows survive reload');
check(Object.keys(bk.assets ?? {}).length === 3 && bk.pages[0].cells.some((c) => c.kind === 'image'), 'your icons survive reload');
await page.locator('.plate-thumb').first().click();
await page.waitForTimeout(400);
check((await page.evaluate(() => window.__draw2code.controller.graph.getDefaultParent()
  .filterDescendants((c) => c.value?.kind === 'image').every((c) => c.getStyle().image?.startsWith('data:image/')))),
  'reloaded image cells show their pictures');
await page.screenshot({ path: `${SHOTS}/2-second-plate.png` });

// 8. Presentation mode.
await page.getByRole('button', { name: 'Present' }).click();
await page.waitForSelector('.present .present-slide svg');
await page.keyboard.press('Home');
await page.waitForTimeout(400);
await page.screenshot({ path: `${SHOTS}/3-present.png` });
await page.keyboard.press('Escape');
check(!(await page.locator('.present').count()), 'presentation closes with Escape');

check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
