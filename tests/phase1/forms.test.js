// The two public forms in a real browser, with stand-ins for Supabase, Turnstile and Razorpay.
// Run: node tests/phase1/forms.test.js   (needs Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((q, r) => fs.readFile(path.join(root, new URL(q.url, 'http://x').pathname), (e, d) => {
  r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(d || ''); }));

const supabase = mode => `window.calls=[];window.supabase={createClient:()=>{const q=new Proxy(function(){},{get:(t,k)=>k==='then'?(r=>r({data:null,error:null})):q,apply:()=>q});
return {auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({})},from:()=>q,
rpc:async n=>{window.calls.push('rpc:'+n);return {data:null,error:null}},
functions:{invoke:async(n,o)=>{const b=o.body;window.calls.push(n+':'+b.action+' '+JSON.stringify(b));
 return {data:b.action==='mode'?${JSON.stringify(mode)}:b.action==='start'?{order_id:'o1',key_id:'k',amount:99900,release_token:'tok-release'}:{ok:true}}}}}}}`;
const turnstile = `let n=0,cb;window.turnstile={render:(el,o)=>{cb=o.callback;el.textContent='[security check: '+o.action+']';setTimeout(()=>cb('human-'+(++n)),50);return 1},reset:()=>setTimeout(()=>cb('human-'+(++n)),50)};`;

let failed = 0;
const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) failed++; };

server.listen(8790, async () => {
  const browser = await chromium.launch();
  async function open(file, mode, { phone = false, key = 'test-site-key' } = {}) {
    const p = await browser.newPage({ viewport: phone ? { width: 390, height: 760 } : { width: 1366, height: 850 }, isMobile: phone });
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
    await p.route(/cdn\.jsdelivr/, r => r.fulfill({ contentType: 'text/javascript', body: supabase(mode) }));
    await p.route(/challenges\.cloudflare/, r => r.fulfill({ contentType: 'text/javascript', body: turnstile }));
    await p.route(/config\.js/, r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, 'config.js'), 'utf8').replace(/turnstileSiteKey: '[^']*'/, `turnstileSiteKey: '${key}'`) }));
    await p.goto('http://localhost:8790/' + file); await p.waitForTimeout(900);
    return p;
  }
  const calls = p => p.evaluate(() => window.calls);
  async function fill(p, phone) {
    await p.fill('#date', await p.getAttribute('#date', 'max'));
    if (!phone) {
      await p.click('#slots .chip:not([disabled])');
      await p.fill('#name', 'Test'); await p.fill('#phone', '9999999999'); await p.fill('#email', 'a@b.co');
    } else {
      await p.click('#wzNext'); await p.click('#slots .chip:not([disabled])'); for (let i = 0; i < 4; i++) await p.click('#wzNext');
      await p.fill('#name', 'Test'); await p.click('#wzNext'); await p.fill('#phone', '9999999999'); await p.click('#wzNext');
      await p.fill('#email', 'a@b.co'); await p.click('#wzNext'); await p.click('#wzNext');
    }
    await p.locator('#guard').scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
    await p.check('#agree');
  }

  for (const [what, mode, opts] of [['server cannot take payment', { ready: false, open: true }, {}], ['no Turnstile site key', { ready: true, open: true }, { key: '' }], ['mode call gives nothing', null, {}]]) {
    const p = await open('reserve.html', mode, opts);
    check(await p.isDisabled('#submitBtn') && !(await calls(p)).some(c => c.startsWith('rpc:create_booking') || c.startsWith('payments:start')), what + ': button off, nothing booked');
    await p.close();
  }

  for (const phone of [false, true]) {
    const p = await open('reserve.html', { ready: true, open: false, live: false }, { phone });
    await fill(p, phone);
    check(await p.isVisible('#testCode'), (phone ? 'phone' : 'desktop') + ': closed site shows the tester code box');
    await p.fill('#testCode', 'my-tester-code-123');
    await p.evaluate(() => { window.Razorpay = function (o) { this.open = () => o.modal.ondismiss(); }; });
    await p.click('#submitBtn'); await p.waitForTimeout(700);
    let all = await calls(p);
    const started = all.find(c => c.startsWith('payments:start')) || '';
    check(/"turnstile":"human-1"/.test(started) && /"test_code":"my-tester-code-123"/.test(started), 'start sends the security token and tester code');
    check(all.some(c => c.startsWith('payments:release') && c.includes('tok-release')), 'closing the payment window releases with the booking token');
    await p.evaluate(() => { window.Razorpay = function (o) { this.open = () => o.handler({ razorpay_order_id: 'o1', razorpay_payment_id: 'pay_1', razorpay_signature: 'x' }); }; });
    await p.click('#submitBtn'); await p.waitForTimeout(900);
    all = await calls(p);
    check(/"turnstile":"human-2"/.test(all.filter(c => c.startsWith('payments:start'))[1] || ''), 'a second try uses a new token');
    check(await p.textContent('#sentKicker') === 'Request received' && !all.some(c => c.startsWith('rpc:create')), 'paid booking finishes, with no direct database write');
    check(!p.errors.length, 'no script errors ' + p.errors.join());
    await p.close();
  }

  const p = await open('private-events.html', { ready: true, open: false });
  await p.click('#types .chip'); await p.fill('#guests', '20'); await p.fill('#peName', 'Test'); await p.fill('#pePhone', '9999999999');
  await p.locator('#guard').scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
  await p.fill('#testCode', 'my-tester-code-123'); await p.click('#peForm button[type=submit]'); await p.waitForTimeout(600);
  const all = await calls(p), sent = all.find(c => c.startsWith('enquiry:send')) || '';
  check(/"turnstile":"human-1"/.test(sent) && /my-tester-code-123/.test(sent) && !all.some(c => c.startsWith('rpc:create')), 'enquiry goes through the function, with token and code');
  check(await p.isVisible('#peSent') && !p.errors.length, 'enquiry finishes ' + p.errors.join());
  await p.screenshot({ path: process.env.SHOT || '/dev/null', type: 'png' }).catch(() => {});

  await browser.close(); server.close();
  console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
});
