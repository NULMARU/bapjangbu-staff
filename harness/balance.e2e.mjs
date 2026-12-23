// 실행: node harness/balance.e2e.mjs            (이 리포의 index.html)
//       STAFF_ROOT=<폴더> node harness/balance.e2e.mjs   (다른 사본 — 수정 전 코드에서 실패하는지 확인용)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// 잔액 맞추기(사용자 결정 2026-12-23):
//   ① 카드의 [잔액 맞추기] — 카드 펼침과 따로, 접힌 카드에서도 보인다 ② 남은 잔액 하나만 적으면 차이를 사용·충전 한 줄로(예전 기록 모양 그대로)
//   ③ 후보 금액 — 자주 + 최근·밀린 횟수·한 번뿐인 금액 잊기·다른 가게 금액·9,000원 단위·고쳐 쓴 것 배우기, 셋까지·금액 순·진한 버튼 하나·잔액보다 큰 것 없음
//   ④ 후보를 눌러도 바로 저장하지 않는다 ⑤ 기록이 없는 가게는 [남은 선금 적기] ⑥ 저장 형식·백업 파일 불변 ⑦ 폰 폭에서 넘침 없음.
// 외부 요청은 전부 끊는다(127.0.0.1만). 기기 기본 팝업은 0회여야 한다.
import { chromium } from '/Users/spacenulmaru/Prepaid_PWA/node_modules/playwright/index.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.STAFF_ROOT ? resolve(process.env.STAFF_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  const file = p === '/' ? '/index.html' : p;
  try {
    const body = readFileSync(ROOT + file);
    const ext = (file.match(/\.[a-z]+$/) || [''])[0];
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'text/html; charset=utf-8' });
    res.end(body);
  } catch (_) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => srv.listen(0, r));
const base = 'http://127.0.0.1:' + srv.address().port + '/';
const KEY = 'bapjangbu_staff_v1';

let pass = 0, fail = 0;
const fails = [];
const ok = (c, m) => { if (c) { pass++; console.log('✅ ' + m); } else { fail++; fails.push(m); console.log('❌ ' + m); } };
const cors = { 'Access-Control-Allow-Origin': '*' };

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayOff = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const DAY = n => ymd(dayOff(n));          // DAY(0) = 오늘, DAY(-3) = 사흘 전
const TODAY = DAY(0);

const st = (id, name, dong = '') => ({ id, name, dong, source: '자유입력', createdAt: DAY(-200) });
let seq = 0;
const tx = (storeId, type, amount, date = TODAY, memo = '') => ({ id: 't' + (seq++), storeId, type, amount, date, memo, inputMethod: '버튼' });
const D = (stores, transactions) => ({ settings: { region: '서울 광진구' }, stores, transactions });

const browser = await chromium.launch();
async function newCtx(viewport) {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: viewport || { width: 390, height: 844 } });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('**/storeidx/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/zipmap/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' }));
  return ctx;
}
const pageErrors = [];
let dialogs = 0;
async function openApp(ctx, data) {
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(data)]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(150);
  return page;
}
const storedRaw = page => page.evaluate(k => localStorage.getItem(k), KEY);
const stored = async page => JSON.parse(await storedRaw(page));
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().height > 0); }, sel);
const modalOpen = page => page.evaluate(() => { const m = document.getElementById('modal-bal'); return !!m && m.classList.contains('show'); });
const textOf = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.trim() : ''; }, sel);
const cands = page => page.evaluate(() => [...document.querySelectorAll('#bal-cands button')].map(b => ({ t: b.innerText.trim(), use: Number(b.dataset.use), primary: !b.classList.contains('ghost') })));
// 카드 이름으로 그 카드의 [잔액 맞추기] 버튼을 누른다
async function openBal(page, name) {
  await page.evaluate(n => { const c = [...document.querySelectorAll('.store-card')].find(x => x.querySelector('.s-name-text').textContent === n); c.querySelector('.bal-fix').click(); }, name);
  await page.waitForTimeout(100);
}
const cardBal = (page, name) => page.evaluate(n => { const c = [...document.querySelectorAll('.store-card')].find(x => x.querySelector('.s-name-text').textContent === n); return c ? c.querySelector('.s-bal').textContent : ''; }, name);
async function section(name, fn) {
  console.log('\n── ' + name);
  try { await fn(); } catch (e) { ok(false, name + ' — 예외: ' + String(e.message || e).split('\n')[0]); }
}
// 평일만(월~금) n번, 오늘에서 거슬러 — 주말에는 가지 않는 사람
function weekdaysBack(n, fromOff = 0) {
  const out = []; let off = fromOff;
  while (out.length < n) { const d = dayOff(off); if (d.getDay() !== 0 && d.getDay() !== 6) out.push(off); off--; }
  return out;
}

