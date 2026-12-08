import type { AppData } from '../types'
import { createInitialData, migrateAppData, parseBackup } from '../utils/finance'

const STORAGE_KEY = 'kakeibo-os-data-v1'

export const loadData = (): AppData => {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return createInitialData()
  try {
    return migrateAppData(parseBackup(raw))
  } catch (error) {
    console.error('保存データを読み込めませんでした。', error)
    throw new Error('保存データが壊れているため読み込めません。設定からJSONバックアップを復元してください。')
  }
}

export const saveData = (data: AppData) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export const replaceData = (data: AppData) => {
  saveData(migrateAppData(data))
}
