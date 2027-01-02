import {expect,it} from 'vitest'
import {searchArchiveText,MAX_ARCHIVE_SEARCH_MATCHES} from './archiveTextSearch'
it('finds literal case-insensitive local lines without interpreting regex or HTML',()=>{
 const text='Chater — history\r\nFirst [HELLO]\n<img src=x> hello\nGoodbye'
 expect(searchArchiveText(text,' hello ').rows).toEqual([{line:2,excerpt:'First [HELLO]'},{line:3,excerpt:'<img src=x> hello'}])
 expect(searchArchiveText(text,'[hello]').rows).toEqual([{line:2,excerpt:'First [HELLO]'}])
 expect(searchArchiveText(text,'.*').rows).toEqual([])
 expect(searchArchiveText(text,' ').rows).toEqual([])
 expect(searchArchiveText(text,'x'.repeat(121)).rows).toEqual([])
})
it('caps results, preserves line numbers and returns bounded snippets near later matches',()=>{
 const text=Array.from({length:100},(_,i)=>'x'.repeat(1000)+'NEEDLE '+i+'y'.repeat(1000)).join('\n')
 const result=searchArchiveText(text,'needle')
 expect(result.more).toBe(true);expect(result.rows).toHaveLength(MAX_ARCHIVE_SEARCH_MATCHES)
 expect(result.rows[79].line).toBe(80);expect(result.rows[0].excerpt).toMatch(/^….*NEEDLE 0.*…$/)
 expect(result.rows[0].excerpt.length).toBeLessThan(200)
 expect(searchArchiveText('needle\n'.repeat(80),'needle').more).toBe(false)
})
