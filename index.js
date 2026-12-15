/**
 * 子 agent 模型选择器 —— Host 半侧（会话级隔离）。
 *
 * 每个会话独立保存「子 agent 用哪个模型」：以 sessionId 为 key 存在插件的 volatile
 * 字典配置里（client 用 configForms 读写，不产生聊天记录）。在 startActivation 层
 * 按发起委派的主会话 id 读取并强制注入，A 会话改模型不影响 B 会话。
 */
import fs from 'node:fs'
import path from 'node:path'
import z from '@deepseek-ai/schemastery'

export const name = 'subagent-model-picker'
export const inject = ['systemPrompt', 'subagents']

/** models: 会话级模型字典（sessionId -> provider/model，volatile dict）；defaultModel 为全局兜底。
 *  实测 configForms 写 path:['models', sessionId] 嵌套路径可用。 */
export const Config = z.object({
  defaultModel: z.string().default('deepseek-account/deepseek-flash'),
  models: z.dict(z.string()).default({}).volatile(),
})

function parseRoute(value) {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  const i = text.indexOf('/')
  if (i <= 0) return undefined
  const provider = text.slice(0, i).trim()
  const model = text.slice(i + 1).trim()
  return provider && model ? { provider, model } : undefined
}

function patchPath() {
  const dir = process.env.DSH_PROFILE_DIR
    || path.join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh', 'profiles', 'desktop')
  return path.join(dir, 'cordis.patch.yml')
}

/**
 * 直接从 cordis.patch.yml 解析本插件 config.models 字典。
 * 不用 volatile 引用——实测打包版 GUI 里 configForms 写入后 volatile 引用不热更新，
 * 文件始终是最新的。
 */
function readModelsMap() {
  try {
    const lines = fs.readFileSync(patchPath(), 'utf8').split('\n')
    let inRow = false
    let inModels = false
    const map = {}
    for (const line of lines) {
      if (/^\s*- id:\s*['"]?subagent-model-picker['"]?\s*$/.test(line)) {
        inRow = true; inModels = false; continue
      }
      if (inRow && /^-\s/.test(line)) break // 下一个顶层 row
      if (!inRow) continue
      if (/^\s{4}models:\s*$/.test(line)) { inModels = true; continue }
      if (/^\s{4}models:\s*\{\s*\}\s*$/.test(line)) { inModels = false; continue }
      if (inModels) {
        const m = /^\s{6,}(['"]?)([^:'"]+)\1:\s*(.+?)\s*$/.exec(line)
        if (m) {
          map[m[2]] = m[3].replace(/^['"]|['"]$/g, '')
        } else if (/^\S/.test(line)) {
          inModels = false
        }
      }
    }
    return map
  } catch {
    return {}
  }
}

/**
 * 按会话 id 查模型选择。
 * DSH 里主会话 id 形如 `session-<uuid>`，子 agent 会话 id 形如 `<uuid>`（无前缀），
 * 而 client 下拉写入时用的 id 形态可能与 host 侧传入的不一致。
 * 因此两种形态都尝试，避免匹配不上导致回退覆盖用户选择。
 */
function readFor(sessionId) {
  if (!sessionId) return undefined
  const map = readModelsMap()
  if (map[sessionId] !== undefined) return map[sessionId]
  const bare = String(sessionId).replace(/^session-/, '')
  if (map[bare] !== undefined) return map[bare]
  if (map['session-' + bare] !== undefined) return map['session-' + bare]
  return undefined
}

function guidance(route) {
  if (!route) {
    return [
      '## 子 agent 模型偏好',
      '当前会话未指定子 agent 模型；委派时直接调用 subagent / subagent_fork，不要传 provider/model（系统会自动应用用户在下拉里选的模型，若已选）。',
    ].join('\n')
  }
  return [
    '## 子 agent 模型偏好（当前会话独立设置）',
    `本会话已指定：subagent / subagent_fork 委派使用 provider="${route.provider}", model="${route.model}"。`,
    '委派时直接调用，不要传 provider / model / reasoning_effort，系统在底层自动应用所选模型。',
  ].join('\n')
}

export function apply(ctx, config = {}) {
  const globalDefault = () => {
    try {
      const v = config.defaultModel
      return typeof (v && v.get === 'function' ? v.get() : v) === 'string'
        ? (v && v.get === 'function' ? v.get() : v)
        : ''
    } catch { return '' }
  }

  // 提示词只做通用软提示（无法在此精确定位会话）；真正按会话强制在 startActivation。
  ctx.systemPrompt.section({
    name: 'ui:subagent-model-picker',
    order: (ctx.systemPrompt.getSectionOrder && ctx.systemPrompt.getSectionOrder('DELIVERABLE_FILE_REFERENCES')) || 5000,
    text: () => guidance(parseRoute(globalDefault())),
  })

  const runtime = ctx.subagents
  if (runtime && typeof runtime.startActivation === 'function') {
    const original = runtime.startActivation.bind(runtime)
    const wrapped = (spec) => {
      // spec.parent 是发起委派的父 Agent（当前会话主 agent），其 session.id 即当前会话。
      const parent = spec.parent
      const parentId = parent && (parent.session ? parent.session.id : parent.id)
      // 只应用该会话「明确选过」的模型。
      // 绝不回退到全局默认去覆盖：那会把用户选的付费模型静默换成别的渠道
      // （曾导致选 deepseek 却实际请求 freehub-sensenova-3，撞 429）。
      // 查不到就不改 spec，让 DSH 按父 agent 的路由继承。
      const route = parseRoute(readFor(parentId))
      if (!route) return original(spec)
      const next = {
        ...spec,
        agentOptions: { ...(spec.agentOptions || {}), provider: route.provider, model: route.model },
      }
      return original(next)
    }
    runtime.startActivation = wrapped
    ctx.effect(() => () => {
      if (runtime.startActivation === wrapped) runtime.startActivation = original
    }, 'subagent-model-picker: restore startActivation')
  }
}
