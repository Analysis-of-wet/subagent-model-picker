/* global window */
/**
 * 子 agent 模型选择器 —— Client 半侧（会话级隔离，无聊天记录）。
 *
 * 在 composer 工具行右侧放下拉。用 configForms 读写插件的 models 字典（key=sessionId），
 * 各会话独立，且 configForms 读写不产生聊天记录。
 */
window.__ModuleLoader__.load({
  id: '@local/subagent-model-picker',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NAMESPACE = 'subagent-model-picker';

    function readService(ctx, name) {
      if (!ctx) return undefined;
      try {
        const get = ctx.get;
        if (typeof get === 'function') {
          const found = get.call(ctx, name);
          if (found !== undefined) return found;
        }
      } catch (_) {}
      try { return ctx[name]; } catch (_) { return undefined; }
    }

    const FALLBACK_MODELS = [
      { value: 'trae/glm-5.3-flash', label: 'GLM-5.3-Flash (Trae)' },
      { value: 'workbuddy/hy4flash-free', label: 'Hy4 flash 免费 (WorkBuddy)' },
    ];

    /**
     * 拉取主模型全量目录（与主模型下拉同源）。
     * DSH 0.3.0 起用 ctx.remote.models.catalog()；旧版是 ctx.remote.session.modelCatalog()
     * （见 upgrade-guide/v0.2.3-alpha.3/models-remote）。两代都尝试以兼容新旧宿主。
     */
    async function loadCatalog(ctx) {
      try {
        const tryList = [];
        // 0.3.0：remote.models 是独立命名空间服务，必须整名 ctx.get('remote.models')。
        const modelsNs = readService(ctx, 'remote.models');
        if (modelsNs && typeof modelsNs.catalog === 'function') {
          tryList.push(() => modelsNs.catalog());
        }
        // 旧版兜底：remote.session.modelCatalog()。
        const sessionNs = readService(ctx, 'remote.session');
        if (sessionNs && typeof sessionNs.modelCatalog === 'function') {
          tryList.push(() => sessionNs.modelCatalog());
        }
        for (const call of tryList) {
          let res;
          try { res = await call(); } catch (_) { continue; }
          if (!res || res.ok !== true || !res.value || !Array.isArray(res.value.groups)) continue;
          const out = [];
          for (const group of res.value.groups) {
            for (const model of (group.models || [])) {
              out.push({
                value: `${group.id}/${model.id}`,
                label: `${model.name || model.id} · ${group.name || group.id}`,
              });
            }
          }
          if (out.length > 0) return out;
        }
        return [];
      } catch (_) { return []; }
    }

    function getForm(ctx) {
      const forms = readService(ctx, 'configForms');
      if (!forms || typeof forms.get !== 'function') return undefined;
      try { return forms.get(NAMESPACE); } catch (_) { return undefined; }
    }

    function SubagentModelSelect({ ctx, sessionId }) {
      const [current, setCurrent] = React.useState('');
      const [note, setNote] = React.useState('载入中');
      const [saving, setSaving] = React.useState(false);
      const [models, setModels] = React.useState(FALLBACK_MODELS);

      React.useEffect(() => {
        let cancelled = false;
        loadCatalog(ctx).then(list => { if (!cancelled && list.length) setModels(list); });
        return () => { cancelled = true; };
      }, [ctx]);

      // 订阅配置表单，按 sessionId 读本会话选择。
      React.useEffect(() => {
        const form = getForm(ctx);
        if (!form || typeof form.subscribe !== 'function') { setNote('无配置通道'); return; }
        const read = () => {
          const snap = typeof form.getSnapshot === 'function' ? form.getSnapshot() : null;
          if (!snap) return;
          if (snap.status === 'unavailable') { setNote('命名空间不可用'); return; }
          const value = snap.value || {};
          const map = value.models || {};
          const selected = sessionId ? map[sessionId] : undefined;
          if (typeof selected === 'string' && selected) {
            setCurrent(selected);
            setNote('OK');
          } else if (snap.status === 'ready') {
            setCurrent('');
            setNote('未设置');
          }
        };
        read();
        const off = form.subscribe(read);
        return typeof off === 'function' ? off : undefined;
      }, [ctx, sessionId]);

      const onChange = async (event) => {
        const value = event.target.value;
        if (!value) return;
        setCurrent(value);
        setSaving(true);
        setNote('保存中…');
        try {
          const form = getForm(ctx);
          if (!form || typeof form.mutate !== 'function') { setNote('无配置通道'); setSaving(false); return; }
          if (!sessionId) { setNote('无会话'); setSaving(false); return; }
          const ok = await form.mutate([{ op: 'set', path: ['models', sessionId], value }]);
          setNote(ok ? '已保存✓' : '保存被拒绝');
        } catch (_) {
          setNote('保存失败');
        } finally {
          setSaving(false);
        }
      };

      return h('label', {
        title: '选择本会话子 agent 使用的模型（各会话独立）',
        style: { display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px' },
      },
        h('span', { style: { opacity: 0.7 } }, '子模型'),
        h('select', {
          value: current,
          onChange,
          disabled: saving,
          style: {
            maxWidth: '130px', fontSize: '12px', padding: '2px 4px', cursor: 'pointer',
            borderRadius: '4px', border: '1px solid var(--dsw-alias-border-color, rgba(128,128,128,0.4))',
            background: 'transparent', color: 'inherit',
          },
        },
          h('option', { value: '' }, '载入中…'),
          models.map(m => h('option', { key: m.value, value: m.value }, m.label))
        ),
        h('span', { style: { fontSize: '10px', opacity: 0.6 } }, note)
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'subagent-model-picker',
          order: 50,
          label: '子 agent 模型',
        }, function Entry(props) {
          return h(SubagentModelSelect, { ctx, ...props });
        }));
      },
    };
  },
});