/* ================= ① 카드의 버튼 ================= */
await section('① 카드의 [잔액 맞추기] — 접힌 카드에서도 보이고 카드 펼침과 따로', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성', '능동'), st('s1', '새가게')], [tx('s0', '충전', 90000, DAY(-30)), tx('s0', '사용', 9000, DAY(-1))]));
  const info = await page.evaluate(() => [...document.querySelectorAll('.store-card')].map(c => { const b = c.querySelector('.bal-fix'); const r = b.getBoundingClientRect(); return { name: c.querySelector('.s-name-text').textContent, label: b.textContent, h: r.height, w: r.width, right: r.right, open: c.classList.contains('open') }; }));
  const a = info.find(x => x.name === '만리성'), b = info.find(x => x.name === '새가게');
  ok(!!a && a.label === '잔액 맞추기' && !a.open && a.h >= 40, '기록이 있는 가게: 접힌 카드에 [잔액 맞추기](높이 40px 이상) — ' + JSON.stringify(a));
  ok(!!b && b.label === '남은 선금 적기', '기록이 없는 가게: [남은 선금 적기] — ' + JSON.stringify(b));
  await openBal(page, '만리성');
  ok(await modalOpen(page), '버튼을 누르면 잔액 맞추기 창이 열린다');
  ok(!(await page.evaluate(() => [...document.querySelectorAll('.store-card')].some(c => c.classList.contains('open')))), '버튼을 눌러도 카드는 펼쳐지지 않는다');
  ok(await textOf(page, '#bal-title') === '잔액 맞추기' && /「만리성」 · 내 기록 81,000원/.test(await textOf(page, '#bal-info')), '창 제목·가게 이름·내 기록 잔액 — ' + await textOf(page, '#bal-info'));
  ok(!(await visible(page, '#btn-bal-save')), '아무것도 적기 전에는 [저장]이 없다(회색 버튼도 없다)');
  ok(await page.evaluate(() => document.getElementById('bal-date').value) === TODAY && await page.evaluate(() => document.getElementById('bal-date').max) === TODAY, '날짜는 오늘이 기본, 앞으로 올 날은 고를 수 없다');
  await page.click('#btn-bal-close'); await page.waitForTimeout(80);
  ok(!(await modalOpen(page)), '[닫기]로 닫힌다');
  await ctx.close();
});

/* ================= ② 남은 잔액 하나만 적기 ================= */
await section('② 남은 잔액만 적으면 차이를 한 줄로 — 사용·충전·같음·잘못된 값', async () => {
  const ctx = await newCtx();
  const data = D([st('s0', '만리성', '능동')], [tx('s0', '충전', 90000, DAY(-30)), tx('s0', '사용', 9000, DAY(-1))]);
  const page = await openApp(ctx, data);
  const before = await storedRaw(page);
  await openBal(page, '만리성');
  await page.fill('#bal-input', '70,000'); await page.waitForTimeout(60);
  ok(/내 기록 81,000원 → 70,000원 · 11,000원 사용으로 적어요/.test(await textOf(page, '#bal-result')), '줄었을 때: "내 기록 81,000원 → 70,000원 · 11,000원 사용" — ' + await textOf(page, '#bal-result'));
  ok(await visible(page, '#btn-bal-save'), '적을 것이 있으면 [저장]이 나온다');
  ok((await storedRaw(page)) === before, '[저장]을 누르기 전에는 아무것도 저장하지 않는다');
  await page.fill('#bal-input', '81000'); await page.waitForTimeout(60);
  ok(/이미 같아요/.test(await textOf(page, '#bal-result')) && !(await visible(page, '#btn-bal-save')), '같으면 "이미 같아요"·[저장] 없음');
  await page.fill('#bal-input', '9만원'); await page.waitForTimeout(60);
  ok(/숫자로 적어 주세요/.test(await textOf(page, '#bal-result')) && !(await visible(page, '#btn-bal-save')), '숫자가 아니면 안내·[저장] 없음');
  await page.fill('#bal-input', '1234567890'); await page.waitForTimeout(60);
  ok(!(await visible(page, '#btn-bal-save')), '너무 큰 수(10자리)는 [저장] 없음');
  await page.fill('#bal-input', ''); await page.waitForTimeout(60);
  ok(await textOf(page, '#bal-result') === '' && !(await visible(page, '#btn-bal-save')), '비우면 안내·[저장] 없음');
  // 사용으로 저장
  await page.fill('#bal-input', '70000'); await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  let db = await stored(page);
  let last = db.transactions[db.transactions.length - 1];
  ok(db.transactions.length === 3 && last.type === '사용' && last.amount === 11000 && last.date === TODAY && last.memo === '잔액 맞춤' && last.inputMethod === '버튼' && last.storeId === 's0',
    '저장: 사용 11,000원·오늘·메모 "잔액 맞춤"·입력 방법 "버튼"(예전 모양) — ' + JSON.stringify(last));
  ok(JSON.stringify(Object.keys(last).sort()) === JSON.stringify(['amount', 'date', 'id', 'inputMethod', 'memo', 'storeId', 'type']), '기록의 칸은 예전과 같은 일곱 개');
  ok(!(await modalOpen(page)) && (await cardBal(page, '만리성')) === '70,000원', '창이 닫히고 카드 잔액이 70,000원');
  ok(/잔액을 70,000원으로 맞췄어요 \(11,000원 사용\)/.test(await toastText(page)), '알림: 맞춘 잔액과 적은 내용 — ' + await toastText(page));
  ok(JSON.stringify(db.transactions.slice(0, 2)) === JSON.stringify(data.transactions), '앞선 기록은 한 글자도 바뀌지 않는다');
  // 충전으로 저장(가게 잔액이 더 많을 때) — 날짜를 어제로
  await openBal(page, '만리성');
  await page.fill('#bal-input', '100000'); await page.waitForTimeout(60);
  ok(/내 기록 70,000원 → 100,000원 · 30,000원 충전으로 적어요/.test(await textOf(page, '#bal-result')), '늘었을 때: "30,000원 충전" — ' + await textOf(page, '#bal-result'));
  ok(!(await visible(page, '#bal-date')) && /날짜: 오늘/.test(await textOf(page, '#modal-bal .bal-date-row')), '날짜는 "날짜: 오늘" 한 줄로 접혀 있다');
  await page.click('#btn-bal-date'); await page.waitForTimeout(60);
  ok(await visible(page, '#bal-date') && !(await visible(page, '#btn-bal-date')), '[바꾸기]를 누르면 날짜 칸이 나온다');
  await page.fill('#bal-date', DAY(-1)); await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  db = await stored(page); last = db.transactions[db.transactions.length - 1];
  ok(last.type === '충전' && last.amount === 30000 && last.date === DAY(-1) && last.memo === '잔액 맞춤', '저장: 충전 30,000원·고른 날짜 — ' + JSON.stringify(last));
  ok((await cardBal(page, '만리성')) === '100,000원', '카드 잔액 100,000원');
  // 0원으로 맞추기
  await openBal(page, '만리성');
  ok(!(await visible(page, '#bal-date')) && await page.evaluate(() => document.getElementById('bal-date').value) === TODAY, '다시 열면 날짜는 다시 오늘로 접혀 있다(앞에서 고른 어제가 남지 않는다)');
  await page.fill('#bal-input', '0'); await page.waitForTimeout(60);
  ok(/100,000원 → 0원 · 100,000원 사용/.test(await textOf(page, '#bal-result')), '0원으로도 맞출 수 있다');
  await page.click('#btn-bal-close');
  // 다시 읽어도(재시작) 같은 잔액 — 저장 형식이 예전 판과 통한다
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok((await cardBal(page, '만리성')) === '100,000원', '다시 열어도 잔액이 같다(읽지 못한 기록 없음)');
  ok(!(await visible(page, '#banner-rescue')), '읽지 못한 기록 알림이 뜨지 않는다');
  await ctx.close();
});

