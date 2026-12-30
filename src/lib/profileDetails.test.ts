import {expect,it,vi,beforeEach} from 'vitest'
import {getDocFromServer,runTransaction} from 'firebase/firestore'
import {emptyProfileDetails,profileVisibility,readProfileDetails,readRestrictedProfile,saveProfileDetails} from './profileDetails'
vi.mock('firebase/firestore',()=>({doc:(...p:unknown[])=>p,getDocFromServer:vi.fn(),runTransaction:vi.fn(),serverTimestamp:()=> 'SERVER_TIME'}))
const db={} as never
const snapshot=(data:unknown,meta={fromCache:false,hasPendingWrites:false})=>({exists:()=>!!data,data:()=>data,metadata:meta}) as never
const publicDetails={about:'Private bio',location:'Owerri',occupation:'Engineer',visibility:'everyone' as const}
const privateDetails={...publicDetails,visibility:'only-me' as const}
const fields={about:'Private bio',location:'Owerri',occupation:'Engineer'}
const profile=()=>[db,'users','alice']
const restricted=()=>[db,'users','alice','settings','profileDetails']
beforeEach(()=>vi.resetAllMocks())
it('reads legacy public details, denies invalid mode and only reads an explicitly authorized fresh restricted profile',async()=>{
 expect(profileVisibility({})).toBe('everyone')
 expect(profileVisibility({profileDetailsVisibility:'unknown'})).toBeNull()
 expect(readProfileDetails({...fields,email:'private'},'everyone')).toEqual(publicDetails)
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot({...fields,visibility:'contacts'}))
 expect(await readRestrictedProfile(db,'alice','contacts')).toEqual({...fields,visibility:'contacts'})
 expect(getDocFromServer).toHaveBeenCalledWith(restricted())
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot({...fields,visibility:'contacts'},{fromCache:true,hasPendingWrites:false}))
 await expect(readRestrictedProfile(db,'alice','contacts')).rejects.toThrow()
 vi.mocked(getDocFromServer).mockResolvedValueOnce(snapshot({...fields,visibility:'only-me'}))
 await expect(readRestrictedProfile(db,'alice','contacts')).rejects.toThrow()
})
it('moves public details into the private document atomically, with empty public fields',async()=>{
 const get=vi.fn(async()=>snapshot(fields)),set=vi.fn(),del=vi.fn()
 vi.mocked(runTransaction).mockImplementation(async(_db,fn)=>fn({get,set,delete:del} as never))
 await saveProfileDetails(db,'alice',publicDetails,privateDetails,()=>true)
 expect(set).toHaveBeenCalledWith(profile(),{uid:'alice',about:'',location:'',occupation:'',profileDetailsVisibility:'only-me',updatedAt:'SERVER_TIME'},{merge:true})
 expect(set).toHaveBeenCalledWith(restricted(),{...fields,visibility:'only-me',updatedAt:'SERVER_TIME'})
 expect(del).not.toHaveBeenCalled()
})
it('restores public fields only after confirming restricted values, and deletes the restricted copy',async()=>{
 const get=vi.fn().mockResolvedValueOnce(snapshot({profileDetailsVisibility:'only-me'})).mockResolvedValueOnce(snapshot({...fields,visibility:'only-me'})),set=vi.fn(),del=vi.fn()
 vi.mocked(runTransaction).mockImplementation(async(_db,fn)=>fn({get,set,delete:del} as never))
 await saveProfileDetails(db,'alice',privateDetails,publicDetails,()=>true)
 expect(set).toHaveBeenCalledWith(profile(),{uid:'alice',...fields,profileDetailsVisibility:'everyone',updatedAt:'SERVER_TIME'},{merge:true})
 expect(del).toHaveBeenCalledWith(restricted())
})
it('does not overwrite concurrent changes or emit writes after account switch',async()=>{
 const get=vi.fn(async()=>snapshot({...fields,about:'Changed'})),set=vi.fn(),del=vi.fn()
 vi.mocked(runTransaction).mockImplementation(async(_db,fn)=>fn({get,set,delete:del} as never))
 await expect(saveProfileDetails(db,'alice',publicDetails,privateDetails,()=>true)).rejects.toThrow(/another device/)
 expect(set).not.toHaveBeenCalled()
 let calls=0
 await expect(saveProfileDetails(db,'alice',emptyProfileDetails,privateDetails,()=>++calls===1)).rejects.toThrow()
 expect(set).not.toHaveBeenCalled()
})
