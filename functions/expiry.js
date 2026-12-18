'use strict';
// Never derive an expiration from creation time. No receipt = no expiry.
function expiryParts(data){
  if(![300,3600,86400].includes(data.ttl))return null;
  const start=data.once===true?data.openedAt:data.firstViewedAt;
  if(!start||!Number.isInteger(start.seconds)||!Number.isInteger(start.nanoseconds))return null;
  return {seconds:start.seconds+data.ttl,nanoseconds:start.nanoseconds};
}
module.exports={expiryParts};
