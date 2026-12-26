import {expect,it} from 'vitest'
import {audienceEqual,readMomentAudience} from './momentAudience'
it('defaults only missing preferences and accepts an explicit private audience',()=>{
 expect(readMomentAudience(undefined,'alice')).toEqual({mode:'contacts',peerUids:[]})
 expect(readMomentAudience({mode:'only',peerUids:[]},'alice')).toEqual({mode:'only',peerUids:[]})
 expect(readMomentAudience({mode:'except',peerUids:['z','b']},'alice').peerUids).toEqual(['b','z'])
 expect(audienceEqual({mode:'only',peerUids:['z','b']},{mode:'only',peerUids:['b','z']})).toBe(true)
})
it('rejects malformed, duplicate, self, invalid and oversized choices rather than silently broadening',()=>{
 for(const value of [null,{mode:'everyone',peerUids:[]},{mode:'only',peerUids:['alice']},{mode:'only',peerUids:['bob','bob']},{mode:'contacts',peerUids:['bob']},{mode:'except',peerUids:[100]},{mode:'only',peerUids:['bad/id']},{mode:'only',peerUids:Array.from({length:101},(_,i)=>'p'+i)}])expect(()=>readMomentAudience(value,'alice')).toThrow()
})
