import { HashRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { Layout } from '@/components/layout'
import { HistoryPage } from '@/pages/history'
import { PlaceholderPage } from '@/pages/placeholder'

const pages: Record<string, { title: string; description: string }> = {
  '/': { title: '概览', description: '查看本地工作台与项目状态总览。' },
  '/projects': { title: '项目管理', description: '管理本地项目与审核引擎的绑定。' },
  '/workflow': { title: '审核流程', description: '查看与模拟审核流程的各阶段。' },
  '/roles': { title: '角色配置', description: '配置审核流程中的角色与职责。' },
  '/tools': { title: '工具配置', description: '管理审核工具与提供商接入。' },
  '/tasks': { title: '任务管理', description: '查找与管理审核任务。' },
  '/config': { title: '配置文件', description: '查看与编辑本地配置文件。' },
  '/settings': { title: '系统设置', description: '调整 ReviewFlow 全局设置。' },
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/history" element={<Layout page={pages['/history']}><HistoryPage /></Layout>} />
        {Object.entries(pages).filter(([path]) => path !== '/history').map(([path, page]) => (
          <Route key={path} path={path}
            element={<Layout page={page}><PlaceholderPage title={page.title} /></Layout>} />
        ))}
      </Routes>
      <Toaster position="top-center" richColors />
    </HashRouter>
  )
}
