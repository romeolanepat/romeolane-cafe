// The admin page shows payment problems and refund state. Stand-in database. Run: node tests/phase2/admin.test.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((q, r) => fs.readFile(path.join(root, new URL(q.url, 'http://x').pathname), (e, d) => {
  r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(d || ''); }));
const stub = `window.calls=[];window.supabase={createClient:()=>{
const day=new Date(Date.now()+3*864e5).toLocaleDateString('en-CA');
let alerts=[{id:7,kind:'refund_needed',booking_id:'a',amount_paise:99900,razorpay_payment_id:'pay_x',created_at:new Date().toISOString()},
 {id:8,kind:'unknown_order',amount_paise:99900,razorpay_payment_id:'<img src=x onerror=window.xss=1>',created_at:new Date().toISOString()}];
const rows=[{id:'a',name:'<script>window.xss=1</script>Asha',phone:'9999999999',email:'a@b.co',booking_date:day,booking_time:'18:00',party_size:2,floor_pref:'No preference',status:'cancelled',payment_status:'paid',advance_paise:99900,refund_needed:true,razorpay_payment_id:'pay_x',created_at:new Date().toISOString()}];
const q=t=>{const o=new Proxy(function(){},{get:(_,k)=>k==='then'?(r=>r({data:t==='bookings'?rows:t==='payment_alerts'?alerts:[],error:null})):o,apply:()=>o});return o};
return {auth:{getSession:async()=>({data:{session:{user:{email:'desk@x.in'}}}}),onAuthStateChange:()=>({}),signOut:async()=>({})},from:q,
rpc:async(n,a)=>{window.calls.push(n+':'+JSON.stringify(a||{}));if(n==='staff_resolve_alert')alerts=alerts.filter(x=>x.id!==a.p_id);return {data:n==='is_staff'?true:false,error:null}},storage:{from:()=>({})}}}}`;
let failed = 0;
const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) failed++; };
server.listen(8791, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route(/cdn\.jsdelivr/, r => r.fulfill({ contentType: 'text/javascript', body: stub }));
  await p.goto('http://localhost:8791/reception.html'); await p.waitForTimeout(1200);
  check(await p.locator('#alertList .item').count() === 2, 'two payment problems shown');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('[data-alert="7"]'); await p.waitForTimeout(600);
  check(await p.locator('#alertList .item').count() === 1 && (await p.evaluate(() => window.calls)).some(c => c.startsWith('staff_resolve_alert')), 'Done resolves it');
  await p.click('#nav [data-view=bookings]'); await p.selectOption('#when', 'all'); await p.click('#bookingList .row'); await p.waitForTimeout(300);
  check((await p.textContent('#panelBody')).includes('refund needed'), 'booking panel says refund needed');
  check(!(await p.evaluate(() => window.xss)) && !errs.length, 'markup in names and payment ids is shown as text ' + errs.join());
  await b.close(); server.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
});
