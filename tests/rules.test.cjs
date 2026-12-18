'use strict';
// Run only against a local Firestore emulator, never against production.
const {test,before,after}=require('node:test');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,updateDoc,getDoc,deleteDoc,serverTimestamp,Timestamp,deleteField}=require('firebase/firestore');
const rules=fs.readFileSync(__dirname+'/../firestore.rules','utf8');
const admin=rules.match(/function admin\(\).*?uid == '([^']+)'/)[1];
const guest=rules.match(/function guest\(\).*?uid == '([^']+)'/)[1];
let env,a,g,u;
const message=(db,id)=>doc(db,'shadow_messages',id);
before(async()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('FIRESTORE_EMULATOR_HOST required');env=await initializeTestEnvironment({projectId:'demo-shadow-expiry',firestore:{rules}});await env.clearFirestore();a=env.authenticatedContext(admin).firestore();g=env.authenticatedContext(guest).firestore();u=env.unauthenticatedContext().firestore();await assertSucceeds(setDoc(doc(a,'shadow_config','access'),{enabled:true}))});
after(async()=>{if(env)await env.cleanup()});
test('create, sender cannot start, recipient only once, exact expiration field',async()=>{const af=message(a,'a'),gf=message(g,'a');await assertSucceeds(setDoc(af,{sender:admin,text:'cipher',ttl:300,createdAt:serverTimestamp()}));await assertFails(updateDoc(af,{readAt:serverTimestamp(),firstViewedAt:serverTimestamp()}));await assertFails(deleteDoc(gf));await assertFails(deleteDoc(af));await assertFails(updateDoc(gf,{deleteRequestedAt:serverTimestamp()}));await assertFails(updateDoc(gf,{readAt:serverTimestamp(),firstViewedAt:Timestamp.now()}));await assertSucceeds(updateDoc(gf,{readAt:serverTimestamp(),firstViewedAt:serverTimestamp()}));const d=(await getDoc(gf)).data();await assertFails(updateDoc(gf,{firstViewedAt:serverTimestamp()}));await assertFails(updateDoc(gf,{ttl:3600}));await assertFails(updateDoc(gf,{expiresAt:Timestamp.now()}));const end=new Timestamp(d.firstViewedAt.seconds+300,d.firstViewedAt.nanoseconds);await assertSucceeds(updateDoc(gf,{expiresAt:end}));await assertFails(updateDoc(gf,{expiresAt:new Timestamp(end.seconds+1,end.nanoseconds)}));await assertFails(deleteDoc(gf));await assertFails(getDoc(message(u,'a')));});
test('old automatic readAt does not start TTL; expired verified receipt allows deletion',async()=>{const past=Timestamp.fromMillis(Date.now()-86400000);await env.withSecurityRulesDisabled(async ctx=>{await setDoc(message(ctx.firestore(),'legacy'),{sender:admin,text:'cipher',ttl:300,createdAt:past,readAt:past});await setDoc(message(ctx.firestore(),'expired'),{sender:admin,text:'cipher',ttl:300,createdAt:past,readAt:past,firstViewedAt:past})});await assertFails(deleteDoc(message(g,'legacy')));await assertSucceeds(updateDoc(message(g,'legacy'),{firstViewedAt:serverTimestamp()}));assert.equal((await getDoc(message(g,'legacy'))).data().readAt.toMillis(),past.toMillis());await assertSucceeds(deleteDoc(message(g,'expired')));assert.equal((await getDoc(message(g,'expired'))).exists(),false)});
test('single-view media can be opened even after send TTL; only recipient can consume once',async()=>{const past=Timestamp.fromMillis(Date.now()-86400000);await env.withSecurityRulesDisabled(async ctx=>setDoc(message(ctx.firestore(),'once'),{sender:admin,text:'cipher',ttl:300,once:true,createdAt:past}));await assertFails(updateDoc(message(a,'once'),{text:'',openedAt:serverTimestamp()}));await assertFails(deleteDoc(message(g,'once')));await assertSucceeds(updateDoc(message(g,'once'),{text:'',openedAt:serverTimestamp()}));await assertFails(updateDoc(message(g,'once'),{text:'',openedAt:serverTimestamp()}));assert.equal((await getDoc(message(g,'once'))).data().text,'')});
test('old clients cannot remove unread timed messages by direct delete; explicit owner intent preserves manual deletion',async()=>{const af=message(a,'manual');await assertSucceeds(setDoc(af,{sender:admin,text:'cipher',ttl:300,createdAt:serverTimestamp()}));await assertFails(deleteDoc(af));await assertSucceeds(updateDoc(af,{deleteRequestedAt:serverTimestamp()}));await assertSucceeds(deleteDoc(af));});

