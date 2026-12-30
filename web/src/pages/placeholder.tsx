import { Construction } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function PlaceholderPage({ title }: { title: string }) {
  return (
    <Card className="mx-auto mt-16 max-w-md text-center">
      <CardHeader>
        <Construction className="mx-auto size-8 text-muted-foreground" />
        <CardTitle className="text-base">{title} · 迁移中</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          该页面尚未迁移到新界面，请暂时访问旧版页面查看完整功能。
        </p>
      </CardContent>
    </Card>
  )
}
