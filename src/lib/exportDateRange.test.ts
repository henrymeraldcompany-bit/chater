import {describe,it,expect} from 'vitest'
import {Timestamp} from 'firebase/firestore'
import {exportDateBounds,withinExportBounds} from './exportDateRange'
describe('date export range',()=>{
 it('accepts inclusive 31 calendar days but not 32, reverse or impossible dates',()=>{
  expect(exportDateBounds({from:'2026-01-01',through:'2026-01-31'})).not.toBeNull()
  for(const range of [{from:'2026-01-01',through:'2026-02-01'},{from:'2026-02-01',through:'2026-01-01'},{from:'2026-02-29',through:'2026-03-01'},{from:'2026-1-01',through:'2026-01-03'}])expect(exportDateBounds(range)).toBeNull()
 })
 it('honors timezone-local midnight and exact submillisecond upper boundary',()=>{
  const bounds=exportDateBounds({from:'2026-11-01',through:'2026-11-02'})!
  expect(bounds.start.toMillis()).toBe(new Date(2026,10,1).getTime())
  expect(bounds.end.toMillis()).toBe(new Date(2026,10,3).getTime())
  expect(withinExportBounds(bounds.start,bounds)).toBe(true)
  expect(withinExportBounds(new Timestamp(bounds.end.seconds-1,999999999),bounds)).toBe(true)
  expect(withinExportBounds(bounds.end,bounds)).toBe(false)
  expect(withinExportBounds(new Timestamp(bounds.start.seconds-1,999999999),bounds)).toBe(false)
 })
})
