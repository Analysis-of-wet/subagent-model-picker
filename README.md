# 子 agent 模型选择器（`@local/subagent-model-picker`）

DeepSeek Harness（DSH）插件：在聊天框为**每个会话独立**选择子 agent 使用的模型，选项与主模型目录一致（支持全量模型）。

DSH 自带的聊天框模型框只控制「当前主会话」用哪个模型，按官方设计不提供「子 agent 用哪个模型」的独立入口。本插件补上这个能力。

## 功能

- 在聊天输入框工具行右侧增加一个「子模型」下拉框。
- 可选模型来自宿主模型目录 API（`ctx.get('remote.models').catalog()`，与主模型下拉**同源、全量**；兼容旧版 `remote.session.modelCatalog()`）。
- **按会话独立**：每个会话（sessionId）保存自己的选择，A 会话改模型不影响 B 会话。
- 选择写入插件 volatile 配置 `models` 字典，重启后保留；通过 `configForms` 通道读写，不产生聊天记录。
- 主 agent 委派 `subagent` / `subagent_fork` 时**省略** `provider` / `model` / `reasoning_effort`，由插件在 `ctx.subagents.startActivation` 层按当前会话强制注入所选模型。
- 未单独选择的会话**不覆盖**，按父 agent 路由继承。

## 安装

在 DSH 插件管理中安装本地目录，或：

```
dsh plugin --profile desktop add link:<本插件目录绝对路径>
```

装完重启 DSH。

## 配置

- `defaultModel`：全局兜底默认值（当前会话未单独选择时仅用于提示词软提示，不用于强制覆盖）。
- `models`：会话级选择字典（sessionId → provider/model），由下拉自动维护。

## 版本兼容

- DSH ≥ 0.3.0：使用 `remote.models.catalog()`。
- 旧版 DSH：回退 `remote.session.modelCatalog()`。

## 结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半侧：系统提示词段、`startActivation` 包装、会话级模型读取 |
| `client.js` | Client 半侧：composer 下拉、模型目录拉取、configForms 读写 |
| `cordis.patch.yml` | bundle patch，插入插件 row |
| `locale/*.json`、`icon.svg`、`docs/DETAIL.md` | 插件管理展示元数据与详情页 |