/* ================= ③ 후보 금액 ================= */
await section('③-가 자주 + 최근 — 밥값이 오르면 새 값이 앞으로', async () => {
  const ctx = await newCtx();
  // 9,000원을 두 달 전에 여러 번, 10,000원을 최근 세 번
  const t = [tx('s0', '충전', 300000, DAY(-120))];
  for (const d of [-100, -95, -90, -85, -80, -75]) t.push(tx('s0', '사용', 9000, DAY(d)));
  for (const d of [-9, -5, -2]) t.push(tx('s0', '사용', 10000, DAY(d)));
  t.push(tx('s0', '사용', 55000, DAY(-70)));     // 회식 한 번 — 두 달 넘게 지남
  const page = await openApp(ctx, D([st('s0', '만리성')], t));
  await openBal(page, '만리성');
  const c = await cands(page);
  const bal = 300000 - 54000 - 30000 - 55000;
  ok(c.length >= 2 && c.length <= 3, '후보는 셋까지 — ' + JSON.stringify(c));
  ok(c.filter(x => x.primary).length === 1 && c.find(x => x.primary).use === 10000, '진한 버튼은 하나, 최근에 쓴 10,000원이 가장 유력');
  ok(c.some(x => x.use === 9000), '예전에 자주 쓴 9,000원도 후보로 남아 있다');
  ok(!c.some(x => x.use === 55000), '한 번뿐이고 오래된 55,000원(회식)은 후보에서 빠진다');
  ok(JSON.stringify(c.map(x => x.use)) === JSON.stringify(c.map(x => x.use).slice().sort((a, b) => a - b)), '자리는 금액 순(작은 것부터)');
  const p = c.find(x => x.primary);
  ok(p.t === (bal - 10000).toLocaleString('ko-KR') + '원 (10,000원 사용)', '버튼 글자 = "남는 잔액 (쓴 금액 사용)" — ' + p.t);
  await ctx.close();
});

