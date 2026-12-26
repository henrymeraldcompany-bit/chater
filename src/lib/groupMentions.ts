export type MentionMember = { id: string; name: string; username: string }
export type MentionToken = { start: number; end: number; query: string }
const validUsername = /^[a-z0-9_]{3,20}$/

// Restrict suggestions and highlighting to standalone @handles, not emails or URLs.
const boundary = (character: string) => !character || /[\s([{'"“‘]/u.test(character)

export function activeMention(text: string, caret: number): MentionToken | null {
  if (caret < 0 || caret > text.length) return null
  const prefix = text.slice(0, caret)
  const candidate = /@([a-zA-Z0-9_]{0,20})$/.exec(prefix)
  if (!candidate || !boundary(prefix[candidate.index - 1] || '')) return null
  const rest = /^[a-zA-Z0-9_]*/.exec(text.slice(caret))?.[0] || ''
  if (candidate[1].length + rest.length > 20) return null
  return { start: candidate.index, end: caret + rest.length, query: candidate[1].toLowerCase() }
}

export function mentionSuggestions(members: MentionMember[], uid: string, query: string) {
  return members.filter(member => member.id !== uid && validUsername.test(member.username) &&
    (member.username.startsWith(query) || member.name.toLowerCase().includes(query)))
    .sort((a, b) => Number(b.username.startsWith(query)) - Number(a.username.startsWith(query)) ||
      a.username.localeCompare(b.username)).slice(0, 6)
}

export function insertMention(text: string, token: MentionToken, username: string) {
  if (!validUsername.test(username)) return { text, caret: token.end }
  const suffix = text.slice(token.end)
  const separator = !suffix || !/^\s|^[.,!?;:)\]}]/.test(suffix) ? ' ' : ''
  const insertion = '@' + username + separator
  const result = text.slice(0, token.start) + insertion + suffix
  return result.length <= 4000 ? { text: result, caret: token.start + insertion.length } : { text, caret: token.end }
}

export function mentionParts(text: string, members: MentionMember[]) {
  const byUsername = new Map(members.filter(member => validUsername.test(member.username)).map(member => [member.username, member.id]))
  const parts: { text: string; memberId?: string }[] = []
  let start = 0
  for (const match of text.matchAll(/@([a-zA-Z0-9_]+)/g)) {
    const index = match.index
    const id = byUsername.get(match[1].toLowerCase())
    if (!id || !boundary(text[index - 1] || '') || /[\w@/]/.test(text[index + match[0].length] || '')) continue
    if (index > start) parts.push({ text: text.slice(start, index) })
    parts.push({ text: match[0], memberId: id })
    start = index + match[0].length
  }
  if (start < text.length) parts.push({ text: text.slice(start) })
  return parts
}

/** Exact handles only; same boundaries as mentionParts. No email, URL,
 * partial, or invalid username is sent to the public claim lookup. */
export function explicitMentionHandles(text:string) {
 const handles:string[]=[]
 for(const match of text.matchAll(/@([a-zA-Z0-9_]+)/g)){
  const index=match.index,handle=match[1].toLowerCase()
  if(validUsername.test(handle)&&boundary(text[index-1]||'')&&!/[\w@/]/.test(text[index+match[0].length]||''))handles.push(handle)
 }
 return handles
}
