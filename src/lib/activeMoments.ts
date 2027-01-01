import {collection,query,where,type Firestore} from 'firebase/firestore'

/** Fixed lower bound per listener/read. The server excludes expired rows
 * that existed before subscription; the view still filters wall-clock expiry
 * over time. No moving-query polling or access changes. */
export function activeMomentsQuery(db:Firestore,owner:string,cutoff:number){
 if(!owner||typeof owner!=='string'||!Number.isSafeInteger(cutoff)||cutoff<=0)throw Error('Invalid Moment query.')
 return query(collection(db,'moments'),where('uid','==',owner),where('expiresAt','>',cutoff))
}
export function isActiveMomentExpiry(value:unknown,now:number):value is number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>now
}