await section('③-나 후보를 눌러도 바로 저장하지 않는다 → 보여 준 뒤 [저장]', async () => {
  const ctx = await newCtx();
  const t = [tx('s0', '충전', 90000, DAY(-30))];
  for (const d of [-12, -8, -5, -1]) t.push(tx('s0', '사용', 9000, DAY(d)));
  const page = await openApp(ctx, D([st('s0', '만리성')], t));
  const before = await storedRaw(page);
  await openBal(page, '만리성');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id) !== 'bal-input', '후보가 있으면 입력 칸에 초점을 주지 않는다(키보드가 후보를 가리지 않게)');
  await page.click('#bal-cands button[data-use="9000"]'); await page.waitForTimeout(80);
  ok((await storedRaw(page)) === before && await modalOpen(page), '후보를 눌러도 저장되지 않고 창이 그대로다');
  ok(await page.evaluate(() => document.getElementById('bal-input').value) === '45,000', '칸에 남는 잔액 45,000이 채워진다');
  ok(/내 기록 54,000원 → 45,000원 · 9,000원 사용으로 적어요/.test(await textOf(page, '#bal-result')) && await visible(page, '#btn-bal-save'), '무엇을 적는지 보여 주고 [저장]이 나온다');
  await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  const db = await stored(page); const last = db.transactions[db.transactions.length - 1];
  ok(last.type === '사용' && last.amount === 9000 && last.memo === '잔액 맞춤', '[저장] → 사용 9,000원 한 줄 — ' + JSON.stringify(last));
  await ctx.close();
});

await section('③-다 밀린 기록 — 내가 가던 요일만 세어 "몇 번"을 어림한다', async () => {
  // 평일마다 가던 사람: 마지막 기록이 평일 3일 전 → 3번
  const offs = weekdaysBack(12, 0);                 // offs[0] = 오늘(또는 가장 가까운 평일)
  const todayIsWeekday = offs[0] === 0;
  const lastIdx = todayIsWeekday ? 3 : 2;           // 오늘이 평일이면 [0,1,2] 세 번이 밀림, 주말이면 offs[0],offs[1] 두 번
  const used = offs.slice(lastIdx);                 // 그보다 앞선 평일들에 기록
  const expectK = lastIdx;
  const t = [tx('s0', '충전', 300000, DAY(-60))];
  for (const o of used) t.push(tx('s0', '사용', 9000, DAY(o)));
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], t));
  const bal = 300000 - 9000 * used.length;
  await openBal(page, '만리성');
  let c = await cands(page);
  const multi = c.find(x => x.use === 9000 * expectK);
  ok(!!multi && !multi.primary, '밀린 ' + expectK + '번 치 후보가 있다(진한 버튼은 아님) — ' + JSON.stringify(c));
  ok(!!multi && multi.t === (bal - 9000 * expectK).toLocaleString('ko-KR') + '원 (9,000원 × ' + expectK + '번)', '버튼 글자 = "남는 잔액 (9,000원 × N번)" — ' + (multi && multi.t));
  ok(c.find(x => x.primary).use === 9000, '진한 버튼은 한 번 치(9,000원)');
  await page.click('#bal-cands button[data-use="' + (9000 * expectK) + '"]'); await page.waitForTimeout(80);
  ok(new RegExp('9,000원 × ' + expectK + '번\\(' + (9000 * expectK).toLocaleString('ko-KR') + '원\\) 사용으로 적어요').test(await textOf(page, '#bal-result')), '확인 줄에 "9,000원 × N번(합계)" — ' + await textOf(page, '#bal-result'));
  await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  let db = await stored(page); let last = db.transactions[db.transactions.length - 1];
  ok(last.amount === 9000 * expectK && last.memo === '잔액 맞춤 · 9,000원 × ' + expectK + '번', '저장 메모에 "9,000원 × N번" — ' + JSON.stringify(last));
  // 방금 적었으니 밀린 것이 없다 + 여러 번 치로 적은 큰 금액을 밥값으로 배우지 않는다
  await openBal(page, '만리성');
  c = await cands(page);
  ok(!c.some(x => /×/.test(x.t)), '방금 맞췄으면 "× N번" 후보가 없다 — ' + JSON.stringify(c));
  ok(!c.some(x => x.use === 9000 * expectK), '여러 번 치로 적은 ' + (9000 * expectK).toLocaleString('ko-KR') + '원은 밥값 후보가 되지 않는다');
  ok(c.find(x => x.primary).use === 9000, '여전히 9,000원이 가장 유력');
  await page.click('#btn-bal-close');
  // 후보를 누른 뒤 숫자를 고치면 "× N번"을 붙이지 않는다
  await ctx.close();
  // 다닌 날이 적으면(3일) 짐작하지 않는다
  const ctx2 = await newCtx();
  const p2 = await openApp(ctx2, D([st('s0', '만리성')], [tx('s0', '충전', 90000, DAY(-40)), tx('s0', '사용', 9000, DAY(-20)), tx('s0', '사용', 9000, DAY(-19)), tx('s0', '사용', 9000, DAY(-18))]));
  await openBal(p2, '만리성');
  ok(!(await cands(p2)).some(x => /×/.test(x.t)), '다닌 날이 사흘뿐이면 "× N번"을 짐작하지 않는다 — ' + JSON.stringify(await cands(p2)));
  await ctx2.close();
  // 너무 오래 비었으면(여섯 번 넘게) 짐작하지 않는다
  const ctx3 = await newCtx();
  const t3 = [tx('s0', '충전', 300000, DAY(-90))];
  for (let d = -40; d <= -31; d++) t3.push(tx('s0', '사용', 9000, DAY(d)));     // 열흘 내리 다니고 한 달 비움
  const p3 = await openApp(ctx3, D([st('s0', '만리성')], t3));
  await openBal(p3, '만리성');
  ok(!(await cands(p3)).some(x => /×/.test(x.t)), '한 달 비웠으면 "× N번"을 짐작하지 않는다 — ' + JSON.stringify(await cands(p3)));
  await ctx3.close();
});

