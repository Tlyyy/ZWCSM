import { exportBackup } from '../data/storage'
import type { LunchData } from '../domain/types'

export function download(data: LunchData, source: string) {
  const url = URL.createObjectURL(new Blob([exportBackup(data)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `午餐菜单-${source}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
