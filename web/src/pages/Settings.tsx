import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, Check, Copy, ExternalLink, Pencil, Plug, Plus, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Badge, Button, Checkbox, Segmented, Select, SettingsRow, SettingsSection, Spinner, thinScroll, type SelectOption } from '@/components/prestigeui/settings-ui'
import { StatusBadge } from '@/components/prestigeui/table-ui'
import { cn } from '@/lib/utils'
import { LlmTestResultBox } from '../components/LlmForm'
import { ConfirmModal, ErrorLine, Field, Input, LinkButton, Modal, NumberInput, PageHeader, Textarea } from '../components/ui'
import type { LlmApi, LlmTestResult, ModelRoute, ProviderInput, ProviderSetting, RouteStrategy, RouteTarget, Settings, SettingsPatch } from '../lib/api'
import { api } from '../lib/api'
import { formatTime } from '../lib/format'
import { useToast } from '../lib/toast'
import { atLeast } from '../lib/ui'

// 设置页（仅管理员）：每个分区单独保存
export function SettingsPage() {
  const q = useQuery({ queryKey: ['settings'], queryFn: api.settings })
  const qc = useQueryClient()
  const toast = useToast()

  const saved = (s: Settings) => {
    qc.setQueryData(['settings'], s)
    qc.invalidateQueries({ queryKey: ['state'] })
    toast('已保存')
  }

  return (
    <div className="mx-auto w-full max-w-[860px]">
      <PageHeader title="设置" />
      {q.isPending && <Spinner className="mx-auto mt-16 block text-foreground/50" />}
      {q.isError && <ErrorLine error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <div className="mt-7 flex flex-col gap-10">
          <ProvidersForm settings={q.data} onSaved={saved} />
          <SummaryModelForm settings={q.data} onSaved={saved} />
          <ChatModelsForm settings={q.data} onSaved={saved} />
          <RuntimeForm settings={q.data} onSaved={saved} />
          <GlossaryForm settings={q.data} onSaved={saved} />
          <PromptForm settings={q.data} onSaved={saved} />
          <AppInfo feishu={q.data.feishu} />
          <MenuGuide appId={q.data.feishu.app_id} />
          <BotGuide bot={q.data.bot} appId={q.data.feishu.app_id} />
        </div>
      )}
    </div>
  )
}

function AppInfo({ feishu }: { feishu: Settings['feishu'] }) {
  return (
    <SettingsSection title="飞书应用">
      <InfoRow label="App ID">
        <span className="break-all tabular-nums select-all">{feishu.app_id || '—'}</span>
      </InfoRow>
      <InfoRow label="App Secret">
        {feishu.app_secret_set ? (
          <StatusBadge tone="success" icon={<Check strokeWidth={2.5} />}>
            已保存
          </StatusBadge>
        ) : (
          <StatusBadge tone="danger" icon={<TriangleAlert />}>
            未保存
          </StatusBadge>
        )}
      </InfoRow>
    </SettingsSection>
  )
}

// 只读信息的一行：左侧名称，右侧内容
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-6">
      <span className="w-28 shrink-0 text-[14px] font-medium">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[14px]">{children}</div>
    </div>
  )
}

function useSave(onSaved: (s: Settings) => void) {
  return useMutation({ mutationFn: (p: SettingsPatch) => atLeast(api.updateSettings(p)), onSuccess: onSaved })
}

// 分区底部的保存栏：左侧是出错原因，右侧是保存与附加操作
function SaveRow({ pending, disabled, error, extra, onSave }: { pending: boolean; disabled?: boolean; error?: Error | null; extra?: ReactNode; onSave?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p className="mr-auto min-w-0 text-[13px] break-words text-err">{error.message}</p>}
      {extra}
      <Button variant="primary" size="sm" type={onSave ? 'button' : 'submit'} onClick={onSave} busy={pending} disabled={disabled}>
        保存
      </Button>
    </div>
  )
}

// 同时生成纪要的条数上限，与后端一致
const MAX_CONCURRENCY = 10

function RuntimeForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [interval, setPollInterval] = useState(String(settings.poll_interval_seconds))
  const [folder, setFolder] = useState(settings.folder_name)
  const [minChars, setMinChars] = useState(String(settings.min_transcript_chars))
  const [concurrency, setConcurrency] = useState(String(settings.concurrency))
  const save = useSave(onSaved)

  const intervalN = Number(interval)
  const minN = Number(minChars)
  const concurrencyN = Number(concurrency)
  const valid =
    Number.isInteger(intervalN) &&
    intervalN > 0 &&
    Number.isInteger(minN) &&
    minN >= 0 &&
    Number.isInteger(concurrencyN) &&
    concurrencyN >= 1 &&
    concurrencyN <= MAX_CONCURRENCY &&
    folder.trim() !== ''
  const dirty =
    intervalN !== settings.poll_interval_seconds ||
    folder.trim() !== settings.folder_name ||
    minN !== settings.min_transcript_chars ||
    concurrencyN !== settings.concurrency

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (valid && dirty)
      save.mutate({ poll_interval_seconds: intervalN, folder_name: folder.trim(), min_transcript_chars: minN, concurrency: concurrencyN })
  }

  return (
    <form onSubmit={onSubmit}>
      <SettingsSection title="运行参数" footer={<SaveRow pending={save.isPending} disabled={!valid || !dirty} error={save.error} />}>
        <SettingsRow label="检查间隔" description="每隔多少秒检查一次新妙记" htmlFor="rt-interval">
          <NumberInput id="rt-interval" min={30} max={86400} step={30} value={interval} onChange={setPollInterval} />
        </SettingsRow>
        <SettingsRow label="同时生成条数" description={`1 至 ${MAX_CONCURRENCY}，超出的纪要排队等待`} htmlFor="rt-concurrency">
          <NumberInput id="rt-concurrency" min={1} max={MAX_CONCURRENCY} value={concurrency} onChange={setConcurrency} />
        </SettingsRow>
        <SettingsRow label="逐字稿最短字数" description="少于该字数的妙记跳过" htmlFor="rt-min">
          <NumberInput id="rt-min" min={0} max={100000} step={50} value={minChars} onChange={setMinChars} />
        </SettingsRow>
        <SettingsRow label="云空间文件夹" description="纪要文档创建在每位成员云空间的该文件夹下" htmlFor="rt-folder">
          <Input id="rt-folder" value={folder} onChange={(e) => setFolder(e.target.value)} />
        </SettingsRow>
      </SettingsSection>
    </form>
  )
}

function GlossaryForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [text, setText] = useState(settings.glossary)
  const save = useSave(onSaved)
  const dirty = text.trim() !== settings.glossary
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (dirty) save.mutate({ glossary: text })
  }
  return (
    <form onSubmit={onSubmit}>
      <SettingsSection
        title="术语表"
        description="纪要按术语表纠正专有名词的转写错误。"
        footer={<SaveRow pending={save.isPending} disabled={!dirty} error={save.error} />}
      >
        <SettingsRow stack label="术语" description="每行一条，写正确写法与常见的误转写，例如：Kubernetes：酷伯内提斯、库伯内特斯" htmlFor="glossary">
          <Textarea id="glossary" rows={8} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </SettingsRow>
      </SettingsSection>
    </form>
  )
}

function PromptForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [text, setText] = useState(settings.prompt)
  const [resetting, setResetting] = useState(false)
  const save = useMutation({
    mutationFn: (p: SettingsPatch) => atLeast(api.updateSettings(p)),
    onSuccess: (s) => {
      setText(s.prompt)
      onSaved(s)
    },
    onSettled: () => setResetting(false),
  })
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim() && text !== settings.prompt) save.mutate({ prompt: text })
  }

  return (
    <>
      <form onSubmit={onSubmit}>
        <SettingsSection
          title="纪要提示词"
          description="交给模型的完整提示词。"
          action={<Badge>{settings.prompt_is_default ? '默认' : '已自定义'}</Badge>}
          footer={
            <SaveRow
              pending={save.isPending}
              disabled={!text.trim() || text === settings.prompt}
              error={save.error}
              extra={
                !settings.prompt_is_default && (
                  <Button variant="ghost" size="sm" onClick={() => setResetting(true)} disabled={save.isPending}>
                    恢复默认
                  </Button>
                )
              }
            />
          }
        >
          <div className="p-5">
            <Textarea aria-label="提示词" rows={18} value={text} onChange={(e) => setText(e.target.value)} className="text-[13px]" spellCheck={false} />
          </div>
        </SettingsSection>
      </form>
      {resetting && (
        <ConfirmModal title="恢复默认提示词" confirmText="恢复默认" busy={save.isPending} onConfirm={() => save.mutate({ prompt: '' })} onClose={() => setResetting(false)}>
          当前的提示词会被默认提示词覆盖。
        </ConfirmModal>
      )}
    </>
  )
}