await section('③-라 후보를 누른 뒤 숫자를 고치면 고친 값 그대로("× N번" 없음) · 고쳐 쓴 금액을 배운다', async () => {
  const ctx = await newCtx();
  const t = [tx('s0', '충전', 200000, DAY(-30))];
  for (const d of [-12, -8, -5, -1]) t.push(tx('s0', '사용', 9000, DAY(d)));
  const page = await openApp(ctx, D([st('s0', '만리성')], t));
  await openBal(page, '만리성');
  await page.click('#bal-cands button[data-use="9000"]');
  await page.fill('#bal-input', '151,500'); await page.waitForTimeout(60);     // 164,000 → 151,500 = 12,500원
  ok(/164,000원 → 151,500원 · 12,500원 사용으로 적어요/.test(await textOf(page, '#bal-result')), '고친 값으로 다시 계산한다 — ' + await textOf(page, '#bal-result'));
  await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  const db = await stored(page); const last = db.transactions[db.transactions.length - 1];
  ok(last.amount === 12500 && last.memo === '잔액 맞춤', '저장: 12,500원·메모 "잔액 맞춤" — ' + JSON.stringify(last));
  await openBal(page, '만리성');
  const c = await cands(page);
  ok(c.some(x => x.use === 12500), '직접 적어 저장한 12,500원이 다음부터 후보에 들어온다 — ' + JSON.stringify(c));
  ok(c.find(x => x.primary).use === 9000, '그래도 가장 유력한 것은 자주 쓴 9,000원');
  await ctx.close();
});

await section('③-마 처음 간 가게 — 다른 가게에서 쓴 금액, 그것도 없으면 9,000원 단위 · 잔액보다 큰 후보 없음', async () => {
  const ctx = await newCtx();
  const t = [tx('s0', '충전', 100000, DAY(-30)), tx('s1', '충전', 50000, DAY(-3))];
  for (const d of [-12, -8, -5, -1]) t.push(tx('s0', '사용', 11000, DAY(d)));
  const page = await openApp(ctx, D([st('s0', '만리성'), st('s1', '새가게')], t));
  await openBal(page, '새가게');
  let c = await cands(page);
  ok(c.length >= 1 && c[0].use === 11000 && c.find(x => x.primary).use === 11000, '사용 기록이 없는 가게: 다른 가게에서 자주 쓴 11,000원 — ' + JSON.stringify(c));
  ok(!c.some(x => /×/.test(x.t)), '다른 가게 금액으로는 "× N번"을 짐작하지 않는다');
  await ctx.close();
  const ctx2 = await newCtx();
  const p2 = await openApp(ctx2, D([st('s0', '만리성')], [tx('s0', '충전', 50000, DAY(-3))]));
  await openBal(p2, '만리성');
  c = await cands(p2);
  ok(JSON.stringify(c.map(x => x.use)) === '[9000,18000]' && !c.some(x => x.primary), '사용 기록이 아예 없으면 9,000원·18,000원(짐작이라 진한 버튼 없음) — ' + JSON.stringify(c));
  await ctx2.close();
  const ctx3 = await newCtx();
  const t3 = [tx('s0', '충전', 46000, DAY(-30))];
  for (const d of [-12, -8, -5, -1]) t3.push(tx('s0', '사용', 9000, DAY(d)));
  t3.push(tx('s0', '사용', 12000, DAY(-2)), tx('s0', '사용', 12000, DAY(-3)));   // 잔액 46,000 − 36,000 − 24,000 = −14,000 → 0 이하
  const p3 = await openApp(ctx3, D([st('s0', '만리성')], [tx('s0', '충전', 10000, DAY(-30)), tx('s0', '사용', 4000, DAY(-9)), tx('s0', '사용', 4000, DAY(-8)), tx('s0', '충전', 60000, DAY(-7)),
    tx('s0', '사용', 9000, DAY(-6)), tx('s0', '사용', 9000, DAY(-5)), tx('s0', '사용', 9000, DAY(-4)), tx('s0', '사용', 9000, DAY(-3)), tx('s0', '사용', 9000, DAY(-2)), tx('s0', '사용', 9000, DAY(-1))]));
  // 잔액 = 70,000 − 8,000 − 54,000 = 8,000원 → 9,000원 후보는 낼 수 없다
  await openBal(p3, '만리성');
  c = await cands(p3);
  ok(c.every(x => x.use <= 8000), '잔액(8,000원)보다 큰 금액은 후보로 내지 않는다 — ' + JSON.stringify(c));
  await p3.click('#btn-bal-close');
  await ctx3.close();
  // 잔액이 0원 이하면 후보가 없다(직접 적기만)
  const ctx4 = await newCtx();
  const p4 = await openApp(ctx4, D([st('s0', '만리성')], [tx('s0', '충전', 9000, DAY(-3)), tx('s0', '사용', 9000, DAY(-1))]));
  await openBal(p4, '만리성');
  ok((await cands(p4)).length === 0 && !(await visible(p4, '#bal-cands-wrap')), '잔액이 0원이면 후보 줄이 없다');
  await ctx4.close();
});

