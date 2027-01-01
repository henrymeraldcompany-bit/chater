import {collection,doc,serverTimestamp,writeBatch,type Firestore} from 'firebase/firestore'
import {createConversationId} from './chat'

export const ACCOUNT_REPORT_REASONS=['spam','harassment','impersonation','inappropriate','other'] as const
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id)
export async function submitAccountReport(db:Firestore,reporterUid:string,reportedUid:string,reason:string){
 if(!validId(reporterUid)||!validId(reportedUid)||reporterUid===reportedUid||!ACCOUNT_REPORT_REASONS.some(value=>value===reason))throw Error('Invalid account report.')
 const ref=doc(collection(db,'reports'))
 const conversationId=createConversationId(reporterUid,reportedUid)
 const batch=writeBatch(db)
 batch.set(doc(db,'users',reporterUid,'settings','accountReportRate'),{reportId:ref.id,lastAt:serverTimestamp()})
 batch.set(ref,{reporterUid,reportedUid,conversationId,reason,createdAt:serverTimestamp()})
 await batch.commit()
}
