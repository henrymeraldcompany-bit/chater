export const GROUP_ACTIVITY_FIELDS=['memberCreatePolls','memberCreateEvents','memberCreateTasks'] as const
export type GroupActivityField=typeof GROUP_ACTIVITY_FIELDS[number]
export function groupActivityAllowed(data:Record<string,unknown>,field:GroupActivityField){
 // Existing documents have no field. Preserve their previous member creation
 // behavior; a malformed stored field never broadens permission.
 return !(field in data)||data[field]===undefined||data[field]===true
}
export function canCreateGroupActivity(uid:string,memberIds:string[],adminIds:string[],adminOnly:boolean,memberCanCreate:boolean,confirmed:boolean){
 return confirmed&&memberIds.includes(uid)&&(adminIds.includes(uid)||(!adminOnly&&memberCanCreate))
}
