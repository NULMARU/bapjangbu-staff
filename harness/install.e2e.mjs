// 실행: node harness/install.e2e.mjs            (이 리포의 index.html)
//       STAFF_ROOT=<폴더> node harness/install.e2e.mjs   (다른 사본 — 수정 전 코드에서 실패하는지 확인용)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// 홈 화면에 추가 안내(사용자 결정 2026-12-23):
//   ① 판별 함수 installEnv(순수) ② 설치된 앱·PC는 화면 변화 0 ③ 아이폰 사파리: 처음 설정 앞에 안내가 먼저, 글씨로 지나가기(이번 실행 동안만 — 다시 열면 또)
//   ④ 아이폰의 다른 브라우저·앱 안 브라우저(카카오톡): 밖으로 나가는 방법 + [주소 복사] ⑤ 안드로이드 크롬: 버튼 한 줄 + [그만 보기](기기에 기억), 설치 창은 버튼을 누를 때 한 번
//   ⑥ 설정을 마친 뒤 홈의 안내 줄·[방법 보기](기록이 있으면 백업 → 추가 → 복원 순서) ⑦ 전체 초기화는 보조 키까지 지우고 안내가 다시 선다 ⑧ 폰 폭.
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
const browser = await chromium.launch();

const UA = {
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1',
  kakaoAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.86 Mobile Safari/537.36;KAKAOTALK 2411020 (INAPP)',
  kakaoIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 11.1.2',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
};
const pageErrors = [];
let dialogs = 0;
async function makeCtx({ ua, standalone = false, navStandalone = false, mtp = null, w = 390, h = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', ...(ua ? { userAgent: ua } : {}), acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/$/, '') }).catch(() => {});
  await ctx.addInitScript(({ standalone, navStandalone, mtp }) => {
    window.__promptCalls = 0;
    if (standalone) {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = q => /display-mode:\s*standalone/.test(String(q)) ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } } : orig(q);
    }
    if (navStandalone) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
    if (mtp != null) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => mtp, configurable: true });
    window.__fireInstallPrompt = () => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => { window.__promptCalls += 1; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: window.__installOutcome || 'accepted', platform: 'web' });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
  }, { standalone, navStandalone, mtp });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('**/storeidx/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/zipmap/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' }));
  return ctx;
}
async function openApp(ctx, data) {
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  if (data) {
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(data)]);
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await page.waitForTimeout(150);
  return page;
}
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().height > 0); }, sel);
const textOf = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.trim() : ''; }, sel);
const htmlOf = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerHTML : null; }, sel);
const screenId = page => page.evaluate(() => document.querySelector('.screen.active').id);
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const lsKeys = page => page.evaluate(() => Object.keys(localStorage).sort());
async function section(name, fn) {
  console.log('\n── ' + name);
  try { await fn(); } catch (e) { ok(false, name + ' — 예외: ' + String(e.message || e).split('\n')[0]); }
}
const D = (stores = [], transactions = []) => ({ settings: { region: '서울 광진구' }, stores, transactions });
const ONE = D([{ id: 's0', name: '만리성', dong: '', source: '자유입력', createdAt: '2026-12-01' }], [{ id: 't0', storeId: 's0', type: '충전', amount: 27000, date: '2026-12-01', memo: '', inputMethod: '버튼' }]);

/* ================= ① 판별 함수 ================= */
await section('① installEnv — UA·설치 여부로 가르기', async () => {
  const ctx = await makeCtx();
  const page = await openApp(ctx);
  const cases = [
    [{ ua: UA.androidChrome }, 'android-chrome'], [{ ua: UA.samsung }, 'android-other'],
    [{ ua: UA.iphoneSafari }, 'ios-safari'], [{ ua: UA.ipadMac, maxTouchPoints: 5 }, 'ios-safari'], [{ ua: UA.macSafari, maxTouchPoints: 0 }, 'desktop'],
    [{ ua: UA.iphoneChrome }, 'ios-other'], [{ ua: UA.kakaoAndroid }, 'inapp'], [{ ua: UA.kakaoIos }, 'inapp'], [{ ua: UA.winChrome }, 'desktop'],
    [{ ua: UA.androidChrome, standalone: true }, 'installed'], [{ ua: UA.iphoneSafari, navStandalone: true }, 'installed']
  ];
  for (const [arg, want] of cases) {
    const got = await page.evaluate(a => installEnv(a), arg);
    ok(got === want, `installEnv(${Object.keys(arg).filter(k => k !== 'ua').join(',') || 'ua'} · ${arg.ua.slice(0, 48)}…) = ${want} — 지금: ${got}`);
  }
  await ctx.close();
});

