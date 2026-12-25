import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setDoc } from 'firebase/firestore'
import { uploadPrivateAttachment } from '../lib/attachments'
import SavedMessagesScreen from './SavedMessagesScreen'
vi.mock('../lib/firebase',()=>({firestoreDb:{}}))
vi.mock('firebase/firestore',()=>({
 collection:vi.fn((...parts:unknown[])=>({parts})),doc:vi.fn((...parts:unknown[])=>({parts,id:'synthetic-note'})),
 onSnapshot:vi.fn((_ref:unknown,next:(snapshot:unknown)=>void)=>{next({docs:[]});return vi.fn()}),
 orderBy:vi.fn(),query:vi.fn(),setDoc:vi.fn(async()=>undefined),deleteDoc:vi.fn(async()=>undefined),
 serverTimestamp:vi.fn(()=> 'SERVER_TIMESTAMP')
}))
vi.mock('../lib/attachments',()=>({
 ATTACHMENT_LIMIT:10485760,ATTACHMENT_EXTENSIONS:['txt'],supportedAttachmentName:()=>true,uploadPrivateAttachment:vi.fn(async()=>({ticketId:'test-file',name:'test.txt',mime:'text/plain',size:4})),
 fetchPrivateAttachment:vi.fn(),deletePrivateNoteAttachment:vi.fn(),fileSizeLabel:()=> '4 B'
}))
describe('Saved messages',()=>{
 beforeEach(()=>vi.clearAllMocks())
 afterEach(()=>cleanup())
 it('saves a private text note for the signed-in account',async()=>{
   render(<SavedMessagesScreen uid="tester" onClose={vi.fn()}/>)
   fireEvent.change(screen.getByLabelText('Saved message'),{target:{value:'Private reminder'}})
   fireEvent.click(screen.getByRole('button',{name:'Save message'}))
   await waitFor(()=>expect(setDoc).toHaveBeenCalledWith(expect.anything(),{text:'Private reminder',createdAt:'SERVER_TIMESTAMP'}))
 })
 it('uploads a selected file through the verified private media service and saves the file reference',async()=>{
   render(<SavedMessagesScreen uid="tester" onClose={vi.fn()}/>)
   const file=new File(['test'],'test.txt',{type:'text/plain'})
   fireEvent.change(screen.getByLabelText('Choose saved attachment'),{target:{files:[file]}})
   expect(screen.getByText('test.txt')).toBeInTheDocument()
   fireEvent.click(screen.getByRole('button',{name:'Save message'}))
   await waitFor(()=>expect(uploadPrivateAttachment).toHaveBeenCalledWith(file,'tester','notes','tester','',expect.anything(),expect.anything()))
   await waitFor(()=>expect(setDoc).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({attachment:{ticketId:'test-file',name:'test.txt',mime:'text/plain',size:4}})))
 })
})