/* ================= ③-바 다른 눈으로 본 뒤 고친 것 ================= */
await section('③-바 안내 글은 사실대로 · 작은 맞춤 금액은 배우지 않는다 · 진한 버튼 · 손으로 적은 메모 · 전각 숫자 · 1억 원', async () => {
  const label = page => textOf(page, '#bal-cands-wrap .bal-cands-label');
  // 안내 글 세 가지
  let ctx = await newCtx();
  let page = await openApp(ctx, D([st('s0', '만리성')], [tx('s0', '충전', 72000, DAY(-3))]));
  await openBal(page, '만리성');
  ok(/^9,000원 단위로 계산했어요/.test(await label(page)) && !/자주 쓴/.test(await label(page)), '배운 금액이 없으면 "9,000원 단위로 계산했어요"("자주 쓴 금액"이라고 하지 않는다) — ' + await label(page));
  await ctx.close();
  ctx = await newCtx();
  const tA = [tx('s0', '충전', 100000, DAY(-30)), tx('s1', '충전', 50000, DAY(-3))];
  for (const d of [-12, -8, -5, -1]) tA.push(tx('s0', '사용', 11000, DAY(d)));
  page = await openApp(ctx, D([st('s0', '만리성'), st('s1', '새가게')], tA));
  await openBal(page, '새가게');
  ok(/^다른 음식점에서 자주 쓴 금액으로 계산했어요/.test(await label(page)), '다른 가게 금액이면 그렇게 말한다 — ' + await label(page));
  await page.click('#btn-bal-close');
  await openBal(page, '만리성');
  ok(/^자주 쓴 금액으로 계산했어요/.test(await label(page)), '그 가게 기록으로 계산했으면 "자주 쓴 금액으로 계산했어요"');
  ok(await page.evaluate(() => [...document.querySelectorAll('.store-card .bal-fix')].every(b => (b.getAttribute('aria-label') || '').endsWith(b.textContent) && b.getAttribute('aria-label').length > b.textContent.length)), '카드 버튼의 읽는 이름에 가게 이름이 붙는다');
  await ctx.close();
  // 몇백 원을 바로잡은 맞춤 기록은 후보로 배우지 않는다 / 큰 맞춤(밥값의 배수 아님)은 3,000원 이상이라 배운다
  ctx = await newCtx();
  const tB = [tx('s0', '충전', 200000, DAY(-30)), tx('s0', '사용', 9000, DAY(-6)), tx('s0', '사용', 9000, DAY(-3)), tx('s0', '사용', 10, DAY(-1), '잔액 맞춤'), tx('s0', '사용', 500, DAY(-1), '잔액 맞춤')];
  page = await openApp(ctx, D([st('s0', '만리성')], tB));
  await openBal(page, '만리성');
  let c = await cands(page);
  ok(!c.some(x => x.use === 10 || x.use === 500) && c.find(x => x.primary).use === 9000, '10원·500원을 맞춘 기록은 후보가 되지 않는다 — ' + JSON.stringify(c));
  await ctx.close();
  // 1순위 금액이 잔액보다 크면 남은 후보 중 가장 유력한 것이 진한 버튼
  ctx = await newCtx();
  const tC = [tx('s0', '충전', 59000, DAY(-60))];
  for (const d of [-20, -18, -16, -14, -12, -10]) tC.push(tx('s0', '사용', 9000, DAY(d)));   // 5,000원 남음
  page = await openApp(ctx, D([st('s0', '만리성')], tC));
  await page.evaluate(() => 0);
  const dbC = D([st('s0', '만리성')], tC.concat([tx('s0', '충전', 8000, DAY(-9)), tx('s0', '사용', 4000, DAY(-2)), tx('s0', '사용', 4000, DAY(-1))]));   // 잔액 5,000원, 9,000원이 1순위지만 못 낸다
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(dbC)]);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  await openBal(page, '만리성');
  c = await cands(page);
  ok(c.length >= 1 && c.every(x => x.use <= 5000) && c.filter(x => x.primary).length === 1 && c.find(x => x.primary).use === 4000, '1순위(9,000원)가 잔액보다 크면 그다음 것(4,000원)이 진한 버튼 — ' + JSON.stringify(c));
  await ctx.close();
  // 사용자가 손으로 적은 메모의 "× N번"은 읽지 않는다
  ctx = await newCtx();
  const tD = [tx('s0', '충전', 300000, DAY(-30)), tx('s0', '사용', 30000, DAY(-4), '회식 5,000원 × 6번')];
  for (const d of [-12, -8, -5, -1]) tD.push(tx('s0', '사용', 9000, DAY(d)));
  page = await openApp(ctx, D([st('s0', '만리성')], tD));
  await openBal(page, '만리성');
  c = await cands(page);
  ok(c.find(x => x.primary).use === 9000 && !c.some(x => x.use === 5000), '손으로 적은 메모 "회식 5,000원 × 6번"에서 5,000원을 배우지 않는다 — ' + JSON.stringify(c));
  // 전각 숫자도 읽는다
  await page.fill('#bal-input', '２００，０００'); await page.waitForTimeout(60);
  ok(/→ 200,000원 · /.test(await textOf(page, '#bal-result')) && await visible(page, '#btn-bal-save'), '전각 숫자(２００，０００)도 읽는다 — ' + await textOf(page, '#bal-result'));
  await ctx.close();
  // 차이가 1억 원을 넘으면 [저장]을 두지 않고 미리 말한다
  ctx = await newCtx();
  page = await openApp(ctx, D([st('s0', '만리성')], [tx('s0', '충전', 1000, DAY(-3)), tx('s0', '사용', 1000, DAY(-2))]));
  const neg = D([st('s0', '만리성')], [tx('s0', '충전', 100000000, DAY(-5)), tx('s0', '사용', 100000000, DAY(-4)), tx('s0', '사용', 99999999, DAY(-3))]);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(neg)]);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  await openBal(page, '만리성');
  await page.fill('#bal-input', '100000000'); await page.waitForTimeout(60);
  ok(/1억 원/.test(await textOf(page, '#bal-result')) && !(await visible(page, '#btn-bal-save')), '차이가 1억 원을 넘으면 미리 말하고 [저장]이 없다 — ' + await textOf(page, '#bal-result'));
  await ctx.close();
});

