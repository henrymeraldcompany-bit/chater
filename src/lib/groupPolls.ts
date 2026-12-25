export type GroupPoll = {
  id: string
  question: string
  options: string[]
  createdBy: string
  createdAt: unknown
  closed: boolean
  votes: Record<string, number>
}

export function preparePoll(question: string, rawOptions: string[]) {
  const title = question.trim()
  const options = rawOptions.map(option => option.trim())
  if (!title || title.length > 200 || options.length < 2 || options.length > 5 ||
    options.some(option => !option || option.length > 80) ||
    new Set(options.map(option => option.toLowerCase())).size !== options.length) return null
  return {question:title, options}
}

export function readPoll(id: string, data: Record<string, unknown>): GroupPoll | null {
  if (typeof data.question !== 'string' || !Array.isArray(data.options) ||
    !data.options.every(option => typeof option === 'string') ||
    !preparePoll(data.question, data.options) || typeof data.createdBy !== 'string' ||
    typeof data.closed !== 'boolean') return null
  const options = data.options as string[]
  const votes = Object.fromEntries(Object.entries(data.votes && typeof data.votes === 'object' ? data.votes : {})
    .filter(([,index])=>Number.isInteger(index) && (index as number)>=0 && (index as number)<options.length)) as Record<string,number>
  return {id,question:data.question,options,createdBy:data.createdBy,createdAt:data.createdAt,closed:data.closed,votes}
}

export function pollResults(poll: GroupPoll, currentMemberIds: string[]) {
  const counts=poll.options.map(()=>0)
  const members=new Set(currentMemberIds)
  for(const [uid,index] of Object.entries(poll.votes)) {
    if(members.has(uid)&&Number.isInteger(index)&&index>=0&&index<counts.length) counts[index]++
  }
  return {counts,total:counts.reduce((a,b)=>a+b,0)}
}
