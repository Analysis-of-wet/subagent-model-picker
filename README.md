# 子 agent 模型选择器（`@local/subagent-model-picker`）

DeepSeek Harness（DSH）插件：在聊天框为**每个会话独立**选择子 agent 使用的模型，选项与主模型目录一致（支持全量模型）。

DSH 自带的聊天框模型框只控制「当前主会话」用哪个模型，按官方设计不提供「子 agent 用哪个模型」的独立入口。本插件补上这个能力。

## 它解决什么问题

在使用子 agent（`subagent` / `subagent_fork`）时，你常常希望：

- 主 agent 用一个模型（如 GLM、DeepSeek）、子 agent 用另一个模型（如混合不同厂商模型做交叉验证）；
- **不同会话**使用不同的子 agent 模型，互不干扰；
- 可选模型与主模型下拉框一样是**全量**的（WorkBuddy、Trae 接入的所有模型都在）。

DSH 自带的 composer 模型框只切换主会话自身的模型，不提供子 agent 的独立模型选择，也没有按会话隔离的子模型偏好。本插件补齐这两点。

## 功能

### 每个会话独立选择子模型

插件为**每一个会话（sessionId）单独保存**子 agent 模型选择：

- 会话 A 选择 `trae/glm-5.3-flash`，会话 B 选择 `workbuddy/deepseek-v4.1-flash`——两者互不影响，切换会话时下拉自动显示该会话自己的选择。
- 选择保存在插件配置的 `models` 字典（key = sessionId，value = `provider/model`），会持久化到 profile 配置中，**重启后仍然保留**。
- 写入通过 DSH 官方 `configForms` 通道完成，不产生聊天记录、不刷屏。

### 全量模型选项（与主模型同源）

- 下拉选项通过宿主模型目录 API（DSH 0.3+ 的 `ctx.get('remote.models').catalog()`，旧版回退 `remote.session.modelCatalog()`）动态拉取，**与主模型下拉框一模一样**；
- 因此主模型能选的任意已接入 provider/model（包括 WorkBuddy、Trae 以及所有自定义渠道），子模型也能选。

### 代码级强制注入

- 主 agent 委派子 agent 时无需传 `provider` / `model`（省略即可）；
- 插件在 `ctx.subagents.startActivation` 层，按**发起委派的当前会话 id** 查出该会话所选模型，并在创建子 agent 前强制注入 `agentOptions.provider/model`；
- 因此即使主 agent 传错或省略参数，子 agent 仍按该会话的下拉选择运行——不依赖模型「自觉」。

### 不覆盖未选择会话

- 某个会话**没有单独选择**时，插件不做任何覆盖，让子 agent 按父 agent 路由正常继承，不会把用户选的模型静默换成别的。

## 使用

1. 在聊天框工具行右侧找到「子模型」下拉，选择一个模型；
2. 之后在该会话内委派子任务，子 agent 就会使用所选模型；
3. 切换到另一个会话时，下拉显示那个会话自己的选择，互不串扰。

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
