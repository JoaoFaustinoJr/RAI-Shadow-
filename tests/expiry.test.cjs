'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {expiryParts}=require('../functions/expiry');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const code=html.slice(html.indexOf('let lastSnapshot="",refreshBusy=false;'),html.indexOf('async function refresh()'));
function setup(){
  let perf=0, calls=[],rect={top:0,left:0,bottom:50,right:100,height:50};
  const elem={hidden:true,getBoundingClientRect:()=>({top:0,left:0,bottom:200,right:100,height:200})};
  const s={uid:'receiver'},k={},state={document:{hidden:false},room:{hidden:false},session:s,channelKey:k,innerWidth:400,innerHeight:500,performance:{now:()=>perf},$:()=>elem,api:async(path,method,body)=>{calls.push({path,method,body});return {commitTime:'2026-12-18T12:00:00.123456Z'}}};
  const context=vm.createContext(state);
  vm.runInContext(code,context);
  const el={isConnected:true,getBoundingClientRect:()=>rect};
  return {context,s,k,el,calls,state,clock(n){perf=n},move(v){rect=v},eval:(expr)=>vm.runInContext(expr,context)};
}
const f=(ttl=300,extra={})=>({ttl:{integerValue:String(ttl)},createdAt:{timestampValue:'2020-01-01T00:00:00Z'},sender:{stringValue:'sender'},...extra});
const stamp={timestampValue:'2026-12-18T12:00:00.123456Z'};
test('never expires an unread message, including old automatic receipts',()=>{const x=setup();x.context.fields=f(300,{readAt:stamp});assert.equal(x.eval('expiryTimestamp(fields)'),null);assert.equal(x.eval('isExpired(fields,Date.parse("2030-01-01"))'),false)});
test('all durations begin at first verified view; precision preserved',()=>{const x=setup();for(const ttl of [300,3600,86400]){x.context.fields=f(ttl,{firstViewedAt:stamp});assert.equal(x.eval('expiryMs(fields)'),Date.parse(stamp.timestampValue)+ttl*1000);assert.equal(x.eval('isExpired(fields,expiryMs(fields)-1)'),false);assert.equal(x.eval('isExpired(fields,expiryMs(fields))'),true)}assert.equal(x.eval('expiryTimestamp(fields)'), '2026-12-19T12:00:00.123456Z')});
test('single view requires openedAt, not createdAt or readAt',()=>{const x=setup();x.context.fields=f(300,{once:{booleanValue:true},readAt:stamp});assert.equal(x.eval('expiryTimestamp(fields)'),null);x.context.fields.openedAt=stamp;assert.equal(x.eval('expiryTimestamp(fields)'),'2026-12-18T12:05:00.123456Z')});
test('server clock is monotonic and independent of local wall clock',()=>{const x=setup();x.eval('syncServerTime([{readTime:"2026-12-18T12:00:00Z"}])');x.clock(10000);assert.equal(x.eval('serverNow()'),Date.parse('2026-12-18T12:00:10Z'));x.eval('syncServerTime([{readTime:"2026-12-18T12:00:05Z"}])');assert.equal(x.eval('serverNow()'),Date.parse('2026-12-18T12:00:10Z'))});
test('no receipt for hidden, outside viewport or own message; server timestamp once',async()=>{const x=setup(),d={name:'projects/test/documents/shadow_messages/a',fields:f(),updateTime:'2026-12-18T11:50:00Z'};const run=()=>x.context.markRead(d,x.s,x.k,x.el);x.state.document.hidden=true;await run();x.state.document.hidden=false;x.move({left:0,right:100,top:250,bottom:300,height:50});await run();x.move({left:0,right:100,top:0,bottom:50,height:50});d.fields.sender.stringValue='receiver';await run();assert.equal(x.calls.length,0);d.fields.sender.stringValue='sender';await Promise.all([run(),run()]);await run();assert.equal(x.calls.length,2);const write=x.calls[0].body.writes[0];assert.equal(JSON.stringify(write.transform.fieldTransforms),JSON.stringify([{fieldPath:'readAt',setToServerValue:'REQUEST_TIME'},{fieldPath:'firstViewedAt',setToServerValue:'REQUEST_TIME'}]));assert.equal(write.currentDocument.updateTime,d.updateTime);assert.equal(x.calls[1].body.writes[0].update.fields.expiresAt.timestampValue,'2026-12-18T12:05:00.123456Z')});
test('legacy ordinary readAt remains immutable while new view starts TTL',async()=>{const x=setup(),d={name:'docs/legacy',fields:f(300,{readAt:{timestampValue:'2020-01-01T00:00:00Z'}}),updateTime:'2026-12-18T11:50:00Z'};await x.context.markRead(d,x.s,x.k,x.el);assert.equal(x.calls[0].body.writes[0].transform.fieldTransforms.length,1);assert.equal(x.calls[0].body.writes[0].transform.fieldTransforms[0].fieldPath,'firstViewedAt');assert.equal(d.fields.readAt.timestampValue,'2020-01-01T00:00:00Z')});
test('permanent messages receive ordinary read receipt but never expire',async()=>{const x=setup(),d={name:'docs/normal',fields:f(0),updateTime:'old'};await x.context.markRead(d,x.s,x.k,x.el);assert.equal(x.calls.length,1);assert.equal(x.calls[0].body.writes[0].transform.fieldTransforms[0].fieldPath,'readAt');assert.equal(x.context.expiryTimestamp(d.fields),null)});
test('backend uses exact same source and preserves nanos',()=>{const t={seconds:12345,nanoseconds:123456000};assert.equal(expiryParts({ttl:300,createdAt:t,readAt:t}),null);assert.deepEqual(expiryParts({ttl:300,firstViewedAt:t}),{seconds:12645,nanoseconds:123456000});assert.deepEqual(expiryParts({ttl:3600,once:true,openedAt:t}),{seconds:15945,nanoseconds:123456000});assert.equal(expiryParts({ttl:0,firstViewedAt:t}),null)});