const reactionCipher='v1:AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBBBBBBBBBB';
test('reaction fields are independent, encrypted-format only, and can be replaced or removed',async()=>{
 const af=message(a,'reaction'),gf=message(g,'reaction');await assertSucceeds(setDoc(af,{sender:admin,text:'cipher',ttl:300,createdAt:serverTimestamp()}));
 await assertFails(updateDoc(af,{reactionGuest:reactionCipher}));await assertFails(updateDoc(gf,{reactionAdmin:reactionCipher}));
 await assertFails(updateDoc(gf,{reactionGuest:'❤️'}));await assertFails(updateDoc(gf,{reactionGuest:123}));
 await assertFails(updateDoc(gf,{reactionGuest:reactionCipher,ttl:3600}));
 await assertFails(updateDoc(gf,{reactionGuest:reactionCipher,firstViewedAt:serverTimestamp(),readAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(af,{reactionAdmin:reactionCipher}));await assertSucceeds(updateDoc(gf,{reactionGuest:reactionCipher}));
 let d=(await getDoc(af)).data();assert.equal(d.reactionAdmin,reactionCipher);assert.equal(d.reactionGuest,reactionCipher);assert.ok(!('firstViewedAt' in d));assert.ok(!('expiresAt' in d));
 await assertSucceeds(updateDoc(gf,{readAt:serverTimestamp(),firstViewedAt:serverTimestamp()}));
 const receipt=(await getDoc(gf)).data().firstViewedAt;
 await assertSucceeds(updateDoc(gf,{reactionGuest:reactionCipher.replace(/B/g,'C')}));
 await assertFails(updateDoc(gf,{reactionAdmin:deleteField()}));await assertSucceeds(updateDoc(gf,{reactionGuest:deleteField()}));
 d=(await getDoc(af)).data();assert.ok(!('reactionGuest' in d));assert.equal(d.reactionAdmin,reactionCipher);assert.ok(d.firstViewedAt.isEqual(receipt));
 await assertFails(deleteDoc(gf));await assertSucceeds(updateDoc(af,{deleteRequestedAt:serverTimestamp()}));await assertSucceeds(deleteDoc(af));assert.equal((await getDoc(gf)).exists(),false);
 await assertFails(updateDoc(gf,{reactionGuest:reactionCipher}));
});
test('old messages can react; single-view and expired messages cannot',async()=>{
 const past=Timestamp.fromMillis(Date.now()-86400000);
 await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(message(db,'rx-old'),{sender:guest,text:'cipher',createdAt:past});await setDoc(message(db,'rx-expired'),{sender:guest,text:'cipher',createdAt:past,ttl:300,firstViewedAt:past,reactionGuest:reactionCipher});await setDoc(message(db,'rx-once'),{sender:guest,text:'cipher',createdAt:past,once:true});});
 await assertSucceeds(updateDoc(message(g,'rx-old'),{reactionGuest:reactionCipher}));await assertSucceeds(updateDoc(message(a,'rx-old'),{reactionAdmin:reactionCipher}));
 await assertFails(updateDoc(message(a,'rx-expired'),{reactionAdmin:reactionCipher}));await assertSucceeds(deleteDoc(message(a,'rx-expired')));assert.equal((await getDoc(message(g,'rx-expired'))).exists(),false);
 await assertFails(updateDoc(message(g,'rx-once'),{reactionGuest:reactionCipher}));await assertFails(updateDoc(message(a,'rx-once'),{reactionAdmin:reactionCipher}));await assertSucceeds(updateDoc(message(a,'rx-once'),{text:'',openedAt:serverTimestamp()}));
 await assertFails(getDoc(message(u,'rx-old')));await assertFails(updateDoc(message(u,'rx-old'),{reactionGuest:reactionCipher}));
});
test('unauthorized guest cannot read, write or delete after revocation',async()=>{await assertSucceeds(updateDoc(doc(a,'shadow_config','access'),{enabled:false}));await assertFails(getDoc(message(g,'a')));await assertFails(updateDoc(message(g,'a'),{readAt:serverTimestamp()}));await assertFails(deleteDoc(message(g,'a')));await assertFails(updateDoc(message(g,'rx-old'),{reactionGuest:deleteField()}));});