// 模型接口的编辑草稿：整表在本地修改，统一保存
interface ProviderDraft {
  id: string
  name: string
  base_url: string
  api: LlmApi
  // 新填写的密钥，留空表示不修改
  api_key: string
  api_key_set: boolean
  // 已保存的地址，新接口为空串
  saved_url: string
  saved: boolean
  models: string[]
}

const trimUrl = (u: string) => u.trim().replace(/\/+$/, '')

function hostOf(url: string) {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

const providerLabel = (p: { name: string; base_url: string }) => p.name || hostOf(p.base_url)

const apiLabels: Record<LlmApi, string> = { responses: 'Responses', chat_completions: 'Chat Completions' }

const apiOptions: SelectOption<LlmApi>[] = [
  { value: 'responses', label: apiLabels.responses },
  { value: 'chat_completions', label: apiLabels.chat_completions },
]

// OpenAI 官方接口默认用 Responses，其余默认用 Chat Completions，与后端一致
const defaultApi = (url: string): LlmApi => (hostOf(trimUrl(url)) === 'api.openai.com' ? 'responses' : 'chat_completions')

function toDrafts(providers: ProviderSetting[]): ProviderDraft[] {
  return providers.map((p) => ({
    id: p.id,
    name: p.name,
    base_url: p.base_url,
    api: p.api,
    api_key: '',
    api_key_set: p.api_key_set,
    saved_url: p.base_url,
    saved: true,
    models: p.models,
  }))
}

// 地址改了之后已保存的密钥不再沿用
const keyKept = (d: ProviderDraft) => d.api_key_set && trimUrl(d.base_url) === d.saved_url

// 8 位小写字母与数字的 ID；非 HTTPS 页面没有 randomUUID，用 getRandomValues 生成
function newId(taken: string[]) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => chars[b % chars.length]).join('')
    if (!taken.includes(id)) return id
  }
}

function toProviderPatch(providers: ProviderDraft[]): ProviderInput[] {
  return providers.map((p) => ({
    id: p.id,
    name: p.name,
    base_url: p.base_url,
    api: p.api,
    ...(p.api_key ? { api_key: p.api_key } : {}),
    models: p.models,
  }))
}

function ProvidersForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const qc = useQueryClient()
  const [providers, setProviders] = useState(() => toDrafts(settings.providers))
  const [editing, setEditing] = useState<{ draft: ProviderDraft; isNew: boolean } | null>(null)

  const patch = toProviderPatch(providers)
  const dirty = JSON.stringify(patch) !== JSON.stringify(toProviderPatch(toDrafts(settings.providers)))

  const save = useMutation({
    mutationFn: () => atLeast(api.updateSettings({ providers: patch })),
    onSuccess: (s) => {
      setProviders(toDrafts(s.providers))
      qc.invalidateQueries({ queryKey: ['chat-models'] })
      onSaved(s)
    },
  })

  const add = () => {
    const baseUrl = 'https://api.openai.com/v1'
    setEditing({
      isNew: true,
      draft: {
        id: newId(providers.map((p) => p.id)),
        name: '',
        base_url: baseUrl,
        api: defaultApi(baseUrl),
        api_key: '',
        api_key_set: false,
        saved_url: '',
        saved: false,
        models: [],
      },
    })
  }

  const commit = (d: ProviderDraft) => {
    setProviders((list) => (list.some((p) => p.id === d.id) ? list.map((p) => (p.id === d.id ? d : p)) : [...list, d]))
    setEditing(null)
  }

  return (
    <>
      <SettingsSection
        title="模型接口"
        description="OpenAI 格式的模型接口，勾选的模型供纪要与对话选用。"
        action={
          <Button size="sm" onClick={add}>
            <Plus className="size-3.5" />
            添加接口
          </Button>
        }
        footer={<SaveRow pending={save.isPending} disabled={!dirty} error={save.error} onSave={() => save.mutate()} />}
      >
        {providers.length === 0 && <EmptyRow>还没有模型接口</EmptyRow>}
        {providers.map((p) => (
          <ProviderCard
            key={p.id}
            draft={p}
            onEdit={() => setEditing({ draft: p, isNew: false })}
            onRemove={() => setProviders((list) => list.filter((x) => x.id !== p.id))}
          />
        ))}
      </SettingsSection>
      {editing && <ProviderEditor draft={editing.draft} isNew={editing.isNew} onSubmit={commit} onClose={() => setEditing(null)} />}
    </>
  )
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="px-5 py-6 text-center text-[13.5px] text-foreground/55">{children}</p>
}

