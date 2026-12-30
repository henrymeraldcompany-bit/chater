import {describe,it,expect} from 'vitest'
import {validVideoTrim} from './momentVideoTrim'
describe('video trim bounds',()=>{
 it('accepts only finite valid 1–30 second selections within the source',()=>{
  expect(validVideoTrim(45,3,33)).toBe(true)
  expect(validVideoTrim(2,0,1)).toBe(true)
  for(const values of [[1,0,.9],[31,0,31],[4,-1,2],[5,2,6],[Infinity,0,2],[6,NaN,3],[6,4,3],[6,0,Infinity]])expect(validVideoTrim(values[0],values[1],values[2])).toBe(false)
 })
})
