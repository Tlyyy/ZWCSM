import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

// 口令和数据库凭据分别随机生成。只有口令文件能解开服务端密文。
const file = process.argv[2]
if (!file) throw new Error('请指定仓库外的新口令文件路径。')
const token = randomBytes(32)
const key = randomBytes(32)
const iv = randomBytes(12)
const cipher = createCipheriv('aes-256-gcm', token, iv)
const box = Buffer.concat([iv, cipher.update(key), cipher.final(), cipher.getAuthTag()])
const digest = createHash('sha256').update(key.toString('base64url')).digest('hex')
writeFileSync(file, token.toString('base64url'), { flag: 'wx', mode: 0o600 })
console.log('SYNC_KEY_BOX=' + box.toString('base64url'))
console.log(readFileSync(new URL('../supabase-sync.sql', import.meta.url), 'utf8')
  .replace('REPLACE_WITH_SHA256_HEX', digest))