// 列表里的一项：名称与说明在左，编辑、删除在右，下方是用到的模型
function ItemRow({ title, badge, meta, tags, onEdit, onRemove }: { title: string; badge?: ReactNode; meta?: ReactNode; tags: ReactNode; onEdit: () => void; onRemove: () => void }) {
  return (
    <div className="px-5 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 text-[14px] font-medium break-all">{title}</span>
            {badge}
          </div>
          {meta && <div className="mt-0.5 text-[12.5px] break-all text-foreground/55">{meta}</div>}
        </div>
        <div className="-mr-2 flex shrink-0 items-center">
          <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`编辑 ${title}`} title="编辑" className="px-2">
            <Pencil className="size-3.5" />
          </Button>
          <Button size="sm" variant="ghost" onClick={onRemove} aria-label={`删除 ${title}`} title="删除" className="px-2 hover:text-err">
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">{tags}</div>
    </div>
  )
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="max-w-full rounded-[6px] bg-foreground/[0.06] px-2 py-0.5 text-[12px] break-all text-foreground/75">{children}</span>
}

function ProviderCard({ draft: d, onEdit, onRemove }: { draft: ProviderDraft; onEdit: () => void; onRemove: () => void }) {
  const key = d.api_key ? '密钥已填写' : keyKept(d) ? '密钥已保存' : '未设置密钥'
  return (
    <ItemRow
      title={providerLabel(d)}
      badge={!d.saved && <Badge>未保存</Badge>}
      meta={`${d.base_url} · ${apiLabels[d.api]} · ${key}`}
      tags={d.models.map((m) => (
        <Tag key={m}>{m}</Tag>
      ))}
      onEdit={onEdit}
      onRemove={onRemove}
    />
  )
}

function ProviderEditor({ draft, isNew, onSubmit, onClose }: { draft: ProviderDraft; isNew: boolean; onSubmit: (d: ProviderDraft) => void; onClose: () => void }) {
  const [name, setName] = useState(draft.name)
  const [baseUrl, setBaseUrl] = useState(draft.base_url)
  const [apiFormat, setApiFormat] = useState<LlmApi>(draft.api)
  // 新接口没有手动选过格式时，格式跟着地址变
  const [apiTouched, setApiTouched] = useState(!isNew)
  const [apiKey, setApiKey] = useState(draft.api_key)
  const [selected, setSelected] = useState<string[]>(draft.models)
  // 列表里除获取结果外还要保留的模型：原已勾选的与手动添加的
  const [known, setKnown] = useState<string[]>(draft.models)
  const [fetched, setFetched] = useState<{ id: string; owned_by: string }[] | null>(null)
  const [fetchError, setFetchError] = useState('')
  const [filter, setFilter] = useState('')
  const [manual, setManual] = useState('')

  const url = trimUrl(baseUrl)
  const urlChanged = draft.api_key_set && url !== draft.saved_url
  const keyKeptHere = draft.api_key_set && !urlChanged

  const load = useMutation({
    mutationFn: () =>
      api.llmModels({ base_url: url, ...(apiKey ? { api_key: apiKey } : {}), ...(draft.saved ? { provider_id: draft.id } : {}) }),
    onMutate: () => setFetchError(''),
    onSuccess: (r) => {
      if (r.ok) setFetched(r.models)
      else setFetchError(r.error)
    },
    onError: (e) => setFetchError(e.message),
  })

  const fetchedIds = new Set((fetched ?? []).map((m) => m.id))
  const rows = [...known.filter((m) => !fetchedIds.has(m)).map((id) => ({ id, owned_by: '' })), ...(fetched ?? [])]
  const q = filter.trim().toLowerCase()
  const visible = q ? rows.filter((r) => r.id.toLowerCase().includes(q)) : rows

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  const addManual = () => {
    const id = manual.trim()
    if (!id) return
    if (!known.includes(id) && !fetchedIds.has(id)) setKnown((k) => [id, ...k])
    setSelected((s) => (s.includes(id) ? s : [...s, id]))
    setManual('')
  }

  const valid = url !== '' && selected.length > 0
  const submit = () => {
    if (valid) onSubmit({ ...draft, name: name.trim(), base_url: url, api: apiFormat, api_key: apiKey, models: selected })
  }

  return (
    <Modal
      title={isNew ? '添加接口' : '编辑接口'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={!valid}>
            确定
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="名称（可选）" htmlFor="cp-name">
          <Input id="cp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={hostOf(url) || '接口名称'} autoComplete="off" />
        </Field>
        <Field label="接口地址" htmlFor="cp-url" hint="OpenAI 格式接口，填到版本路径，例如 https://api.openai.com/v1">
          <Input
            id="cp-url"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value)
              if (!apiTouched) setApiFormat(defaultApi(e.target.value))
            }}
            placeholder="https://api.example.com/v1"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="接口格式" htmlFor="cp-api" hint="OpenAI 官方接口选 Responses">
          <Select
            id="cp-api"
            label="接口格式"
            value={apiFormat}
            options={apiOptions}
            onChange={(v) => {
              setApiFormat(v)
              setApiTouched(true)
            }}
          />
        </Field>
        <Field
          label="API Key"
          htmlFor="cp-key"
          hint={urlChanged ? '接口地址已修改，原密钥不再沿用，需要时重新填写' : keyKeptHere ? undefined : '接口不需要密钥时留空'}
        >
          <Input
            id="cp-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={keyKeptHere ? '已保存，留空不修改' : 'sk-…'}
            autoComplete="new-password"
            spellCheck={false}
          />
        </Field>
        <Button onClick={() => load.mutate()} busy={load.isPending} disabled={url === ''}>
          <RefreshCw className="size-4" />
          获取模型列表
        </Button>

        {fetchError && <ErrorLine error={fetchError} />}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium">模型</span>
            <span className="text-[12.5px] text-foreground/55 tabular-nums">已选 {selected.length} 个</span>
          </div>
          {fetched !== null && <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="按模型名过滤" spellCheck={false} />}
          {rows.length > 0 && (
            <div className={cn('max-h-64 overflow-y-auto rounded-[12px] border border-foreground/[0.09]', thinScroll)}>
              {visible.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-3 border-b border-foreground/[0.08] px-3 py-2 last:border-0 hover:bg-foreground/[0.04]">
                  <Checkbox label={r.id} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                  <span className="min-w-0 flex-1 text-sm break-all">{r.id}</span>
                  {r.owned_by && <span className="max-w-[40%] shrink-0 truncate text-xs text-foreground/50">{r.owned_by}</span>}
                </label>
              ))}
              {visible.length === 0 && <p className="py-6 text-center text-[13px] text-foreground/65">没有符合条件的模型</p>}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  addManual()
                }
              }}
              placeholder="手动添加模型名"
              aria-label="手动添加模型名"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1"
            />
            <Button onClick={addManual} disabled={manual.trim() === ''}>
              <Plus className="size-4" />
              添加
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

