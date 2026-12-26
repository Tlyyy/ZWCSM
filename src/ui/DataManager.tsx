import { Cloud, CloudDownload, CloudUpload, Download, FileUp, HardDrive } from 'lucide-react'
import { useRef, useState } from 'react'
import { download } from './download'
import { importBackup } from '../data/storage'
import type { LunchData } from '../domain/types'
import { pull, push } from '../sync/client'
import { Modal } from './common'
import './data-manager.css'

interface Props {
  data: LunchData
  replace: (next: LunchData) => boolean
  notify: (text: string) => void
  onClose: () => void
  revision: string | null
  setRevision: (rev: string | null) => void
}

type Preview =
  | { kind: 'file'; data: LunchData; revision: null }
  | { kind: 'pull'; data: LunchData; revision: string }
  | { kind: 'push'; data: LunchData | null; revision: string | null }

function summary(data: LunchData | null) {
  return data ? `${data.dishes.length} 道菜 · ${data.meals.length} 条记录` : '暂无数据'
}

export default function DataManager({ data, replace, notify, onClose, revision, setRevision }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [token, setToken] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const upload = preview?.kind === 'push'
  const conflict = upload && preview.revision !== null && preview.revision !== revision
  const source = preview?.kind === 'file' ? '备份' : '云端'

  async function run(status: string, action: () => Promise<void>) {
    setError('')
    setBusy(status)
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败，请重试。')
    } finally {
      setBusy('')
    }
  }

  function checkCloud(direction: 'push' | 'pull') {
    void run('正在读取云端数据…', async () => {
      const remote = await pull(token)
      if (direction === 'push') {
        setPreview({ kind: 'push', ...remote })
      } else if (remote.data && remote.revision) {
        setPreview({ kind: 'pull', data: remote.data, revision: remote.revision })
      } else {
        setError('云端还没有数据，可以先上传本地菜单。')
      }
    })
  }

  function confirm() {
    if (!preview) return
    if (preview.kind === 'push') {
      if (conflict) {
        if (preview.data && preview.revision) {
          setPreview({ kind: 'pull', data: preview.data, revision: preview.revision })
        }
        return
      }
      void run('正在上传…', async () => {
        setRevision(await push(token, data, preview.revision))
        notify('本地数据已上传到云端')
        onClose()
      })
    } else if (replace(preview.data)) {
      setRevision(preview.revision)
      notify(`已从${source}恢复本地数据`)
      onClose()
    } else {
      setError('本地保存失败，请检查浏览器存储权限和可用空间。')
    }
  }

  const action = conflict ? '改为拉取' : upload
    ? (preview.data ? '确认覆盖云端' : '确认上传')
    : '确认替换本地'

  return (
    <Modal title="数据管理" onClose={() => { if (!busy) onClose() }}>
      <div className="data-manager" aria-busy={!!busy}>
        {preview ? (
          <section className="data-block" aria-live="polite">
            <h3>{conflict ? '云端有其他版本' : upload ? '上传本地数据' : `从${source}恢复`}</h3>
            <dl className="data-comparison">
              <div><dt>本地</dt><dd>{summary(data)}</dd></div>
              <div><dt>{source}</dt><dd>{summary(preview.data)}</dd></div>
            </dl>
            {conflict ? (
              <p>已暂停上传。请先备份本地数据，再拉取云端版本。</p>
            ) : upload && !preview.data ? (
              <p>将把菜品、分类、评分和用餐记录上传到云端。</p>
            ) : (
              <p>这会替换{upload ? '云端' : '本地'}的全部菜品、分类、评分和用餐记录。建议先导出备份。</p>
            )}
            {(!upload || preview.data) && (
              <button className="data-backup" disabled={!!busy} onClick={() => {
                if (upload && !conflict && preview.data) download(preview.data, '云端')
                else download(data, '本地')
              }}>
                <Download /> 导出{upload && !conflict ? '云端' : '本地'}备份
              </button>
            )}
            <div className="data-actions">
              <button className="btn" disabled={!!busy} onClick={() => { setPreview(null); setError('') }}>取消</button>
              <button className="btn primary" disabled={!!busy} onClick={confirm}>{action}</button>
            </div>
          </section>
        ) : (
          <>
            <section className="data-block">
              <h3><HardDrive />本地数据</h3>
              <p>{summary(data)}，保存在当前浏览器中。</p>
              <div className="data-actions">
                <button className="btn" disabled={!!busy} onClick={() => download(data, '本地')}>
                  <Download />导出备份
                </button>
                <button className="btn" disabled={!!busy} onClick={() => file.current?.click()}>
                  <FileUp />导入备份
                </button>
              </div>
              <input ref={file} type="file" hidden accept=".json,application/json" onChange={event => {
                const selected = event.target.files?.[0]
                event.target.value = ''
                if (selected) void run('正在校验备份…', async () => {
                  setPreview({ kind: 'file', data: importBackup(await selected.text()), revision: null })
                })
              }} />
            </section>
            <section className="data-block">
              <h3><Cloud />手动云同步</h3>
              <p>在常用设备上传，换设备后用同一口令拉取。关闭窗口后清除口令。</p>
              {revision && <p>本机对应的云端版本更新于 {new Date(revision).toLocaleString('zh-CN')}</p>}
              <input aria-label="同步口令" type="password" autoComplete="off" placeholder="输入同步口令"
                value={token} disabled={!!busy} onChange={event => { setToken(event.target.value); setError('') }} />
              <div className="data-actions">
                <button className="btn" disabled={!!busy || !token.trim()} onClick={() => checkCloud('pull')}>
                  <CloudDownload />拉取云端
                </button>
                <button className="btn" disabled={!!busy || !token.trim()} onClick={() => checkCloud('push')}>
                  <CloudUpload />上传本地
                </button>
              </div>
            </section>
          </>
        )}
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert" className="data-error">{error}</p>}
      </div>
    </Modal>
  )
}
