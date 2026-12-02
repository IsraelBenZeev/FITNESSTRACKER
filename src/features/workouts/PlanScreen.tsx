import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Dumbbell, LogOut } from 'lucide-react'
import { usePlan } from './hooks'
import type { Plan } from './types'
import { CloseButton, Loading } from './ui/primitives'
import { WorkoutTimer } from './ui/controls'
import { ConfirmDialog } from '../../ui/ConfirmDialog'
import { triggerFeedback } from '../../store/uiStore'
import { draftStore, shouldShowWorkoutBubble, useDraftStore, type SessionExitMode, type WorkoutDraft } from './draftStore'
import { BUBBLE_SIZE, bottomBubblePosition, getBubbleFrame, useWindowSize } from './ActiveWorkoutBubble'
import { ReviewPlan } from './review/ReviewPlan'
import { ActiveSession } from './session/ActiveSession'
import { useBbUserId } from '../nutrition/hooks'

/**
 * Plan screen — BodyBuddy-Client/src/Features/workoutsPlans/session/SessionManager.tsx:
 * header, then the plan review or the active workout. Minimize shrinks the screen into the floating bubble.
 */
export function PlanScreen() {
  const { planId = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const userId = useBbUserId()
  const { data: plan, isLoading, isSuccess } = usePlan(planId)
  const metrics = useWindowSize()
  const bubblePosition = useDraftStore((s) => s.bubblePosition)

  const pickResumeDraft = useCallback((): WorkoutDraft | null => {
    const d = draftStore.get().draft
    return d && d.planId === planId && d.userId === userId ? d : null
  }, [planId, userId])

  const [resumeDraft] = useState(() => (params.get('resume') === '1' ? pickResumeDraft() : null))
  const [sessionDraft, setSessionDraft] = useState<WorkoutDraft | null>(resumeDraft)
  const [isStart, setIsStart] = useState(!!resumeDraft)
  const [startedAt, setStartedAt] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)
  const exitModeRef = useRef<SessionExitMode>('save')
  const [prompt, setPrompt] = useState<{ kind: 'samePlan' | 'otherPlan'; draft: WorkoutDraft } | null>(null)
  const [exitOpen, setExitOpen] = useState(false)

  // minimize ⇄ bubble: 1 = shrunk into the bubble, 0 = full screen
  const [shrink, setShrink] = useState(resumeDraft ? 1 : 0)
  useEffect(() => {
    if (!resumeDraft || !plan) return
    const id = requestAnimationFrame(() => setShrink(0))
    return () => cancelAnimationFrame(id)
  }, [resumeDraft, plan])

  const frame = getBubbleFrame(bubblePosition, metrics)
  const tx = frame.x + BUBBLE_SIZE / 2 - metrics.width / 2
  const ty = frame.y + BUBBLE_SIZE / 2 - metrics.height / 2
  const scale = 1 - (1 - BUBBLE_SIZE / Math.max(metrics.width, 1)) * shrink

  const goBack = useCallback(() => {
    if (window.history.length > 1) navigate(-1)
    else navigate('/workout', { replace: true })
  }, [navigate])

  const handleMinimize = useCallback(() => {
    exitModeRef.current = 'minimize'
    // the bubble always lands at the bottom (it can still be dragged up afterwards)
    draftStore.setBubblePosition(bottomBubblePosition(draftStore.get().bubblePosition, metrics))
    setShrink(1)
    setTimeout(goBack, 380)
  }, [goBack, metrics])

  const handleExitWithoutSaving = useCallback(() => {
    exitModeRef.current = 'discard'
    if (draftStore.get().draft?.planId === planId) draftStore.clearDraft()
  }, [planId])

  const startFresh = useCallback(() => { setSessionDraft(null); setIsStart(true) }, [])

  const handleStart = useCallback(() => {
    const existing = draftStore.get().draft
    if (!existing || existing.userId !== userId || !shouldShowWorkoutBubble(existing)) { startFresh(); return }
    setPrompt({ kind: existing.planId === planId ? 'samePlan' : 'otherPlan', draft: existing })
  }, [planId, startFresh, userId])

  // the plan was deleted under an open workout
  useEffect(() => {
    if (!isSuccess || plan) return
    if (draftStore.get().draft?.planId === planId) {
      draftStore.clearDraft()
      triggerFeedback('תוכנית האימון נמחקה, ולכן האימון שלא הסתיים בוטל', 'failed')
    }
    navigate('/workout', { replace: true })
  }, [isSuccess, plan, planId, navigate])

  if (isLoading || !plan) {
    return <div className="flex h-[100dvh] items-center justify-center bg-background-1200"><Loading size={96} /></div>
  }

  return (
    <div
      className="fixed inset-0 z-10 flex flex-col overflow-hidden bg-background-900 transition-[transform,opacity,border-radius] duration-[380ms] ease-[cubic-bezier(0.5,0,0.75,0)] motion-reduce:transition-none"
      style={{
        transform: `translate(${tx * shrink}px, ${ty * shrink}px) scale(${scale})`,
        opacity: shrink < 0.6 ? 1 : 1 - (shrink - 0.6) / 0.4,
        borderRadius: shrink * 48,
      }}
    >
      {/* One row: timer · plan title · minimize / close */}
      <header className={`relative z-20 flex items-center gap-2 border-b border-background-1200 px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+10px)] ${locked ? 'pointer-events-none opacity-35' : ''}`}>
        {isStart && startedAt ? <WorkoutTimer startedAt={startedAt} /> : null}
        <PlanTitle title={plan.title} />
        {isStart && <CloseButton kind="minimize" onPress={handleMinimize} label="מזער את האימון" />}
        <CloseButton onPress={() => (isStart ? setExitOpen(true) : goBack())} label={isStart ? 'צא מהאימון' : 'סגור'} />
      </header>

      {!isStart && <ReviewPlan plan={plan as Plan} onStart={handleStart} />}
      {isStart && (
        <ActiveSession
          plan={plan as Plan}
          initialDraft={sessionDraft}
          exitModeRef={exitModeRef}
          onFinished={() => setIsStart(false)}
          onLockChange={setLocked}
          onStartedAt={setStartedAt}
        />
      )}

      <ConfirmDialog
        visible={exitOpen}
        title="יציאה מהאימון"
        message="האם אתה בטוח שברצונך לצאת? ההתקדמות לא תישמר."
        icon={LogOut}
        confirmLabel="צא"
        cancelLabel="המשך אימון"
        onConfirm={() => { setExitOpen(false); handleExitWithoutSaving(); goBack() }}
        onCancel={() => setExitOpen(false)}
      />
      <ConfirmDialog
        visible={prompt?.kind === 'samePlan'}
        variant="info"
        title="יש לך אימון שלא הסתיים"
        message="התחלת את האימון הזה ולא סיימת אותו. להמשיך מאיפה שעצרת או להתחיל מחדש?"
        icon={Dumbbell}
        confirmLabel="המשך אימון"
        onConfirm={() => { const d = prompt?.draft ?? null; setPrompt(null); setSessionDraft(d); setIsStart(true) }}
        onCancel={() => setPrompt(null)}
        secondaryAction={{ label: 'התחל מחדש', tone: 'danger', onPress: () => { setPrompt(null); draftStore.clearDraft(); startFresh() } }}
      />
      <ConfirmDialog
        visible={prompt?.kind === 'otherPlan'}
        title="יש לך אימון פתוח"
        message={`האימון "${prompt?.draft.planTitle ?? ''}" עדיין לא הסתיים. התחלת אימון חדש תמחק אותו.`}
        icon={Dumbbell}
        confirmLabel="התחל אימון חדש"
        onConfirm={() => { setPrompt(null); draftStore.clearDraft(); startFresh() }}
        onCancel={() => setPrompt(null)}
      />
    </div>
  )
}

