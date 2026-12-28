import type { Contract, MeetingConflict, ScheduledMeeting } from './types'
import type { Rng } from './rng'

export function scheduleMeetings(contracts: Contract[], rng: Rng): ScheduledMeeting[] {
  const meetings: ScheduledMeeting[] = []
  for (const contract of contracts) {
    if (contract.terminated) continue
    const count = Math.max(0, Math.round(contract.meetingsPerWeek))
    for (let index = 0; index < count; index += 1) {
      const day = rng.int(5)
      const startHour = contract.earlyMeetings ? 7 : 9 + rng.int(8)
      meetings.push({
        id: `${contract.id}-m${index}-${day}-${startHour}`,
        contractId: contract.id,
        companyName: contract.companyName,
        day,
        startHour,
        durationHours: contract.meetingDurationHours,
      })
    }
  }
  return meetings
}

export function findConflicts(meetings: ScheduledMeeting[]): MeetingConflict[] {
  const conflicts: MeetingConflict[] = []
  const byDay = new Map<number, ScheduledMeeting[]>()
  for (const meeting of meetings) {
    const list = byDay.get(meeting.day) ?? []
    list.push(meeting)
    byDay.set(meeting.day, list)
  }
  for (const [day, list] of byDay) {
    const sorted = [...list].sort((a, b) => a.startHour - b.startHour)
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        const a = sorted[i]
        const b = sorted[j]
        const overlap = a.startHour < b.startHour + b.durationHours && b.startHour < a.startHour + a.durationHours
        if (!overlap) continue
        conflicts.push({
          day,
          meetingIds: [a.id, b.id],
          contractIds: [a.contractId, b.contractId],
        })
      }
    }
  }
  return conflicts
}

export function missedMeetingIds(conflicts: MeetingConflict[]): string[] {
  const missed = new Set<string>()
  for (const conflict of conflicts) missed.add(conflict.meetingIds[1])
  return [...missed]
}
