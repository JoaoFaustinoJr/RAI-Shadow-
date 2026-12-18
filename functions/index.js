'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {onDocumentWritten}=require('firebase-functions/v2/firestore');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {expiryParts}=require('./expiry');
initializeApp();
const db=getFirestore();
const messages=db.collection('shadow_messages');

function expected(data){
  const parts=expiryParts(data);
  return parts ? new Timestamp(parts.seconds,parts.nanoseconds) : null;
}

// The client uses REQUEST_TIME on firstViewedAt/openedAt. This trigger repairs the expiry
// even if the client closes immediately after the read receipt.
exports.shadowStampExpiry=onDocumentWritten({document:'shadow_messages/{id}',retry:true},async event=>{
  if(!event.data?.after.exists)return;
  const ref=event.data.after.ref;
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)return;
    const data=snap.data(),end=expected(data);
    if(end&&!data.expiresAt)tx.update(ref,{expiresAt:end});
  });
});

// Deletes expired documents even when both clients are disconnected.
// This is a minute-granularity cleanup; the clients hide at the deadline.
exports.shadowPurgeExpired=onSchedule({schedule:'every 1 minutes'},async()=>{
  const now=Timestamp.now();
  const rows=await messages.where('expiresAt','<=',now).orderBy('expiresAt').limit(300).get();
  for(const snap of rows.docs){
    await db.runTransaction(async tx=>{
      const fresh=await tx.get(snap.ref);
      if(!fresh.exists)return;
      const end=expected(fresh.data());
      if(end&&end.toMillis()<=now.toMillis())tx.delete(fresh.ref);
    });
  }
});
