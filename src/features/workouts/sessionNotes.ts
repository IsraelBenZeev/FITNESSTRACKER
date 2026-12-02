import type { Exercise, SessionForm } from './types'

/**
 * Per-exercise notes are kept inside the session's existing `notes` text column (no schema change).
 * Each exercise note is one line that carries the exercise id, so it can be matched back to its exercise:
 *
 *   <workout note>
 *
 *   הערות לתרגילים:
 *   [exercise:<exerciseId>] <exercise name>: <note>
 */
const HEADER = 'הערות לתרגילים:'
const LINE = /^\[exercise:([^\]\s]+)\]\s?(.*)$/

/** One line per note: line breaks inside a note become spaces so the id prefix stays at the start */
const oneLine = (text: string) => text.replace(/\s*\n+\s*/g, ' ').trim()

export function buildSessionNotes(form: SessionForm, exercises: Exercise[] | undefined): string {
  const perExercise = (exercises ?? [])
    .map((e) => {
      const note = oneLine(form.exercises?.[e.exerciseId]?.note ?? '')
      return note ? `[exercise:${e.exerciseId}] ${e.name_he || e.name}: ${note}` : null
    })
    .filter((line): line is string => !!line)
  const general = form.notes?.trim() ?? ''
  return [general, perExercise.length ? `${HEADER}\n${perExercise.join('\n')}` : ''].filter(Boolean).join('\n\n')
}

export interface ParsedSessionNotes {
  /** The workout's own note, without the exercise lines */
  general: string
  /** exerciseId → the exercise name as written when saved, and its note */
  byExercise: Record<string, { name: string; note: string }>
}

export function parseSessionNotes(notes: string | null | undefined): ParsedSessionNotes {
  const byExercise: ParsedSessionNotes['byExercise'] = {}
  const rest: string[] = []
  for (const line of (notes ?? '').split('\n')) {
    const m = line.match(LINE)
    if (m) {
      const body = m[2]
      const sep = body.indexOf(': ')
      byExercise[m[1]] = sep >= 0 ? { name: body.slice(0, sep).trim(), note: body.slice(sep + 2).trim() } : { name: '', note: body.trim() }
    } else if (line.trim() !== HEADER) {
      rest.push(line)
    }
  }
  return { general: rest.join('\n').trim(), byExercise }
}