/** The plan name in the header row — truncated to fit; tapping it shows the full name in a tooltip below */
function PlanTitle({ title }: { title: string }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => setOpen(false), 4000)
    const close = (e?: Event) => { if (!(e?.target instanceof Node && wrap.current?.contains(e.target))) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    // any tap elsewhere closes it (deferred so the opening tap doesn't)
    const id = setTimeout(() => window.addEventListener('pointerdown', close), 0)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      clearTimeout(id)
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrap} className="relative flex min-w-0 flex-1 justify-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-describedby={open ? 'plan-title-tip' : undefined}
        className="min-w-0 max-w-full rounded-lg px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-lime-500"
      >
        <h1 className="typo-h3 truncate text-center text-lime-500">{title}</h1>
      </button>
      {open && (
        <div
          id="plan-title-tip"
          role="tooltip"
          className="absolute top-full z-30 mt-2.5 w-max max-w-[min(280px,80vw)] animate-[pageEnter_0.15s_ease] rounded-xl border border-lime-500/30 bg-background-800 px-3.5 py-2 shadow-lg shadow-black"
        >
          <span aria-hidden className="absolute -top-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-lime-500/30 bg-background-800" />
          <span className="typo-body-primary relative block break-words text-center text-heading">{title}</span>
        </div>
      )}
    </div>
  )
}
