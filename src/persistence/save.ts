import { SAAS_MVP_HOURS, SCHEMA_VERSION } from '../engine/config'
import { generateSaasMvpTasks, saasTasksForProduct } from '../engine/SaasTasksEngine'
import type { Application, GameState, InterviewStage, SaasProduct, SaveBlob } from '../engine/types'

const IDB_NAME = 'vibecoder'
const IDB_STORE = 'saves'
const LOCAL_KEY = 'vibecoder-save-v1'

/** Раздел 17.3 ТЗ: заявки без этапов получают один пройденный/проваленный этап по старому resolution. */
function migrateApplication(application: Application): Application {
  if (Array.isArray(application.stages) && application.stages.length > 0) return application
  const oldStatus = application.status
  const played = oldStatus === 'offered' || oldStatus === 'rejected' || oldStatus === 'interviewed'
  const stage: InterviewStage = {
    kind: 'tech_talk',
    hours: 2,
    status: played ? (oldStatus === 'rejected' ? 'failed' : 'passed') : 'pending',
  }
  return {
    ...application,
    stages: [stage],
    currentStageIndex: played ? 1 : 0,
  }
}

function migrateState(state: Partial<GameState> & Record<string, unknown>): GameState {
  const migrated = { ...state } as GameState
  migrated.schemaVersion = SCHEMA_VERSION
  const applications = Array.isArray(state.applications) ? (state.applications as Application[]) : []
  migrated.applications = applications.map(migrateApplication)
  if (!Array.isArray(state.processedOperationIds)) migrated.processedOperationIds = []
  if (!Array.isArray(state.committedInterviewHours)) migrated.committedInterviewHours = []
  // Схема 3 (этап 2): рабочие задачи, committed-часы задач и счётчики исходов для RiskEngine.
  if (!Array.isArray(state.weekTasks)) migrated.weekTasks = []
  if (!Array.isArray(state.committedTaskHours)) migrated.committedTaskHours = []
  if (!state.weeklyTaskOutcomes || typeof state.weeklyTaskOutcomes !== 'object') migrated.weeklyTaskOutcomes = {}
  // Схема 4 (этап 4): идемпотентность событий недели и применённые события для отчёта (ТЗ 9.4).
  if (!Array.isArray(state.processedEventIds)) migrated.processedEventIds = []
  if (!Array.isArray(state.weekAppliedEvents)) migrated.weekAppliedEvents = []
  // Схема 5: прогресс MVP — выполненные задачи SaaS вместо еженедельного слива часов (ТЗ B.2–B.3).
  if (!Array.isArray(state.saasTasks)) migrated.saasTasks = []
  migrateSaasMvpTasks(migrated)
  return migrated
}

/**
 * Схема 4 → 5: у продуктов в разработке генерируется очередь задач MVP из оставшихся часов.
 * Если часы уже выработаны, но продукт не запущен (старый триггер требовал ещё и токены),
 * задач не остаётся — по ТЗ B.4 «все задачи выполнены» MVP запускается сразу.
 */
function migrateSaasMvpTasks(state: GameState): void {
  const tasks = [...state.saasTasks]
  const products = Array.isArray(state.saas) ? state.saas : []
  for (const product of products as SaasProduct[]) {
    if (product.launched || product.sold) continue
    if (saasTasksForProduct(tasks, product.name).length > 0) continue
    const remaining = Math.max(0, SAAS_MVP_HOURS - product.hoursInvested)
    if (remaining === 0) {
      state.saas = state.saas.map((item) => (item.id === product.id ? { ...item, launched: true } : item))
      continue
    }
    tasks.push(...generateSaasMvpTasks(product, remaining))
    if (state.weekPlan?.saasHours) delete state.weekPlan.saasHours[product.id]
  }
  state.saasTasks = tasks
}

export function migrateSave(raw: unknown): SaveBlob | null {
  if (!raw || typeof raw !== 'object') return null
  const blob = raw as Partial<SaveBlob>
  if (!blob.state || typeof blob.state !== 'object') return null
  const version = blob.state.schemaVersion ?? 0
  if (version === SCHEMA_VERSION) return blob as SaveBlob
  // Схемы 1–4 — до разделения задач MVP SaaS (ТЗ B.2, схема 5).
  if (version >= 1 && version < SCHEMA_VERSION)
    return { ...blob, state: migrateState(blob.state as Partial<GameState> & Record<string, unknown>) } as SaveBlob
  return null
}

export async function writeIndexedSave(blob: SaveBlob): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(blob, 'slot')
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => reject(tx.error)
    }
  })
}

export async function readIndexedSave(): Promise<SaveBlob | null> {
  if (typeof indexedDB === 'undefined') return null
  return new Promise((resolve) => {
    const request = indexedDB.open(IDB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
    }
    request.onerror = () => resolve(null)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(IDB_STORE, 'readonly')
      const get = tx.objectStore(IDB_STORE).get('slot')
      get.onsuccess = () => {
        db.close()
        resolve(migrateSave(get.result))
      }
      get.onerror = () => {
        db.close()
        resolve(null)
      }
    }
  })
}

export const SAVE_LOCAL_KEY = LOCAL_KEY
