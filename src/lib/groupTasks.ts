export type TaskStatus='open'|'completed'|'cancelled'
export type GroupTask={id:string;title:string;description:string;createdBy:string;assigneeId:string;status:TaskStatus;dueAt?:number|null}
export function prepareGroupTask(title:string,description:string,assigneeId:string,memberIds:string[],localDueDate="",now=Date.now()){
 const dueAt=parseTaskDeadline(localDueDate,now)
 if(dueAt===undefined)return null
 const value={title:title.trim(),description:description.trim(),assigneeId,...(dueAt===null?{}:{dueAt})}
 return value.title&&value.title.length<=120&&value.description.length<=500&&memberIds.includes(assigneeId)?value:null
}
export function readGroupTask(id:string,d:Record<string,unknown>):GroupTask|null{
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>120||typeof d.description!=='string'||d.description.length>500||typeof d.createdBy!=='string'||typeof d.assigneeId!=='string'||(d.status!=='open'&&d.status!=='completed'&&d.status!=='cancelled'))return null
 if(d.dueAt!==undefined&&d.dueAt!==null&&(!Number.isSafeInteger(d.dueAt)||Number(d.dueAt)<=0||Number(d.dueAt)>253402300799999))return null
 return {id,...(d.dueAt!==undefined?{dueAt:d.dueAt as number|null}:{}),title:d.title,description:d.description,createdBy:d.createdBy,assigneeId:d.assigneeId,status:d.status}
}

// Empty is intentionally distinct from invalid. Date/time is in the device's
// local zone, but stored as one UTC instant. Reject normalized invalid dates
// (including nonexistent DST wall times) rather than silently changing them.
export function localTaskDate(ms:number){
 const date=new Date(ms),pad=(n:number)=>String(n).padStart(2,'0')
 return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes())
}
export function parseTaskDeadline(value:string,now=Date.now()):number|null|undefined{
 if(!value)return null
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return undefined
 const ms=new Date(value).getTime()
 return Number.isSafeInteger(ms)&&ms>now&&ms<=now+365*86400000&&localTaskDate(ms)===value?ms:undefined
}