/* ================= ⑤ 기록이 없는 가게 ================= */
await section('⑤ [남은 선금 적기] — 지금 잔액부터 시작', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s1', '새가게')], []));
  await openBal(page, '새가게');
  ok(await textOf(page, '#bal-title') === '남은 선금 적기' && /지금 남아 있는 선금/.test(await textOf(page, '#bal-info')), '제목·안내 — ' + await textOf(page, '#bal-info'));
  ok(await textOf(page, '#bal-input-label') === '지금 남은 선금 (원)' && !(await visible(page, '#bal-cands-wrap')), '칸 이름 "지금 남은 선금"·후보 없음');
  await page.fill('#bal-input', '0'); await page.waitForTimeout(60);
  ok(!(await visible(page, '#btn-bal-save')), '0원이면 적을 것이 없다');
  await page.fill('#bal-input', '63000'); await page.waitForTimeout(60);
  ok(/처음 잔액 63,000원으로 기록을 시작해요/.test(await textOf(page, '#bal-result')), '확인 줄 — ' + await textOf(page, '#bal-result'));
  await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  const db = await stored(page);
  ok(db.transactions.length === 1 && db.transactions[0].type === '충전' && db.transactions[0].amount === 63000 && db.transactions[0].memo === '처음 잔액', '저장: 충전 63,000원·메모 "처음 잔액" — ' + JSON.stringify(db.transactions[0]));
  ok((await cardBal(page, '새가게')) === '63,000원', '카드 잔액 63,000원');
  ok(await page.evaluate(() => document.querySelector('.store-card .bal-fix').textContent) === '잔액 맞추기', '이제 버튼 이름이 [잔액 맞추기]');
  ok(await page.evaluate(() => document.getElementById('home-total').textContent) === '63,000원', '전체 남은 선금 63,000원');
  await ctx.close();
});

