import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, TriangleAlert } from 'lucide-react'
import { Badge, Select, Spinner, Switch } from '@/components/prestigeui/settings-ui'
import { DataTable, StatusBadge, type Column } from '@/components/prestigeui/table-ui'
import { Avatar, ErrorLine, PageHeader } from '../components/ui'
import type { Member, Role } from '../lib/api'
import { api } from '../lib/api'
import { formatTime } from '../lib/format'
import { useToast } from '../lib/toast'

// 成员页：授权用户列表，管理员可切换启用状态与角色
export function Users({ currentUserId }: { currentUserId: number }) {
  const q = useQuery({ queryKey: ['users'], queryFn: api.users })
  const items = q.data?.items ?? []

  const columns: Column<Member>[] = [
    {
      id: 'name',
      header: '成员',
      minWidth: 180,
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar src={m.avatar_url} name={m.name} size={30} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium">{m.name}</span>
              {m.id === currentUserId && <Badge>我</Badge>}
            </div>
            <div className="truncate text-xs text-foreground/50">{m.open_id}</div>
          </div>
        </div>
      ),
    },
    { id: 'role', header: '角色', width: 128, cell: (m) => <RoleSelect member={m} self={m.id === currentUserId} /> },
    {
      id: 'auth',
      header: '授权状态',
      width: 128,
      cell: (m) =>
        m.auth_status === 'active' ? (
          <StatusBadge tone="success" icon={<Check strokeWidth={2.5} />}>
            有效
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning" icon={<TriangleAlert />}>
            需重新登录
          </StatusBadge>
        ),
    },
    { id: 'authorized', header: '授权时间', width: 150, showFrom: '4xl', cell: (m) => <span className="text-foreground/65 tabular-nums">{formatTime(m.authorized_at)}</span> },
    { id: 'synced', header: '最近检查', width: 150, showFrom: '2xl', cell: (m) => <span className="text-foreground/65 tabular-nums">{formatTime(m.last_sync_at)}</span> },
    { id: 'total', header: '记录数', width: 84, align: 'end', showFrom: '3xl', cell: (m) => m.minutes_total },
    { id: 'enabled', header: '自动生成', width: 96, align: 'end', cell: (m) => <EnabledSwitch member={m} /> },
  ]

  return (
    <div>
      <PageHeader title="成员" description={q.data && <span className="tabular-nums">共 {items.length} 人</span>} />
      {q.isError && (
        <div className="mb-3">
          <ErrorLine error={q.error} onRetry={() => q.refetch()} />
        </div>
      )}
      <DataTable
        label="成员"
        columns={columns}
        rows={items}
        getRowId={(m) => m.id}
        empty={q.isPending ? <Spinner /> : '暂无成员'}
        footer="关闭自动生成后，不再为该成员发现新妙记；授权失效的成员重新扫码登录后恢复。"
      />
    </div>
  )
}

function usePatchMember(id: number) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: (body: { enabled?: boolean; role?: Role }) => api.updateUser(id, body),
    onSuccess: (u) => {
      qc.setQueryData<{ items: Member[] }>(['users'], (old) => old && { items: old.items.map((x) => (x.id === u.id ? u : x)) })
      toast('已更新')
    },
    onError: (e) => toast(e.message, 'err'),
  })
}

const roleOptions: { value: Role; label: string }[] = [
  { value: 'member', label: '成员' },
  { value: 'admin', label: '管理员' },
]

function RoleSelect({ member: m, self }: { member: Member; self: boolean }) {
  const patch = usePatchMember(m.id)
  return (
    <Select
      label={`${m.name} 的角色`}
      value={m.role}
      options={roleOptions}
      onChange={(role) => role !== m.role && patch.mutate({ role })}
      disabled={self || patch.isPending}
      minWidth={120}
      className="h-8 w-[100px] px-2.5 text-[13px]"
    />
  )
}

function EnabledSwitch({ member: m }: { member: Member }) {
  const patch = usePatchMember(m.id)
  return (
    <span className="inline-flex align-middle">
      <Switch checked={m.enabled} onChange={(enabled) => patch.mutate({ enabled })} disabled={patch.isPending} label={`为 ${m.name} 自动生成纪要`} />
    </span>
  )
}
