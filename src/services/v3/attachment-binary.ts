import {ATTACHMENT_LIMIT} from '../../core/v3/contracts.ts';
export async function sha256Bytes(bytes:ArrayBuffer):Promise<string>{
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<=0||bytes.byteLength>ATTACHMENT_LIMIT)throw Error('invalid attachment bytes');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function readAttachmentBytes(blob:Blob):Promise<ArrayBuffer>{
 if(!(blob instanceof Blob)||blob.size<=0||blob.size>ATTACHMENT_LIMIT)throw Error('invalid attachment bytes');
 return await blob.arrayBuffer();
}
export async function verifyAttachmentBytes(bytes:ArrayBuffer,manifest:{size:number;sha256:string}){
 if(bytes.byteLength!==manifest.size||await sha256Bytes(bytes)!==manifest.sha256)throw Error('attachment integrity mismatch');
}
export async function readBoundedAttachment(stream:ReadableStream<Uint8Array>|null,size:number):Promise<ArrayBuffer>{
 if(!stream||!Number.isSafeInteger(size)||size<1||size>ATTACHMENT_LIMIT)throw Error('invalid attachment body');
 const r=stream.getReader(),bytes=new Uint8Array(size);let offset=0;
 try{
  for(;;){
   const {value,done}=await r.read();if(done)break;
   if(offset+value.byteLength>size){await r.cancel();throw Error('attachment body exceeds declared size')}
   bytes.set(value,offset);offset+=value.byteLength;
  }
 }finally{r.releaseLock()}
 if(offset!==size)throw Error('attachment body size mismatch');
 return bytes.buffer;
}
