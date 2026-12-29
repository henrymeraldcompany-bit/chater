// Current adminOnly is authoritative once set by an admin. Legacy records
// use onlyAdminsCanSend. An absent/malformed permission never opens posting.
export function groupAdminsOnly(group:Record<string,unknown>|undefined){
 if(!group)return true
 if('adminOnly' in group)return group.adminOnly!==false
 return group.onlyAdminsCanSend!==false
}
export function hasLegacyGroupMetadata(group:Record<string,unknown>){
 return ['onlyAdminsCanSend','lastMessageSenderId','photoURL','photoUpdatedAt'].some(key=>key in group)
}
