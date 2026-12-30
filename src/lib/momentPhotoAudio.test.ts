import {describe,expect,it} from 'vitest'
import {photoFit,validateMixPhoto,PHOTO_AUDIO_MAX_IMAGE} from './momentPhotoAudio'
describe('photo/audio fit and source bounds',()=>{
 it('preserves every edge of portrait and landscape photos in the 720x1280 frame',()=>{
  expect(photoFit(1280,720)).toEqual({x:0,y:437,w:720,h:405})
  expect(photoFit(720,1280)).toEqual({x:0,y:0,w:720,h:1280})
  expect(photoFit(100,300)).toEqual({x:146,y:0,w:427,h:1280})
 })
 it('rejects invalid dimensions and oversized images',()=>{
  for(const [w,h] of [[0,1],[1,-1],[Infinity,1],[8000,8000]])expect(()=>photoFit(w,h)).toThrow()
 })
 it('only accepts bounded still image formats',()=>{
  for(const type of ['image/jpeg','image/png','image/webp'])expect(()=>validateMixPhoto(new File(['a'],'photo',{type}))).not.toThrow()
  expect(()=>validateMixPhoto(new File(['a'],'photo.gif',{type:'image/gif'}))).toThrow()
  expect(()=>validateMixPhoto(new File([],'photo.png',{type:'image/png'}))).toThrow()
  const large=new File(['a'],'photo.png',{type:'image/png'});Object.defineProperty(large,'size',{value:PHOTO_AUDIO_MAX_IMAGE+1})
  expect(()=>validateMixPhoto(large)).toThrow()
 })
})
