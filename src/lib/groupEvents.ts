export const EVENT_RSVPS=['going','maybe','declined'] as const
export type EventRsvp=typeof EVENT_RSVPS[number]
export type GroupEvent={id:string;title:string;description:string;location:string;startAt:number;createdBy:string;cancelled:boolean;rsvps:Record<string,EventRsvp>}
const year=365*86400000
export function prepareGroupEvent(title:string,description:string,location:string,localDate:string,now=Date.now()){
 const startAt=new Date(localDate).getTime()
 const value={title:title.trim(),description:description.trim(),location:location.trim(),startAt}
 return value.title&&value.title.length<=120&&value.description.length<=500&&value.location.length<=160&&Number.isFinite(startAt)&&startAt>now&&startAt<=now+year?value:null
}
export function readGroupEvent(id:string,d:Record<string,unknown>):GroupEvent|null{
 if(typeof d.title!=='string'||!d.title.trim()||typeof d.description!=='string'||typeof d.location!=='string'||typeof d.startAt!=='number'||!Number.isFinite(d.startAt)||typeof d.createdBy!=='string'||typeof d.cancelled!=='boolean')return null
 const rsvps=Object.fromEntries(Object.entries(d.rsvps&&typeof d.rsvps==='object'?d.rsvps:{}).filter(([,v])=>EVENT_RSVPS.includes(v as EventRsvp))) as Record<string,EventRsvp>
 return {id,title:d.title,description:d.description,location:d.location,startAt:d.startAt,createdBy:d.createdBy,cancelled:d.cancelled,rsvps}
}
export function eventAttendees(event:GroupEvent,memberIds:string[],choice:EventRsvp){
 return [...new Set(memberIds)].filter(id=>event.rsvps[id]===choice)
}
