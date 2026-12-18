'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const code=html.slice(html.indexOf('const REACTION_EMOJIS='),html.indexOf('async function refresh()'));
const cryptoCode=html.slice(html.indexOf('async function seal('),html.indexOf('const $=id=>'));
const encCode=html.slice(html.indexOf('const enc=new TextEncoder()'),html.indexOf('async function setKey('));
async function setup(uid='admin'){
 const k=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const s={uid},calls=[],d={name:'projects/demo/documents/shadow_messages/example',fields:{}};
 const x=vm.createContext({ADMIN:'admin',GUEST:'guest',crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob,session:s,channelKey:k,lastSnapshot:'old',isExpired:f=>!!f.expired,api:async(p,m,b)=>{calls.push({p,m,b});return {}},refresh:()=>{}});
 vm.runInContext(encCode+cryptoCode+code,x);
 return {x,s,k,d,calls};
}
test('scripts parse without syntax errors',()=>{
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(!m[0].includes('type="application/ld+json"'))new vm.Script(m[1]);
});
test('each participant writes only their field, encrypted under message and participant AAD',async()=>{
 for(const uid of ['admin','guest']){
  const {x,s,k,d,calls}=await setup(uid),field=uid==='admin'?'reactionAdmin':'reactionGuest';
  assert.equal(await x.writeReaction(d,s,k,'❤️',null),true);
  const w=calls[0].b.writes[0];assert.equal(w.currentDocument.exists,true);
  assert.deepEqual(Array.from(w.updateMask.fieldPaths),[field]);
  assert.deepEqual(Object.keys(w.update.fields),[field]);
  const v=w.update.fields[field].stringValue;
  assert.match(v,/^v1:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/=]{24,180}$/);
  assert.ok(!JSON.stringify(calls).includes('❤️'));
  d.fields=w.update.fields;
  assert.equal(await x.readReaction(d,uid,k),'❤️');
  assert.equal(await x.readReaction({...d,name:'docs/different'},uid,k),null);
  assert.equal(await x.readReaction({...d,fields:{[uid==='admin'?'reactionGuest':'reactionAdmin']:{stringValue:v}}},uid==='admin'?'guest':'admin',k),null);
 }
});
test('select same emoji to remove, select another to replace; no touches to expiry or receipts',async()=>{
 const {x,s,k,d,calls}=await setup();await x.writeReaction(d,s,k,'👍','👍');
 assert.equal(Object.keys(calls[0].b.writes[0].update.fields).length,0);
 assert.deepEqual(Array.from(calls[0].b.writes[0].updateMask.fieldPaths),['reactionAdmin']);
 await x.writeReaction(d,s,k,'🙏','👍');d.fields=calls[1].b.writes[0].update.fields;
 assert.equal(await x.readReaction(d,s.uid,k),'🙏');
});
test('invalid emoji, stale session, wrong key, single view and expired message cannot react',async()=>{
 const {x,s,k,d,calls}=await setup();
 assert.equal(await x.writeReaction(d,s,k,'arbitrary text',null),false);
 assert.equal(await x.writeReaction(d,{uid:s.uid},k,'👍',null),false);
 assert.equal(await x.writeReaction(d,s,{},'👍',null),false);
 d.fields.once={booleanValue:true};assert.equal(await x.writeReaction(d,s,k,'👍',null),false);
 d.fields={expired:true};assert.equal(await x.writeReaction(d,s,k,'👍',null),false);
 assert.equal(calls.length,0);
});
test('concurrent actions are serialized for the same message',async()=>{
 const {x,s,k,d,calls}=await setup();await Promise.all([x.writeReaction(d,s,k,'👍',null),x.writeReaction(d,s,k,'❤️',null)]);
 assert.equal(calls.length,1);
});

test('all thirty unique reactions use the same existing ciphertext format and round-trip',async()=>{
 const {x,s,k,d,calls}=await setup();const list=Array.from(vm.runInContext('REACTION_EMOJIS',x)),labels=Array.from(vm.runInContext('REACTION_LABELS',x));
 assert.equal(list.length,30);assert.equal(new Set(list).size,30);assert.equal(labels.length,30);
 assert.deepEqual(list.slice(0,6),['❤️','👍','😂','😮','😢','🙏']);assert.equal(vm.runInContext('REACTION_QUICK_COUNT',x),6);
 for(const emoji of list){assert.equal(await x.writeReaction(d,s,k,emoji,null),true);const w=calls.at(-1).b.writes[0];const cipher=w.update.fields.reactionAdmin.stringValue;
 assert.match(cipher,/^v1:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/=]{24,180}$/);assert.ok(cipher.length<=200);assert.ok(!JSON.stringify(w).includes(emoji));
 assert.deepEqual(Array.from(w.updateMask.fieldPaths),['reactionAdmin']);d.fields=w.update.fields;assert.equal(await x.readReaction(d,s.uid,k),emoji)}
});
test('expanded emoji can be removed using the existing reaction field',async()=>{
 const {x,s,k,d,calls}=await setup();await x.writeReaction(d,s,k,'💋',null);d.fields=calls[0].b.writes[0].update.fields;
 assert.equal(await x.readReaction(d,s.uid,k),'💋');assert.equal(await x.writeReaction(d,s,k,'💋','💋'),true);assert.equal(Object.keys(calls[1].b.writes[0].update.fields).length,0);
});

test('picker displays familiar six, expands lazily to 24 additional choices, and collapses when closed',async()=>{
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.hidden=false;this.className='';this.isConnected=true}
  append(...children){for(const c of children){c.parent=this;this.children.push(c)}}
  setAttribute(k,v){this.attributes[k]=v}
  get childElementCount(){return this.children.length}
  get previousElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)-1]}
  querySelectorAll(q){const result=[];for(const c of this.children){if(q.startsWith('.')?c.className.split(' ').includes(q.slice(1)):c.tagName===q)result.push(c);result.push(...c.querySelectorAll(q))}return result}
  querySelector(q){return this.querySelectorAll(q)[0]||null}
  addEventListener(){}
 }
 const {x,s,k,d}=await setup();const el=new Element('article');x.document={createElement:tag=>new Element(tag),querySelectorAll:()=>el.querySelectorAll('.reactionPicker')};
 await x.attachReactions(el,d,s,k);
 const picker=el.querySelector('.reactionPicker'),more=picker.querySelector('.reactionMore'),extra=picker.querySelector('.reactionExtra');
 assert.equal(picker.hidden,true);assert.equal(extra.hidden,true);assert.equal(extra.childElementCount,0);
 el.querySelector('.reactionToggle').onclick();assert.equal(picker.hidden,false);
 more.onclick();assert.equal(extra.hidden,false);assert.equal(extra.childElementCount,24);assert.equal(more.attributes['aria-expanded'],'true');
 more.onclick();assert.equal(extra.hidden,true);more.onclick();assert.equal(extra.childElementCount,24);
 x.showReactionPicker(null);assert.equal(picker.hidden,true);assert.equal(extra.hidden,true);assert.equal(more.attributes['aria-expanded'],'false');assert.equal(more.attributes['aria-label'],'Mostrar mais emojis');
});