/* ================= ② 설치된 앱 · PC — 화면 변화 0 ================= */
await section('② 설치된 앱·PC에서는 아무것도 그리지 않는다', async () => {
  for (const [tag, opt] of [['PC 크롬', { ua: UA.winChrome, w: 1280, h: 800 }], ['PC 사파리', { ua: UA.macSafari, mtp: 0, w: 1280, h: 800 }], ['설치된 앱(안드로이드)', { ua: UA.androidChrome, standalone: true }], ['설치된 앱(아이폰 홈 화면)', { ua: UA.iphoneSafari, navStandalone: true }]]) {
    const ctx = await makeCtx(opt);
    const page = await openApp(ctx);
    ok(await screenId(page) === 'screen-setup' && (await htmlOf(page, '#setup-install')) === '' && await visible(page, '#btn-setup-done') && await visible(page, '#setup-region'), tag + ': 처음 화면에 안내가 없고 지역·[시작하기]가 바로 보인다');
    await page.click('#btn-setup-done'); await page.waitForTimeout(120);
    ok(await screenId(page) === 'screen-home' && (await htmlOf(page, '#home-install')) === '', tag + ': 홈에도 안내가 없다');
    ok(!/홈 화면에 추가/.test(await textOf(page, '#screen-home')), tag + ': 홈 글자에 "홈 화면에 추가"가 없다');
    ok(JSON.stringify(await lsKeys(page)) === JSON.stringify([KEY, KEY + '_terms']), tag + ': 저장 키는 원본 키와 약관 동의 판뿐(설치 안내가 남기는 키 없음) — ' + (await lsKeys(page)).join(','));
    await ctx.close();
  }
});

