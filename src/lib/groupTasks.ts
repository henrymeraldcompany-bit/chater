export type TaskStatus='open'|'completed'|'cancelled'
export type GroupTask={id:string;title:string;description:string;createdBy:string;assigneeId:string;status:TaskStatus}
export function prepareGroupTask(title:string,description:string,assigneeId:string,memberIds:string[]){
 const value={title:title.trim(),description:description.trim(),assigneeId}
 return value.title&&value.title.length<=120&&value.description.length<=500&&memberIds.includes(assigneeId)?value:null
}
export function readGroupTask(id:string,d:Record<string,unknown>):GroupTask|null{
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>120||typeof d.description!=='string'||d.description.length>500||typeof d.createdBy!=='string'||typeof d.assigneeId!=='string'||(d.status!=='open'&&d.status!=='completed'&&d.status!=='cancelled'))return null
 return {id,title:d.title,description:d.description,createdBy:d.createdBy,assigneeId:d.assigneeId,status:d.status}
}