const targetKey = (t: { provider_id: string; model: string }) => `${t.provider_id}:${t.model}`

interface TargetOption {
  key: string
  provider_id: string
  provider: string
  model: string
}

function targetOptions(providers: ProviderSetting[]): TargetOption[] {
  return providers.flatMap((p) => p.models.map((m) => ({ key: targetKey({ provider_id: p.id, model: m }), provider_id: p.id, provider: providerLabel(p), model: m })))
}

// 模型名后面跟灰色的接口名；已保存的模型接口里找不到时标为已不可用
function TargetLabel({ providers, target: t }: { providers: ProviderSetting[]; target: RouteTarget }) {
  const p = providers.find((x) => x.id === t.provider_id)
  return (
    <>
      <span className="text-foreground">{t.model}</span>
      <span className="ml-1.5 text-foreground/50">{p && p.models.includes(t.model) ? providerLabel(p) : '已不可用'}</span>
    </>
  )
}

const strategyOptions: { value: RouteStrategy; label: string }[] = [
  { value: 'balance', label: '均衡' },
  { value: 'failover', label: '主备' },
]

const strategyLabels: Record<RouteStrategy, string> = { balance: '均衡', failover: '主备' }

const strategyHints: Record<RouteStrategy, string> = {
  balance: '按权重随机分配请求，调用失败时换用其余模型',
  failover: '按顺序使用，前一个调用失败时换用下一个',
}

const normalizeRoute = (r: ModelRoute): ModelRoute => ({ ...r, strategy: r.strategy || 'balance' })

const routeName = (r: ModelRoute) => r.name || r.targets[0]?.model || '未命名'

const routeValid = (r: ModelRoute) => r.targets.length > 0 && r.targets.every((t) => Number.isInteger(t.weight) && t.weight >= 1 && t.weight <= 100)

