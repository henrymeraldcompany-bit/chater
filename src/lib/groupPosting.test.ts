import {expect,it} from 'vitest'
import {groupAdminsOnly,hasLegacyGroupMetadata} from './groupPosting'
it('honors the historical onlyAdminsCanSend field until a modern admin sets adminOnly',()=>{
 expect(groupAdminsOnly({onlyAdminsCanSend:false})).toBe(false)
 expect(groupAdminsOnly({onlyAdminsCanSend:true})).toBe(true)
 expect(groupAdminsOnly({adminOnly:false,onlyAdminsCanSend:true})).toBe(false)
 expect(groupAdminsOnly({adminOnly:true,onlyAdminsCanSend:false})).toBe(true)
})
it('denies an absent or malformed posting setting and recognizes historical metadata',()=>{
 expect(groupAdminsOnly(undefined)).toBe(true)
 expect(groupAdminsOnly({})).toBe(true)
 expect(groupAdminsOnly({adminOnly:'false',onlyAdminsCanSend:false})).toBe(true)
 expect(groupAdminsOnly({onlyAdminsCanSend:'false'})).toBe(true)
 expect(hasLegacyGroupMetadata({onlyAdminsCanSend:false})).toBe(true)
 expect(hasLegacyGroupMetadata({photoURL:''})).toBe(true)
 expect(hasLegacyGroupMetadata({adminOnly:false,lastMessageId:''})).toBe(false)
})
