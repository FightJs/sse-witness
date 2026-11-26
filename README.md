# SSE 错误见证生成器

在浏览器中检查 Anthropic Messages SSE 录制的生命周期，定位首个已覆盖的违例，再用固定假数据生成可复验的合成见证。适合需要把事件顺序问题写入 issue 或回归测试的 SDK、网关和前端维护者。

[打开 GitHub Pages 演示](https://fightjs.github.io/sse-witness/)

![Chromium 中的不同消息 ID 重入示例](docs/chromium.png)

## 快速开始

需要 Node.js 22.18+；本次使用 22.23.1 验证。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。页面默认载入一个合成的消息重入示例。可以粘贴或导入 UTF-8 SSE 文本，选择「分析录制」，在右侧查看事件和行号。内置 12 个示例，涵盖正常、违例和无法判定三类结果。

## 复现不同消息 ID 重入

- **场景**。网关重试后，客户端收到两条相邻的 `message_start`，第一条消息还没有结束。
- **任务**。复现两次开启之间的 ID 关系，同时让样例可以公开。
- **操作**。选择「消息重入 · 不同 ID」，下载 JSON fixture、离线 HTML 或 TypeScript 测试。
- **结果**。Chromium 在第 4 行定位到 `MESSAGE_REENTRY`。下载的见证只包含 `msg_0`、`msg_1` 两个合成消息 ID，其余值也来自固定模板。独立 TypeScript 测试复验同一规则及 `different-id` 关系。[实测 JSON](docs/message-reentry.json)

把下载的测试放到任意目录，使用 Node.js 22.18+ 运行：

```sh
node sse-witness.test.ts
# Verified: MESSAGE_REENTRY / different-id
```

JSON 适合导入自己的测试框架。离线 HTML 自带解释和完整合成事件，浏览器直接打开即可。复验结果只说明本项目的相同规则和关系被触发，SDK 自身的回归测试需要调用该 SDK 的解析入口。

## 输入范围

规则集为 `anthropic-messages/2023-06-01/witness-v1`，覆盖普通文本和工具调用块。录制上限为 10 MB 和 20,000 个数据事件。

| 规则 | 触发条件 |
| --- | --- |
| `MESSAGE_REENTRY` | 消息尚未结束，收到另一个 ID 的开启事件 |
| `BLOCK_PAIR` | 重复开启仍开启的索引，或停止一个未开启的索引 |
| `MESSAGE_UNFINISHED` | 录制已确认完整、末帧完整，EOF 时仍有消息开启 |

同 ID 重复开启按兼容路径继续检查。遇到服务端错误、未知事件、扩展内容块、坏 JSON 或不支持的事件顺序时，若此前没有确定的违例，显示「无法判定」。只有确认录制覆盖完整响应才会判断终止事件缺失。

录制进入浏览器 Worker。三个下载只读取规则复验成功的固定模板，原始正文、模型名、工具参数、消息 ID 和行号均保留在本地分析流程中。[规则规格](SPEC.md)

## 验证与贡献

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

类型检查、18 项自动测试和静态构建通过。Chromium 验证了 390 像素窄屏、录制导入、时间线分页、三个下载、离线 HTML 与独立 Node 复验。导入含私有标记的合成录制时，网络检查仅允许读取同源静态 Worker 脚本，三个工件均未包含私有标记。

反馈规则边界时，可附合成 SSE、预期规则与实际结果。增加例子时，在 `examples.ts` 中声明预期状态，核心测试会运行该例。许可证待确定。

[Anthropic 流式事件顺序](https://platform.claude.com/docs/en/build-with-claude/streaming) · [WHATWG SSE 帧格式](https://html.spec.whatwg.org/multipage/server-sent-events.html#parsing-an-event-stream)
