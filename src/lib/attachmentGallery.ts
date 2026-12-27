import type {ChatAttachment} from './chat'

export type GalleryItem={id:string;attachment:ChatAttachment}
export type GallerySelection={id:string;blob?:Blob}
export function galleryItems(messages:readonly {id:string;attachment?:ChatAttachment;deletedAt?:unknown;pending?:boolean}[]):GalleryItem[]{
 return messages.flatMap(m=>m.attachment&&!m.deletedAt&&!m.pending?[{id:m.id,attachment:m.attachment}]:[])
}

