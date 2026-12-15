# 子 agent 模型选择器

DSH 自带的聊天框模型框只控制「当前主会话」用哪个模型，按官方设计不提供「子 agent 用哪个模型」的独立入口。本插件补上这个能力。

## 功能

- 在聊天输入框的工具行右侧增加一个「子模型」下拉框。
- 可选模型来自宿主模型目录 API（`ctx.get('remote.models').catalog()`），与主模型下拉**同源、全量**（兼容旧版 `remote.session.modelCatalog()`）。
- **按会话独立**：每个会话（sessionId）保存自己的选择，A 会话改模型不影响 B 会话。
- 选择写入插件的 volatile 配置 `models` 字典，重启后仍保留；通过 `configForms` 通道读写，不产生聊天记录。
- 主 agent 委派 `subagent` / `subagent_fork` 时，**省略** `provider` / `model` / `reasoning_effort`，由插件在 `ctx.subagents.startActivation` 层按当前会话强制注入所选模型。
- 未单独选择的会话**不覆盖**，按父 agent 路由继承。

## 使用

1. 在聊天框工具行找到「子模型」下拉，选择模型。
2. 之后本会话委派子任务时会自动使用所选模型。
3. 换会话后各自维持自己的选择。

## 配置

- `defaultModel`：全局兜底默认值（当前会话未单独选择时仅用于提示词软提示，不用于强制覆盖）。
- `models`：会话级选择字典（sessionId → provider/model），由下拉自动维护。

## 版本兼容

- DSH ≥ 0.3.0：使用 `remote.models.catalog()`。
- 旧版 DSH：回退 `remote.session.modelCatalog()`。