/* ================= ⑥ 형식 불변 · 다른 화면과의 관계 ================= */
await section('⑥ 백업 파일·사용이력·다른 창', async () => {
  const ctx = await newCtx();
  const t = [tx('s0', '충전', 90000, DAY(-30))];
  for (const d of [-12, -8, -5, -1]) t.push(tx('s0', '사용', 9000, DAY(d)));
  const page = await openApp(ctx, D([st('s0', '만리성')], t));
  await openBal(page, '만리성');
  await page.click('#bal-cands button[data-use="9000"]'); await page.click('#btn-bal-save'); await page.waitForTimeout(150);
  await page.evaluate(() => showScreen('screen-manage'));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#btn-backup')]);
  const text = dl ? readFileSync(await dl.path(), 'utf8') : '';
  const bk = text ? JSON.parse(text) : null;
  ok(!!bk && JSON.stringify(Object.keys(bk).sort()) === JSON.stringify(['settings', 'stores', 'transactions']) && bk.transactions.length === 6, '백업 파일 형식은 예전 그대로이고 맞춘 기록이 들어 있다');
  ok(!!bk && bk.transactions.every(x => ['충전', '사용'].includes(x.type) && ['버튼', '자연어'].includes(x.inputMethod)), '기록의 종류·입력 방법 값은 예전 허용값뿐');
  // 사용이력에서 고칠 수 있다(보통 기록과 같다)
  await page.click('#btn-toggle-history'); await page.waitForTimeout(100);
  ok(/잔액 맞춤/.test(await textOf(page, '#history-list')), '사용이력에 메모 "잔액 맞춤"과 함께 보인다');
  // 창이 열려 있을 때 다른 창에서 장부가 바뀌면 닫는다(낡은 "내 기록" 금액으로 저장하지 않게)
  await page.evaluate(() => showScreen('screen-home'));
  await openBal(page, '만리성');
  const page2 = await ctx.newPage(); await page2.goto(base, { waitUntil: 'domcontentloaded' }); await page2.waitForTimeout(150);
  await page2.evaluate(n => { const c = [...document.querySelectorAll('.store-card')].find(x => x.querySelector('.s-name-text').textContent === n); c.querySelector('.bal-fix').click(); }, '만리성');
  await page2.fill('#bal-input', '10000'); await page2.click('#btn-bal-save'); await page2.waitForTimeout(250);
  ok(!(await modalOpen(page)), '다른 창에서 기록이 바뀌면 열려 있던 잔액 맞추기 창을 닫는다');
  ok((await cardBal(page, '만리성')) === '10,000원', '이 창의 카드 잔액도 새 값(10,000원)');
  await page2.close();
  await ctx.close();
});

/* ================= ⑦ 폰 폭 ================= */
await section('⑦ 폰 폭에서 넘침 없음 — 카드·창', async () => {
  for (const vp of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 412, height: 915 }]) {
    const w = '[' + vp.width + 'px] ';
    const ctx = await newCtx(vp);
    const t = [tx('s0', '충전', 12345000, DAY(-60))];
    for (const d of [-12, -8, -5, -1]) t.push(tx('s0', '사용', 9000, DAY(d)));
    for (const d of [-13, -9, -6]) t.push(tx('s0', '사용', 12000, DAY(d)));
    for (const d of [-14, -10]) t.push(tx('s0', '사용', 15000, DAY(d)));
    const page = await openApp(ctx, D([st('s0', '이름이아주아주긴음식점이름의예시식당본점', '구의동')], t));
    const card = await page.evaluate(() => { const c = document.querySelector('.store-card'); const b = c.querySelector('.bal-fix').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth, inCard: b.right <= r.right && b.left >= r.left, h: b.height }; });
    ok(!card.over && card.inCard && card.h >= 40, w + '카드: 가로 넘침 없음·버튼이 카드 안·높이 40px 이상 — ' + JSON.stringify(card));
    await page.click('.store-card .bal-fix'); await page.waitForTimeout(120);
    const m = await page.evaluate(() => {
      const mod = document.querySelector('#modal-bal .modal'); const r = mod.getBoundingClientRect();
      const btns = [...document.querySelectorAll('#bal-cands button')].map(b => { const x = b.getBoundingClientRect(); return { l: x.left, r: x.right, h: x.height, clip: b.scrollWidth > b.clientWidth + 1 }; });
      return { n: btns.length, left: r.left, right: r.right, vw: document.documentElement.clientWidth, btns, over: document.documentElement.scrollWidth > document.documentElement.clientWidth, scroll: mod.scrollHeight > mod.clientHeight + 1, canScroll: getComputedStyle(mod).overflowY };
    });
    ok(m.n === 3, w + '후보 셋 — ' + m.n);
    ok(m.left >= 0 && m.right <= m.vw && !m.over, w + '창이 화면 안(가로)');
    ok(m.btns.every(b => b.l >= m.left && b.r <= m.right && b.h >= 44 && !b.clip), w + '후보 버튼이 창 안·높이 44px 이상·글자 잘림 없음 — ' + JSON.stringify(m.btns));
    await page.click('#bal-cands button'); await page.waitForTimeout(80);
    const sv = await page.evaluate(() => { const mod = document.querySelector('#modal-bal .modal'); const b = document.getElementById('btn-bal-save'); const x = b.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, vh: window.innerHeight, shown: b.offsetParent !== null, reach: mod.scrollHeight <= mod.clientHeight + 1 || /auto|scroll/.test(getComputedStyle(mod).overflowY) }; });
    ok(sv.shown && sv.bottom <= sv.vh + 0.5 && sv.top >= 0 && sv.reach, w + '후보를 누르면 [저장]이 스크롤 없이 화면 안에 보인다 — ' + JSON.stringify(sv));
    await ctx.close();
  }
});

ok(dialogs === 0, '기기 기본 팝업(confirm/prompt/alert)은 한 번도 뜨지 않는다');
ok(pageErrors.length === 0, '페이지 예외 없음' + (pageErrors.length ? ' — ' + pageErrors.slice(0, 3).join(' | ') : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
if (fails.length) console.log('실패 목록:\n - ' + fails.join('\n - '));
process.exit(fail ? 1 : 0);
