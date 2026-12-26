import {afterEach,describe,expect,it} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import MomentNotificationSettings from './MomentNotificationSettings'
describe('Moment notification preference',()=>{
 afterEach(()=>{cleanup();localStorage.clear()})
 it('is explicitly opted in per account with no OS permission or cross-account preference',()=>{
  const view=render(<MomentNotificationSettings uid="alice"/>)
  const box=screen.getByRole('checkbox',{name:'Show Moment alerts while Chater is open'})
  expect(box).not.toBeChecked();fireEvent.click(box);expect(box).toBeChecked()
  view.rerender(<MomentNotificationSettings uid="bob"/>);expect(screen.getByRole('checkbox')).not.toBeChecked()
  view.rerender(<MomentNotificationSettings uid="alice"/>);expect(screen.getByRole('checkbox')).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox'));expect(screen.getByRole('checkbox')).not.toBeChecked()
 })
})
