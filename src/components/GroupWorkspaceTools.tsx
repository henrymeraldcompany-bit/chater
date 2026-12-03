import { useEffect, useState, type FormEvent } from 'react'
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc,
  onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc
} from 'firebase/firestore'
import { CalendarDays, Check, ClipboardList, ExternalLink, Link2, Plus, Trash2, X } from 'lucide-react'
import { firestoreDb } from '../lib/firebase'

type WorkspaceTab = 'polls' | 'events' | 'tasks' | 'links'
type GroupPoll = { id: string; question: string; options: string[]; createdBy: string }
type GroupEvent = { id: string; title: string; description: string; startsAt: string; location: string; attendeeIds: string[]; createdBy: string }
type GroupTask = { id: string; title: string; details: string; dueAt: string; completed: boolean; createdBy: string }
type GroupLink = { id: string; title: string; url: string; createdBy: string }

function dateLabel(value: string): string {
  if (!value) return 'No date set'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString()
}

function readText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export default function GroupWorkspaceTools({
  groupId, userId, displayName, isAdmin, onClose
}: {
  groupId: string
  userId: string
  displayName: string
  isAdmin: boolean
  onClose: () => void
}) {
  const [tab, setTab] = useState<WorkspaceTab>('polls')
  const [polls, setPolls] = useState<GroupPoll[]>([])
  const [events, setEvents] = useState<GroupEvent[]>([])
  const [tasks, setTasks] = useState<GroupTask[]>([])
  const [links, setLinks] = useState<GroupLink[]>([])
  const [voteStats, setVoteStats] = useState<Record<string, { counts: number[]; myVote: number | null }>>({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [eventTitle, setEventTitle] = useState('')
  const [eventDescription, setEventDescription] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [eventLocation, setEventLocation] = useState('')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDetails, setTaskDetails] = useState('')
  const [taskDue, setTaskDue] = useState('')
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  useEffect(() => {
    const db = firestoreDb
    if (!db) return
    const stopPolls = onSnapshot(
      query(collection(db, 'groups', groupId, 'polls'), orderBy('createdAt', 'desc')),
      snapshot => setPolls(snapshot.docs.map(item => {
        const data = item.data()
        return {
          id: item.id,
          question: readText(data.question),
          options: Array.isArray(data.options) ? data.options.filter((item): item is string => typeof item === 'string') : [],
          createdBy: readText(data.createdBy)
        }
      })),
      () => setNotice('Polls could not load. Publish the latest Firestore rules and try again.')
    )
    const stopEvents = onSnapshot(
      query(collection(db, 'groups', groupId, 'events'), orderBy('startsAt', 'asc')),
      snapshot => setEvents(snapshot.docs.map(item => {
        const data = item.data()
        return {
          id: item.id,
          title: readText(data.title),
          description: readText(data.description),
          startsAt: readText(data.startsAt),
          location: readText(data.location),
          attendeeIds: Array.isArray(data.attendeeIds) ? data.attendeeIds.filter((id): id is string => typeof id === 'string') : [],
          createdBy: readText(data.createdBy)
        }
      })),
      () => setNotice('Group events could not load. Check your connection and Firestore Rules.')
    )
    const stopTasks = onSnapshot(
      query(collection(db, 'groups', groupId, 'tasks'), orderBy('createdAt', 'desc')),
      snapshot => setTasks(snapshot.docs.map(item => {
        const data = item.data()
        return {
          id: item.id,
          title: readText(data.title),
          details: readText(data.details),
          dueAt: readText(data.dueAt),
          completed: data.completed === true,
          createdBy: readText(data.createdBy)
        }
      })),
      () => setNotice('Group tasks could not load. Check your connection and Firestore Rules.')
    )
    const stopLinks = onSnapshot(
      query(collection(db, 'groups', groupId, 'sharedLinks'), orderBy('createdAt', 'desc')),
      snapshot => setLinks(snapshot.docs.map(item => {
        const data = item.data()
        return { id: item.id, title: readText(data.title), url: readText(data.url), createdBy: readText(data.createdBy) }
      })),
      () => setNotice('Shared links could not load. Check your connection and Firestore Rules.')
    )
    return () => { stopPolls(); stopEvents(); stopTasks(); stopLinks() }
  }, [groupId])

  useEffect(() => {
    const db = firestoreDb
    if (!db || !polls.length) { setVoteStats({}); return }
    const stops = polls.map(poll => onSnapshot(
      collection(db, 'groups', groupId, 'polls', poll.id, 'votes'),
      snapshot => {
        const counts = poll.options.map(() => 0)
        let myVote: number | null = null
        snapshot.docs.forEach(item => {
          const vote = item.data()
          const index = vote.optionIndex
          if (typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < counts.length) {
            counts[index] += 1
            if (item.id === userId) myVote = index
          }
        })
        setVoteStats(current => ({ ...current, [poll.id]: { counts, myVote } }))
      },
      () => setNotice('Poll results could not load. Check the group vote rules.')
    ))
    return () => stops.forEach(stop => stop())
  }, [groupId, userId, polls])

  const createPoll = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanQuestion = question.trim()
    const cleanOptions = options.map(item => item.trim()).filter(Boolean)
    if (!firestoreDb || !cleanQuestion || cleanQuestion.length > 180 || cleanOptions.length < 2 || cleanOptions.length > 6) return
    if (new Set(cleanOptions).size !== cleanOptions.length) { setNotice('Each poll option must be different.'); return }
    setBusy(true)
    setNotice('')
    try {
      await addDoc(collection(firestoreDb, 'groups', groupId, 'polls'), {
        question: cleanQuestion, options: cleanOptions, createdBy: userId, createdAt: serverTimestamp()
      })
      setQuestion('')
      setOptions(['', ''])
      setNotice('Poll created for the group.')
    } catch {
      setNotice('The poll could not be created. Publish the latest Firestore Rules and retry.')
    } finally { setBusy(false) }
  }

  const vote = async (poll: GroupPoll, optionIndex: number) => {
    if (!firestoreDb || optionIndex < 0 || optionIndex >= poll.options.length || voteStats[poll.id]?.myVote === optionIndex) return
    setBusy(true)
    try {
      await setDoc(doc(firestoreDb, 'groups', groupId, 'polls', poll.id, 'votes', userId), {
        userId, optionIndex, updatedAt: serverTimestamp()
      })
      setNotice('Your vote has been saved.')
    } catch {
      setNotice('Your vote could not be saved. Check that you are still a group member.')
    } finally { setBusy(false) }
  }

  const createEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!firestoreDb || !eventTitle.trim() || !eventDate) return
    const start = new Date(eventDate)
    if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
      setNotice('Choose a future date and time for the event.')
      return
    }
    setBusy(true)
    try {
      await addDoc(collection(firestoreDb, 'groups', groupId, 'events'), {
        title: eventTitle.trim().slice(0, 80),
        description: eventDescription.trim().slice(0, 300),
        startsAt: start.toISOString(),
        location: eventLocation.trim().slice(0, 120),
        attendeeIds: [],
        createdBy: userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
      setEventTitle('')
      setEventDescription('')
      setEventDate('')
      setEventLocation('')
      setNotice('Group event created.')
    } catch {
      setNotice('The event could not be created. Check your group membership and Firestore Rules.')
    } finally { setBusy(false) }
  }

  const toggleAttendance = async (item: GroupEvent) => {
    if (!firestoreDb) return
    setBusy(true)
    try {
      const attending = item.attendeeIds.includes(userId)
      await updateDoc(doc(firestoreDb, 'groups', groupId, 'events', item.id), {
        attendeeIds: attending ? arrayRemove(userId) : arrayUnion(userId),
        updatedAt: serverTimestamp()
      })
    } catch {
      setNotice('Your RSVP could not be saved. Check that the latest group event rules are published.')
    } finally { setBusy(false) }
  }

  const createTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!firestoreDb || !taskTitle.trim()) return
    setBusy(true)
    try {
      await addDoc(collection(firestoreDb, 'groups', groupId, 'tasks'), {
        title: taskTitle.trim().slice(0, 100),
        details: taskDetails.trim().slice(0, 400),
        dueAt: taskDue ? new Date(taskDue).toISOString() : '',
        completed: false,
        createdBy: userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
      setTaskTitle('')
      setTaskDetails('')
      setTaskDue('')
      setNotice('Task added to the group list.')
    } catch {
      setNotice('The group task could not be added. Check your group permissions and Firestore Rules.')
    } finally { setBusy(false) }
  }

  const toggleTask = async (item: GroupTask) => {
    if (!firestoreDb) return
    setBusy(true)
    try {
      await updateDoc(doc(firestoreDb, 'groups', groupId, 'tasks', item.id), {
        completed: !item.completed, updatedAt: serverTimestamp()
      })
    } catch {
      setNotice('Task status could not be updated.')
    } finally { setBusy(false) }
  }

  const removeTask = async (item: GroupTask) => {
    if (!firestoreDb || (item.createdBy !== userId && !isAdmin)) return
    setBusy(true)
    try {
      await deleteDoc(doc(firestoreDb, 'groups', groupId, 'tasks', item.id))
    } catch {
      setNotice('The task could not be removed.')
    } finally { setBusy(false) }
  }

  const shareLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!firestoreDb || !linkTitle.trim()) return
    let safeUrl = ''
    try {
      const parsed = new URL(linkUrl.trim())
      if (parsed.protocol !== 'https:') throw new Error('https required')
      safeUrl = parsed.href
    } catch {
      setNotice('Enter a complete secure HTTPS link.')
      return
    }
    setBusy(true)
    try {
      await addDoc(collection(firestoreDb, 'groups', groupId, 'sharedLinks'), {
        title: linkTitle.trim().slice(0, 100),
        url: safeUrl.slice(0, 2000),
        createdBy: userId,
        createdAt: serverTimestamp()
      })
      setLinkTitle('')
      setLinkUrl('')
      setNotice('The link has been shared with the group.')
    } catch {
      setNotice('The link could not be shared. Check your group membership and Firestore Rules.')
    } finally { setBusy(false) }
  }

  const removeLink = async (item: GroupLink) => {
    if (!firestoreDb || (item.createdBy !== userId && !isAdmin)) return
    setBusy(true)
    try {
      await deleteDoc(doc(firestoreDb, 'groups', groupId, 'sharedLinks', item.id))
    } catch {
      setNotice('This shared link could not be removed.')
    } finally { setBusy(false) }
  }

  const tabs: { id: WorkspaceTab; label: string }[] = [
    { id: 'polls', label: 'Polls' }, { id: 'events', label: 'Events' },
    { id: 'tasks', label: 'Tasks' }, { id: 'links', label: 'Links & docs' }
  ]

  return <div className="group-tools-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="group-tools-panel" role="dialog" aria-modal="true" aria-label="Group workspace tools">
      <header className="group-tools-header">
        <div><p className="eyebrow">CHATER GROUP WORKSPACE</p><h2>Tools for {displayName}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close group tools"><X size={20}/></button>
      </header>
      <nav className="group-tools-tabs" aria-label="Group workspace sections">
        {tabs.map(item => <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setNotice('') }}>{item.label}</button>)}
      </nav>
      {notice && <p className="group-tools-notice" role="status">{notice}</p>}

      {tab === 'polls' && <section className="group-tools-content">
        <form className="group-tools-form" onSubmit={createPoll}>
          <strong>Create a poll</strong>
          <label>Question<input value={question} onChange={event => setQuestion(event.target.value)} maxLength={180} required placeholder="What should the group decide?"/></label>
          {options.map((value, index) => <label key={index}>Option {index + 1}<input value={value} onChange={event => setOptions(current => current.map((item, i) => i === index ? event.target.value : item))} maxLength={80} placeholder={'Choice ' + (index + 1)} /></label>)}
          <div className="group-tools-form-actions">
            <button type="button" className="text-button" disabled={options.length >= 6} onClick={() => setOptions(current => [...current, ''])}>Add option</button>
            {options.length > 2 && <button type="button" className="text-button" onClick={() => setOptions(current => current.slice(0, -1))}>Remove last option</button>}
            <button type="submit" className="primary-button" disabled={busy || !question.trim() || options.filter(item => item.trim()).length < 2}><Plus size={15}/>Create poll</button>
          </div>
        </form>
        <div className="group-tools-list">
          {polls.length === 0 ? <p className="group-tools-empty">No polls yet. Create the first group poll above.</p> : polls.map(poll => {
            const stats = voteStats[poll.id] || { counts: poll.options.map(() => 0), myVote: null }
            const total = stats.counts.reduce((sum, count) => sum + count, 0)
            return <article className="group-tools-card" key={poll.id}>
              <strong>{poll.question}</strong>
              <small>{total} {total === 1 ? 'vote' : 'votes'}</small>
              <div className="group-poll-options">{poll.options.map((option, index) => {
                const count = stats.counts[index] || 0
                const percentage = total ? Math.round(count / total * 100) : 0
                return <button type="button" key={option + index} className={stats.myVote === index ? 'selected' : ''} disabled={busy} onClick={() => void vote(poll, index)}>
                  <span>{option}</span><b>{count} · {percentage}%</b><i style={{ width: percentage + '%' }}/>
                </button>
              })}</div>
              {stats.myVote !== null && <small>Your vote is recorded. You can change it by selecting another option.</small>}
            </article>
          })}
        </div>
      </section>}

      {tab === 'events' && <section className="group-tools-content">
        <form className="group-tools-form" onSubmit={createEvent}>
          <strong>Plan a group event</strong>
          <label>Event name<input value={eventTitle} onChange={event => setEventTitle(event.target.value)} maxLength={80} required placeholder="e.g. Project meeting"/></label>
          <label>Date and time<input type="datetime-local" value={eventDate} onChange={event => setEventDate(event.target.value)} required/></label>
          <label>Location or meeting link<input value={eventLocation} onChange={event => setEventLocation(event.target.value)} maxLength={120} placeholder="Where will it happen?"/></label>
          <label>Description<textarea value={eventDescription} onChange={event => setEventDescription(event.target.value)} maxLength={300} rows={2} placeholder="Add details for the group"/></label>
          <button type="submit" className="primary-button" disabled={busy || !eventTitle.trim() || !eventDate}><CalendarDays size={16}/>Create event</button>
        </form>
        <div className="group-tools-list">
          {events.length === 0 ? <p className="group-tools-empty">No upcoming events. Add a group event above.</p> : events.map(item => {
            const going = item.attendeeIds.includes(userId)
            return <article className="group-tools-card" key={item.id}>
              <strong>{item.title}</strong><small>{dateLabel(item.startsAt)}</small>
              {item.location && <p>{item.location}</p>}
              {item.description && <p>{item.description}</p>}
              <div className="group-tools-card-actions"><span>{item.attendeeIds.length} going</span><button type="button" className={going ? 'secondary-button' : 'primary-button'} disabled={busy} onClick={() => void toggleAttendance(item)}>{going ? 'Cancel RSVP' : 'I’m going'}</button></div>
            </article>
          })}
        </div>
      </section>}

      {tab === 'tasks' && <section className="group-tools-content">
        <form className="group-tools-form" onSubmit={createTask}>
          <strong>Shared task list</strong>
          <label>Task<input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} maxLength={100} required placeholder="What needs to get done?"/></label>
          <label>Details<textarea value={taskDetails} onChange={event => setTaskDetails(event.target.value)} maxLength={400} rows={2} placeholder="Optional instructions"/></label>
          <label>Due date<input type="datetime-local" value={taskDue} onChange={event => setTaskDue(event.target.value)}/></label>
          <button type="submit" className="primary-button" disabled={busy || !taskTitle.trim()}><ClipboardList size={16}/>Add task</button>
        </form>
        <div className="group-tools-list">
          {tasks.length === 0 ? <p className="group-tools-empty">No tasks yet. Add the first shared task.</p> : tasks.map(item => <article className={'group-tools-card group-task-card' + (item.completed ? ' completed' : '')} key={item.id}>
            <label className="group-task-check"><input type="checkbox" checked={item.completed} disabled={busy} onChange={() => void toggleTask(item)}/><span><strong>{item.title}</strong>{item.details && <small>{item.details}</small>}{item.dueAt && <small>Due {dateLabel(item.dueAt)}</small>}</span></label>
            {(item.createdBy === userId || isAdmin) && <button type="button" className="icon-button" aria-label={'Remove task ' + item.title} disabled={busy} onClick={() => void removeTask(item)}><Trash2 size={16}/></button>}
          </article>)}
        </div>
      </section>}

      {tab === 'links' && <section className="group-tools-content">
        <form className="group-tools-form" onSubmit={shareLink}>
          <strong>Share a link or document URL</strong>
          <label>Title<input value={linkTitle} onChange={event => setLinkTitle(event.target.value)} maxLength={100} required placeholder="What is this link?"/></label>
          <label>Secure link<input type="url" value={linkUrl} onChange={event => setLinkUrl(event.target.value)} maxLength={2000} required placeholder="https://…"/></label>
          <button type="submit" className="primary-button" disabled={busy || !linkTitle.trim() || !linkUrl.trim()}><Link2 size={16}/>Share link</button>
        </form>
        <div className="group-tools-list">
          {links.length === 0 ? <p className="group-tools-empty">No shared links yet.</p> : links.map(item => <article className="group-tools-card group-shared-link" key={item.id}>
            <div><strong>{item.title}</strong><a href={item.url} target="_blank" rel="noopener noreferrer">{item.url}<ExternalLink size={14}/></a></div>
            {(item.createdBy === userId || isAdmin) && <button type="button" className="icon-button" aria-label={'Remove shared link ' + item.title} disabled={busy} onClick={() => void removeLink(item)}><Trash2 size={16}/></button>}
          </article>)}
        </div>
      </section>}
      <footer className="group-tools-footer"><Check size={14}/> Changes are shared live with current group members.</footer>
    </section>
  </div>
}