/* ================= ③ 아이폰 사파리 ================= */
await section('③ 아이폰 사파리 — 처음 설정 앞에 설치 안내가 먼저', async () => {
  const ctx = await makeCtx({ ua: UA.iphoneSafari, mtp: 5 });
  let page = await openApp(ctx);
  ok(await screenId(page) === 'screen-setup' && await visible(page, '#setup-install .install-gate'), '처음 화면에 설치 안내 상자가 보인다');
  ok(!(await visible(page, '#btn-setup-done')) && !(await visible(page, '#setup-region')), '안내를 지나기 전에는 지역·[시작하기]가 보이지 않는다');
  const t = await textOf(page, '#setup-install');
  ok(/먼저 홈 화면에 추가해 주세요/.test(t) && /화면 아래의 공유 버튼/.test(t) && /\[홈 화면에 추가\]/.test(t) && /‘밥장부 개인용’ 아이콘/.test(t), '순서: 아래 공유 버튼 → [홈 화면에 추가] → ‘밥장부 개인용’ 아이콘 — ' + t.replace(/\n+/g, ' / ').slice(0, 160));
  ok(/아이콘으로 연 앱에 보이지 않고, 오래 열지 않으면 지워질 수 있어요/.test(t), '이유: 기록이 보이지 않거나 지워질 수 있다');
  ok(!/PWA|standalone|localStorage|브라우저 저장소|ITP/i.test(t), '개발 용어 없음');
  ok(await visible(page, '#home-note') === false && await visible(page, '#setup-note'), '핵심 안내(개인 기록) 두 줄은 그대로 보인다');
  ok((await textOf(page, '#setup-install .install-skip')) === '설치 없이 사파리에서 쓸게요', '지나가는 글씨: "설치 없이 사파리에서 쓸게요"');
  await page.click('#setup-install .install-skip'); await page.waitForTimeout(100);
  ok((await htmlOf(page, '#setup-install')) === '' && await visible(page, '#btn-setup-done') && await visible(page, '#setup-region'), '지나가면 안내가 사라지고 지역·[시작하기]가 나온다');
  ok(JSON.stringify(await lsKeys(page)) === '[]', '지나간 것을 기기에 남기지 않는다(저장 키 없음)');
  // 설정을 마치기 전에 다시 열면 또 안내가 먼저
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok(await visible(page, '#setup-install .install-gate') && !(await visible(page, '#btn-setup-done')), '설정 전에 다시 열면 안내가 또 먼저 나온다');
  await page.click('#setup-install .install-skip'); await page.click('#btn-setup-done'); await page.waitForTimeout(150);
  // 홈: 안내 줄
  ok(await screenId(page) === 'screen-home' && await visible(page, '#home-install .install-home'), '설정을 마치면 홈에 안내 줄이 보인다');
  ok(/홈 화면에 추가해서 써 주세요/.test(await textOf(page, '#home-install')), '안내 줄 제목');
  const order = await page.evaluate(() => { const a = document.getElementById('home-install').getBoundingClientRect(), b = document.getElementById('home-stores').getBoundingClientRect(), n = document.getElementById('home-note').getBoundingClientRect(); return a.top > n.top && a.bottom <= b.top; });
  ok(order, '안내 줄은 핵심 안내 아래·내 음식점 위');
  // [방법 보기] — 기록이 없을 때는 순서만
  await page.click('#home-install [data-install="how"]'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getElementById('modal-install').classList.contains('show')), '[방법 보기] → 창이 열린다');
  let m = await textOf(page, '#install-modal-body');
  ok(/공유 버튼/.test(m) && !/이미 적은 기록이 있어요/.test(m), '기록이 없으면 추가하는 순서만 보인다');
  await page.click('#btn-install-close'); await page.waitForTimeout(80);
  // [닫기] — 이번 실행 동안만
  await page.click('#home-install [data-install="hide"]'); await page.waitForTimeout(80);
  ok((await htmlOf(page, '#home-install')) === '', '[닫기] → 안내 줄이 사라진다');
  await page.evaluate(() => { showScreen('screen-manage'); showScreen('screen-home'); }); await page.waitForTimeout(80);
  ok((await htmlOf(page, '#home-install')) === '', '화면을 오가도 이번 실행 동안은 다시 뜨지 않는다');
  ok(JSON.stringify(await lsKeys(page)) === JSON.stringify([KEY, KEY + '_terms']), '닫은 것을 기기에 남기지 않는다 — ' + (await lsKeys(page)).join(','));
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok(await visible(page, '#home-install .install-home'), '다시 열면 안내 줄이 또 보인다(기록을 잃을 수 있는 자리라 기억하지 않는다)');
  await ctx.close();
  // 기록이 있는 채로 [방법 보기] → 백업 → 추가 → 복원 순서
  const ctx2 = await makeCtx({ ua: UA.iphoneSafari, mtp: 5 });
  page = await openApp(ctx2, ONE);
  ok(await screenId(page) === 'screen-home' && await visible(page, '#home-install .install-home'), '이미 쓰던 사파리 탭: 홈에 안내 줄');
  await page.click('#home-install [data-install="how"]'); await page.waitForTimeout(100);
  m = await textOf(page, '#install-modal-body');
  ok(/이미 적은 기록이 있어요/.test(m) && m.indexOf('백업(내보내기)') < m.indexOf('공유 버튼') && /복원\(가져오기\)/.test(m), '기록이 있으면 "백업 → 홈 화면에 추가 → 복원" 순서를 먼저 알려 준다');
  await page.click('#btn-install-close');
  await ctx2.close();
  // 아이패드(데스크톱 UA + 터치) — 공유 버튼은 위
  const ctx3 = await makeCtx({ ua: UA.ipadMac, mtp: 5, w: 820, h: 1180 });
  page = await openApp(ctx3);
  ok(/화면 위의 공유 버튼/.test(await textOf(page, '#setup-install')), '아이패드: "화면 위의 공유 버튼"');
  await ctx3.close();
});

/* ================= ④ 아이폰의 다른 브라우저 · 앱 안 브라우저 ================= */
await section('④ 아이폰 크롬·카카오톡 — 밖으로 나가는 방법 + [주소 복사]', async () => {
  for (const [tag, opt, skip, need] of [
    ['아이폰 크롬', { ua: UA.iphoneChrome, mtp: 5 }, '이 브라우저에서 그냥 쓸게요', /사파리/],
    ['카카오톡(아이폰)', { ua: UA.kakaoIos, mtp: 5 }, '여기서 그냥 쓸게요', /\[사파리로 열기\]/],
    ['카카오톡(안드로이드)', { ua: UA.kakaoAndroid }, '여기서 그냥 쓸게요', /\[크롬으로 열기\]/]
  ]) {
    const ctx = await makeCtx(opt);
    const page = await openApp(ctx);
    const t = await textOf(page, '#setup-install');
    ok(await visible(page, '#setup-install .install-gate') && !(await visible(page, '#btn-setup-done')) && need.test(t), tag + ': 안내가 먼저, 밖으로 나가는 방법을 말한다 — ' + t.replace(/\n+/g, ' / ').slice(0, 120));
    ok((await textOf(page, '#install-url-text')) === base, tag + ': 이 앱 주소가 보인다 — ' + await textOf(page, '#install-url-text'));
    await page.click('#setup-install [data-install="copy"]'); await page.waitForTimeout(150);
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    ok(clip === base && /주소를 복사했어요/.test(await toastText(page)), tag + ': [주소 복사] → 클립보드에 주소·알림 — ' + await toastText(page));
    if (/안드로이드/.test(tag)) {
      const href = await page.evaluate(() => document.getElementById('install-chrome-link').getAttribute('href'));
      ok(/^intent:\/\/127\.0\.0\.1.*package=com\.android\.chrome/.test(href), tag + ': [크롬으로 열기]는 크롬으로 여는 진짜 링크 — ' + href.slice(0, 70));
    }
    ok((await textOf(page, '#setup-install .install-skip')) === skip, tag + ': 지나가는 글씨 "' + skip + '"');
    await page.click('#setup-install .install-skip'); await page.waitForTimeout(80);
    ok(await visible(page, '#btn-setup-done'), tag + ': 지나가면 [시작하기]가 나온다(막다른 길 없음)');
    await ctx.close();
  }
});

