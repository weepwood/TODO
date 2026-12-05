// Candidate fixed-width rank. Exhaustion is explicit; no silent global reorder.
const LIMIT=(1n<<64n)-1n;
const valid=(value:string)=>/^[0-9a-f]{16}$/.test(value)&&BigInt('0x'+value)>0n&&BigInt('0x'+value)<LIMIT;
const encode=(n:bigint)=>n.toString(16).padStart(16,'0');
export function rankBetween(left:string|null,right:string|null):string|null{
 if(left!==null&&!valid(left)||right!==null&&!valid(right))throw Error('Invalid rank');
 const a=left===null?0n:BigInt('0x'+left),b=right===null?LIMIT:BigInt('0x'+right);
 if(a>=b)throw Error('Invalid rank bounds');
 if(b-a<=1n)return null;
 return encode(a+(b-a)/2n);
}
export function initialRanks(count:number):string[]{
 if(!Number.isSafeInteger(count)||count<0||count>100000)throw Error('Invalid rank count');
 const step=LIMIT/BigInt(count+1);
 return Array.from({length:count},(_,i)=>encode(step*BigInt(i+1)));
}
