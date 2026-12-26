import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: '中午吃什么 · 江西小炒',
  description: '按人数、预算和口味搭配午餐，记录每一桌的菜单与花费。',
}

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>
}