// 模型的组成与分配方式：纪要模型与对话模型共用
function RouteFields({ route, providers, onChange }: { route: ModelRoute; providers: ProviderSetting[]; onChange: (r: ModelRoute) => void }) {
  const options = targetOptions(providers)
  const used = new Set(route.targets.map(targetKey))
  const multi = route.targets.length > 1
  const setTargets = (targets: RouteTarget[]) => onChange({ ...route, targets })
  const update = (i: number, t: RouteTarget) => setTargets(route.targets.map((x, j) => (j === i ? t : x)))
  const next = options.find((o) => !used.has(o.key))

  const moveUp = (i: number) => {
    const list = [...route.targets]
    ;[list[i - 1], list[i]] = [list[i], list[i - 1]]
    setTargets(list)
  }

  if (options.length === 0 && route.targets.length === 0) {
    return <p className="text-[13.5px] text-foreground/55">先在「模型接口」中添加接口并勾选模型</p>
  }

  return (
    <div className="space-y-3">
      {multi && (
        <div className="space-y-1.5">
          <Segmented label="分配方式" value={route.strategy} options={strategyOptions} onChange={(v) => onChange({ ...route, strategy: v })} />
          <p className="text-[12.5px] text-foreground/55">{strategyHints[route.strategy]}</p>
        </div>
      )}
      {route.targets.length > 0 && (
        <ul className="space-y-2">
          {route.targets.map((t, i) => {
            const key = targetKey(t)
            return (
              <li key={key} className="flex items-center gap-2">
                {multi && route.strategy === 'failover' && <span className="w-4 shrink-0 text-center text-xs text-foreground/50 tabular-nums">{i + 1}</span>}
                <Select
                  label="模型"
                  value={key}
                  options={[
                    ...(options.some((o) => o.key === key) ? [] : [{ value: key, label: t.model, detail: '已不可用' }]),
                    ...options.map((o) => ({ value: o.key, label: o.model, detail: o.provider, disabled: o.key !== key && used.has(o.key) })),
                  ]}
                  onChange={(v) => {
                    const o = options.find((x) => x.key === v)
                    if (o) update(i, { ...t, provider_id: o.provider_id, model: o.model })
                  }}
                  className="min-w-0 flex-1"
                />
                {multi && route.strategy === 'balance' && (
                  <label className="flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-foreground/50">
                    权重
                    <NumberInput min={1} max={100} value={t.weight ? String(t.weight) : ''} onChange={(v) => update(i, { ...t, weight: Number(v) })} className="w-20" />
                  </label>
                )}
                {multi && route.strategy === 'failover' && (
                  <Button size="sm" variant="ghost" onClick={() => moveUp(i)} disabled={i === 0} aria-label="上移" title="上移" className="px-2">
                    <ArrowUp className="size-3.5" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setTargets(route.targets.filter((_, j) => j !== i))}
                  aria-label="移除"
                  title="移除"
                  className="px-2 hover:text-err"
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      <Button size="sm" onClick={() => next && setTargets([...route.targets, { provider_id: next.provider_id, model: next.model, weight: 1 }])} disabled={!next}>
        <Plus className="size-3.5" />
        添加模型
      </Button>
    </div>
  )
}

function SummaryModelForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const initial = normalizeRoute(settings.summary_model)
  const [route, setRoute] = useState(initial)
  const [results, setResults] = useState<Record<string, LlmTestResult>>({})
  const save = useSave(onSaved)
  const dirty = JSON.stringify(route) !== JSON.stringify(initial)

  const test = useMutation({
    mutationFn: () =>
      Promise.all(
        route.targets.map(async (t) => {
          const result: LlmTestResult = await api
            .testLlm({ provider_id: t.provider_id, model: t.model })
            .catch((e: Error) => ({ ok: false as const, error: e.message }))
          return [targetKey(t), result] as const
        }),
      ),
    onMutate: () => setResults({}),
    onSuccess: (list) => setResults(Object.fromEntries(list)),
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (routeValid(route) && dirty) save.mutate({ summary_model: route })
  }

  const tested = route.targets.filter((t) => results[targetKey(t)])

  return (
    <form onSubmit={onSubmit}>
      <SettingsSection
        title="纪要模型"
        description="生成纪要使用的模型。"
        footer={
          <SaveRow
            pending={save.isPending}
            disabled={!routeValid(route) || !dirty}
            error={save.error}
            extra={
              <Button size="sm" onClick={() => test.mutate()} busy={test.isPending} disabled={route.targets.length === 0}>
                <Plug className="size-3.5" />
                测试连接
              </Button>
            }
          />
        }
      >
        <div className="space-y-4 p-5">
          <RouteFields route={route} providers={settings.providers} onChange={setRoute} />
          {tested.map((t) => (
            <div key={targetKey(t)} className="space-y-1">
              <p className="text-[12.5px] break-all">
                <TargetLabel providers={settings.providers} target={t} />
              </p>
              <LlmTestResultBox result={results[targetKey(t)]} />
            </div>
          ))}
        </div>
      </SettingsSection>
    </form>
  )
}

function ChatModelsForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const qc = useQueryClient()
  const [models, setModels] = useState(() => settings.chat.models.map(normalizeRoute))
  const [defaultId, setDefaultId] = useState(settings.chat.default_id)
  const [editing, setEditing] = useState<{ route: ModelRoute; isNew: boolean } | null>(null)

  // 默认模型不在列表里时按后端规则取第一个
  const effectiveDefault = models.some((m) => m.id === defaultId) ? defaultId : (models[0]?.id ?? '')
  const patch = { models, default_id: effectiveDefault }
  const dirty = JSON.stringify(patch) !== JSON.stringify({ models: settings.chat.models.map(normalizeRoute), default_id: settings.chat.default_id })

  const save = useMutation({
    mutationFn: () => atLeast(api.updateSettings({ chat: patch })),
    onSuccess: (s) => {
      setModels(s.chat.models.map(normalizeRoute))
      setDefaultId(s.chat.default_id)
      qc.invalidateQueries({ queryKey: ['chat-models'] })
      onSaved(s)
    },
  })

  const add = () => setEditing({ isNew: true, route: { id: newId(models.map((m) => m.id)), name: '', strategy: 'balance', targets: [] } })

  const commit = (r: ModelRoute) => {
    setModels((list) => (list.some((m) => m.id === r.id) ? list.map((m) => (m.id === r.id ? r : m)) : [...list, r]))
    setEditing(null)
  }

  return (
    <>
      <SettingsSection
        title="对话模型"
        description="对话可选的模型。"
        action={
          <Button size="sm" onClick={add}>
            <Plus className="size-3.5" />
            添加模型
          </Button>
        }
        footer={<SaveRow pending={save.isPending} disabled={!dirty} error={save.error} onSave={() => save.mutate()} />}
      >
        {models.length === 0 && <EmptyRow>未添加时使用纪要模型</EmptyRow>}
        {models.map((m) => (
          <ChatModelCard
            key={m.id}
            route={m}
            providers={settings.providers}
            onEdit={() => setEditing({ route: m, isNew: false })}
            onRemove={() => setModels((list) => list.filter((x) => x.id !== m.id))}
          />
        ))}
        {models.length > 0 && (
          <SettingsRow label="默认模型" description="网页提问时预先选中，机器人固定使用" htmlFor="chat-default">
            <Select id="chat-default" label="默认模型" value={effectiveDefault} options={models.map((m) => ({ value: m.id, label: routeName(m) }))} onChange={setDefaultId} />
          </SettingsRow>
        )}
      </SettingsSection>
      {editing && (
        <ChatModelEditor route={editing.route} isNew={editing.isNew} providers={settings.providers} onSubmit={commit} onClose={() => setEditing(null)} />
      )}
    </>
  )
}

function ChatModelCard({ route, providers, onEdit, onRemove }: { route: ModelRoute; providers: ProviderSetting[]; onEdit: () => void; onRemove: () => void }) {
  const multi = route.targets.length > 1
  return (
    <ItemRow
      title={routeName(route)}
      badge={multi && <Badge>{strategyLabels[route.strategy]}</Badge>}
      tags={route.targets.map((t) => (
        <Tag key={targetKey(t)}>
          <TargetLabel providers={providers} target={t} />
          {multi && route.strategy === 'balance' && <span className="ml-1.5 text-foreground/50">权重 {t.weight}</span>}
        </Tag>
      ))}
      onEdit={onEdit}
      onRemove={onRemove}
    />
  )
}

function ChatModelEditor({
  route,
  isNew,
  providers,
  onSubmit,
  onClose,
}: {
  route: ModelRoute
  isNew: boolean
  providers: ProviderSetting[]
  onSubmit: (r: ModelRoute) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(route)
  const valid = routeValid(draft)
  const submit = () => {
    if (valid) onSubmit({ ...draft, name: draft.name.trim() })
  }

  return (
    <Modal
      title={isNew ? '添加对话模型' : '编辑对话模型'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={!valid}>
            确定
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="名称（可选）" htmlFor="cm-name" hint="提问时选择模型显示的名称">
          <Input
            id="cm-name"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder={draft.targets[0]?.model || '模型名称'}
            maxLength={30}
            autoComplete="off"
          />
        </Field>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">模型</span>
          <RouteFields route={draft} providers={providers} onChange={setDraft} />
        </div>
      </div>
    </Modal>
  )
}

// 开发者后台的应用页链接，缺少 App ID 时只显示文字
function ConsoleLink({ appId, children }: { appId: string; children: ReactNode }) {
  if (!appId) return <>{children}</>
  return (
    <a href={`https://open.feishu.cn/app/${appId}`} target="_blank" rel="noreferrer" className="text-accent hover:text-accent-strong">
      {children}
    </a>
  )
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded-[5px] bg-foreground/[0.06] px-1 py-0.5 text-xs text-foreground">{children}</code>
}

const stepsClass = 'list-decimal space-y-1.5 pl-5 text-[13.5px] leading-relaxed text-foreground/65 marker:text-foreground/40'

function BotGuide({ bot, appId }: { bot: Settings['bot']; appId: string }) {
  return (
    <SettingsSection
      title="机器人对话"
      description="在飞书里私聊机器人提问，按妙记内容回答。"
      footer="私聊机器人发送「结束」或「新对话」结束当前对话，下一条提问开始新的对话。"
    >
      <InfoRow label="连接状态">
        {bot.connected ? (
          <StatusBadge tone="success" icon={<Check strokeWidth={2.5} />}>
            已连接
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning" icon={<TriangleAlert />}>
            未连接
          </StatusBadge>
        )}
        {bot.connected && bot.connected_at && <span className="text-[13px] text-foreground/55 tabular-nums">连接时间 {formatTime(bot.connected_at)}</span>}
        {!bot.connected && bot.error && <span className="min-w-0 text-[13px] break-all text-err">{bot.error}</span>}
      </InfoRow>
      <ol className={cn(stepsClass, 'py-4 pr-5 pl-10')}>
        <li>
          在飞书开发者后台<ConsoleLink appId={appId}>打开应用</ConsoleLink>，进入「事件与回调」，订阅方式选择「使用长连接接收事件」并保存
        </li>
        <li>
          添加事件「接收消息」（<Code>im.message.receive_v1</Code>）
        </li>
        <li>
          「权限管理」中开通「读取用户发给机器人的单聊消息」（<Code>im:message.p2p_msg:readonly</Code>）
        </li>
        <li>创建版本并发布</li>
      </ol>
    </SettingsSection>
  )
}

// 机器人菜单的配置步骤，链接按当前访问的地址生成
function MenuGuide({ appId }: { appId: string }) {
  const page = `${location.origin}/`
  const links = [
    { label: '重定向 URL', value: `${location.origin}/api/auth/feishu/callback` },
    { label: '菜单链接', value: page },
    { label: '桌面端链接', value: `https://applink.feishu.cn/client/web_url/open?mode=sidebar-semi&url=${encodeURIComponent(page)}` },
  ]

  return (
    <SettingsSection
      title="机器人菜单"
      description="在机器人私聊里点击菜单打开纪要页，飞书内打开时自动登录。"
      action={
        appId && (
          <LinkButton size="sm" href={`https://open.feishu.cn/app/${appId}`}>
            <ExternalLink className="size-3.5" />
            打开开发者后台
          </LinkButton>
        )
      }
    >
      <ol className={cn(stepsClass, 'py-4 pr-5 pl-10')}>
        <li>在开发者后台「安全设置」的重定向 URL 中添加下方的重定向 URL</li>
        <li>在「机器人」页开启机器人自定义菜单，添加菜单项，响应动作选「跳转至指定链接」并填写菜单链接；桌面端填写桌面端链接时，页面在聊天侧边栏打开</li>
        <li>创建版本并发布，约 5 分钟后菜单出现在机器人私聊的输入框旁</li>
      </ol>
      {links.map((link) => (
        <CopyRow key={link.label} label={link.label} value={link.value} />
      ))}
    </SettingsSection>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const toast = useToast()
  // 非 HTTPS 页面里没有剪贴板接口，访问时抛错同样按复制失败处理
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      toast('已复制')
    } catch {
      toast('复制失败，请手动选择复制', 'err')
    }
  }

  return (
    <InfoRow label={label}>
      <code className="min-w-0 flex-1 text-[12.5px] break-all text-foreground/70 select-all">{value}</code>
      <Button size="sm" variant="ghost" onClick={copy} title="复制" aria-label={`复制${label}`} className="px-2">
        <Copy className="size-3.5" />
      </Button>
    </InfoRow>
  )
}