/* ================= ⑤ 안드로이드 ================= */
await section('⑤ 안드로이드 크롬 — 막지 않고 버튼 한 줄, [그만 보기]는 기억', async () => {
  const ctx = await makeCtx({ ua: UA.androidChrome });
  let page = await openApp(ctx);
  ok(await visible(page, '#setup-install .install-android') && await visible(page, '#btn-setup-done') && await visible(page, '#setup-region'), '처음 화면: 안내 한 줄 + 지역·[시작하기]가 함께 보인다(막지 않는다)');
  ok(/⋮/.test(await textOf(page, '#setup-install')) && !(await visible(page, '#setup-install [data-install="prompt"]')), '설치 창이 준비되기 전: ⋮ 메뉴 안내(누를 수 없는 버튼을 두지 않는다)');
  const prevented = await page.evaluate(() => window.__fireInstallPrompt()); await page.waitForTimeout(80);
  ok(prevented === true, '브라우저의 설치 신호를 붙잡는다(크롬의 작은 막대 대신 우리 버튼)');
  ok(await visible(page, '#setup-install [data-install="prompt"]') && (await page.evaluate(() => window.__promptCalls)) === 0, '준비되면 [홈 화면에 추가] 버튼이 생기고, 누르기 전에는 설치 창을 띄우지 않는다');
  await page.click('#btn-setup-done'); await page.waitForTimeout(120);
  ok(await visible(page, '#home-install [data-install="prompt"]'), '홈에도 [홈 화면에 추가] 버튼');
  await page.click('#home-install [data-install="prompt"]'); await page.waitForTimeout(150);
  ok((await page.evaluate(() => window.__promptCalls)) === 1 && /아이콘을 만들었어요/.test(await textOf(page, '#home-install')) && /아이콘을 만들었어요/.test(await toastText(page)), '누르면 설치 창 한 번 → "아이콘을 만들었어요"');
  ok(!(await visible(page, '#home-install [data-install="prompt"]')), '설치한 뒤에는 버튼이 없다');
  await ctx.close();
  // 거절하면 그대로(다시 누를 수 있게 ⋮ 안내로)
  const ctx2 = await makeCtx({ ua: UA.androidChrome });
  page = await openApp(ctx2, ONE);
  await page.evaluate(() => { window.__installOutcome = 'dismissed'; window.__fireInstallPrompt(); }); await page.waitForTimeout(80);
  await page.click('#home-install [data-install="prompt"]'); await page.waitForTimeout(150);
  ok(!/아이콘을 만들었어요/.test(await textOf(page, '#home-install')) && /⋮/.test(await textOf(page, '#home-install')), '설치 창에서 취소하면 "만들었어요"라고 하지 않고 ⋮ 메뉴 안내로');
  // [그만 보기] — 기기에 기억
  await page.click('#home-install [data-install="off"]'); await page.waitForTimeout(80);
  ok((await htmlOf(page, '#home-install')) === '' && (await page.evaluate(k => localStorage.getItem(k + '_install_off'), KEY)) === '1', '[그만 보기] → 안내가 사라지고 기기에 기억');
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok((await htmlOf(page, '#home-install')) === '', '다시 열어도 뜨지 않는다');
  const before = await page.evaluate(k => localStorage.getItem(k), KEY);
  ok(before === JSON.stringify(ONE), '안내를 누르고 닫아도 장부(원본 키)는 한 글자도 바뀌지 않는다');
  // 전체 초기화 → 보조 키까지 지우고 안내가 다시 선다
  await page.evaluate(() => showScreen('screen-manage'));
  await page.click('#btn-reset'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(200);
  ok(JSON.stringify(await lsKeys(page)) === '[]', '전체 초기화는 "그만 보기" 보조 키까지 지운다 — 남은 키: ' + (await lsKeys(page)).join(','));
  ok(await screenId(page) === 'screen-setup' && await visible(page, '#setup-install .install-android'), '초기화 뒤 처음 화면에 안내가 다시 보인다');
  await ctx2.close();
  // 삼성 인터넷 등
  const ctx3 = await makeCtx({ ua: UA.samsung });
  page = await openApp(ctx3);
  ok(/브라우저 메뉴에서 \[홈 화면에 추가\]/.test(await textOf(page, '#setup-install')) && await visible(page, '#btn-setup-done'), '삼성 인터넷: 브라우저 메뉴 안내, 막지 않는다');
  await ctx3.close();
});

/* ================= ⑦ 아이폰 — 전체 초기화 뒤 ================= */
await section('⑦ 아이폰 사파리 — 전체 초기화 뒤에도 설치 안내가 다시 먼저', async () => {
  const ctx = await makeCtx({ ua: UA.iphoneSafari, mtp: 5 });
  const page = await openApp(ctx, ONE);
  await page.evaluate(() => showScreen('screen-manage'));
  await page.click('#btn-reset'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(200);
  ok(await screenId(page) === 'screen-setup' && await visible(page, '#setup-install .install-gate') && !(await visible(page, '#btn-setup-done')), '초기화 뒤 처음 화면은 설치 안내가 먼저');
  await ctx.close();
});

/* ================= ⑧ 폰 폭 ================= */
await section('⑧ 폰 폭에서 넘침 없음', async () => {
  for (const [tag, opt] of [['아이폰 사파리', { ua: UA.iphoneSafari, mtp: 5 }], ['카카오톡(안드로이드)', { ua: UA.kakaoAndroid }], ['안드로이드 크롬', { ua: UA.androidChrome }]]) {
    for (const vp of [{ w: 360, h: 640 }, { w: 390, h: 844 }]) {
      const w = `${tag} [${vp.w}px] `;
      const ctx = await makeCtx({ ...opt, ...vp });
      const page = await openApp(ctx);
      const g = await page.evaluate(() => {
        const box = document.querySelector('#setup-install .install-box'); const r = box.getBoundingClientRect();
        const btns = [...box.querySelectorAll('button, a.btn')].map(b => { const x = b.getBoundingClientRect(); return { h: x.height, l: x.left, r: x.right }; });
        return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth, l: r.left, r: r.right, vw: document.documentElement.clientWidth, btns };
      });
      ok(!g.over && g.l >= 0 && g.r <= g.vw, w + '처음 화면: 가로 넘침 없음');
      ok(g.btns.every(b => b.h >= 40 && b.l >= g.l && b.r <= g.r), w + '버튼·글씨 버튼 높이 40px 이상·상자 안 — ' + JSON.stringify(g.btns.map(b => Math.round(b.h))));
      await ctx.close();
    }
  }
  const ctx = await makeCtx({ ua: UA.iphoneSafari, mtp: 5, w: 360, h: 640 });
  const page = await openApp(ctx, ONE);
  const h = await page.evaluate(() => ({ over: document.documentElement.scrollWidth > document.documentElement.clientWidth, btn: [...document.querySelectorAll('#home-install button')].map(b => b.getBoundingClientRect().height) }));
  ok(!h.over && h.btn.length === 2 && h.btn.every(x => x >= 40), '홈 안내 줄(360px): 넘침 없음·버튼 둘 — ' + JSON.stringify(h));
  await page.click('#home-install [data-install="how"]'); await page.waitForTimeout(120);
  const m = await page.evaluate(() => { const mod = document.querySelector('#modal-install .modal'); const c = document.getElementById('btn-install-close'); c.scrollIntoView({ block: 'nearest' }); const r = c.getBoundingClientRect(); return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth, bottom: r.bottom, vh: window.innerHeight, scrollable: /auto|scroll/.test(getComputedStyle(mod).overflowY) }; });
  ok(!m.over && m.bottom <= m.vh + 0.5 && m.scrollable, '방법 창(360×640, 기록 있음): [닫기]에 닿을 수 있다 — ' + JSON.stringify(m));
  await ctx.close();
});

ok(dialogs === 0, '기기 기본 팝업(confirm/prompt/alert)은 한 번도 뜨지 않는다');
ok(pageErrors.length === 0, '페이지 예외 없음' + (pageErrors.length ? ' — ' + pageErrors.slice(0, 3).join(' | ') : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
if (fails.length) console.log('실패 목록:\n - ' + fails.join('\n - '));
process.exit(fail ? 1 : 0);
