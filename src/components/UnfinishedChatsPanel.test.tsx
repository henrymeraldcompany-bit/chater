import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {InterfaceLanguageContext} from '../lib/interfaceLanguage'
import {saveDirectCaption,saveDirectRecovery} from '../lib/directDraftRecovery'
import {saveGroupDraft} from '../lib/groupDraftRecovery'
import {storeSavedNoteRecovery} from '../lib/savedNoteRecovery'
import UnfinishedChatsPanel from './UnfinishedChatsPanel'
import type {DraftTarget} from '../lib/unfinishedChats'
const targets:DraftTarget[]=[{scope:'direct',id:'bob',name:'Bob'},{scope:'group',id:'g',name:'Study group'},{scope:'saved',id:'alice',name:'Saved messages'}]
const props={uid:'alice',targets,confirmed:true,search:'',onOpen:vi.fn()}
afterEach(()=>{cleanup();vi.restoreAllMocks();sessionStorage.clear();localStorage.clear();props.onOpen.mockClear()})
it('requires explicit discard confirmation, defaults focus to Cancel, and preserves pending sends',()=>{
 saveDirectCaption('alice','bob','secret caption')
 saveGroupDraft('alice','g',{kind:'draft',text:'secret group text',at:Date.now()})
 storeSavedNoteRecovery('alice',{kind:'pending',id:'Abcdefghijklmnopqrst',text:'secret pending save',at:Date.now()})
 render(<UnfinishedChatsPanel {...props}/>)
 expect(screen.queryByRole('button',{name:'Discard local draft for Saved messages'})).toBeNull()
 const opener=screen.getByRole('button',{name:'Discard local draft for Bob'})
 fireEvent.click(opener)
 expect(screen.getByRole('button',{name:'Cancel'})).toHaveFocus()
 expect(screen.queryByText('secret caption')).toBeNull()
 fireEvent.keyDown(screen.getByRole('button',{name:'Cancel'}),{key:'Escape'})
 expect(opener).toHaveFocus()
 expect(sessionStorage.getItem('chater:direct-caption-v1:alice:bob')).toContain('secret caption')
 fireEvent.click(opener)
 fireEvent.click(screen.getByRole('button',{name:'Discard draft'}))
 expect(screen.getByText('Local draft discarded.')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Refresh drafts'})).toHaveFocus()
 expect(screen.queryByRole('button',{name:'Open unfinished chat Bob'})).toBeNull()
 expect(sessionStorage.getItem('chater:direct-caption-v1:alice:bob')).toBeNull()
 expect(sessionStorage.getItem('chater:saved-note-recovery-v1:alice')).toContain('secret pending save')
 expect(sessionStorage.getItem('chater:group-draft-v1:alice:g')).toContain('secret group text')
 expect(props.onOpen).not.toHaveBeenCalled()
})
it('cancels after a target loses access or account changes; never deletes from a stale confirmation',()=>{
 saveGroupDraft('alice','g',{kind:'draft',text:'untouched',at:Date.now()})
 const view=render(<UnfinishedChatsPanel {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Discard local draft for Study group'}))
 view.rerender(<UnfinishedChatsPanel {...props} targets={[]}/>)
 expect(screen.queryByRole('button',{name:'Discard draft'})).toBeNull()
 view.rerender(<UnfinishedChatsPanel {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Discard local draft for Study group'}))
 view.rerender(<UnfinishedChatsPanel {...props} uid="bob" targets={[]}/>)
 expect(screen.queryByRole('button',{name:'Discard draft'})).toBeNull()
 expect(sessionStorage.getItem('chater:group-draft-v1:alice:g')).toContain('untouched')
})
it('rejects an interrupted send written during confirmation and updates the status',()=>{
 localStorage.setItem('chater:draft:alice:alice__bob','draft')
 render(<UnfinishedChatsPanel {...props}/>)
 fireEvent.click(screen.getByRole('button',{name:'Discard local draft for Bob'}))
 saveDirectRecovery('alice','bob',{messageId:'Abcdefghijklmnopqrst',text:'pending',at:Date.now(),parentSeen:true})
 fireEvent.click(screen.getByRole('button',{name:'Discard draft'}))
 expect(screen.getByText('Draft changed. Review it before discarding.')).toBeInTheDocument()
 expect(screen.getByText('Check interrupted message')).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:'Discard local draft for Bob'})).toBeNull()
 expect(localStorage.getItem('chater:draft:alice:alice__bob')).toBe('draft')
})
it('localizes the controls and cancels on a same-account external storage event',()=>{
 localStorage.setItem('chater:draft:alice:alice__bob','draft')
 render(<InterfaceLanguageContext.Provider value="fr"><UnfinishedChatsPanel {...props}/></InterfaceLanguageContext.Provider>)
 fireEvent.click(screen.getByRole('button',{name:'Abandonner le brouillon local de Bob'}))
 expect(screen.getByRole('button',{name:'Annuler'})).toHaveFocus()
 act(()=>window.dispatchEvent(new StorageEvent('storage',{key:'chater:draft:alice:alice__bob'})))
 expect(screen.queryByRole('button',{name:'Abandonner le brouillon'})).toBeNull()
 expect(localStorage.getItem('chater:draft:alice:alice__bob')).toBe('draft')
})
