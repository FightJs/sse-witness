# SSE 见证首版规格

固定规则集 `anthropic-messages/2023-06-01/witness-v1`。依据 Anthropic Messages 的流式事件顺序，支持文本和工具调用内容块。规则集版本由本工具维护。[流式 Messages](https://platform.claude.com/docs/en/build-with-claude/streaming) · [SSE 帧格式](https://html.spec.whatwg.org/multipage/server-sent-events.html#parsing-an-event-stream)

| 规则 | 条件 | 必须保持的关系 |
| --- | --- | --- |
| MESSAGE_REENTRY | 消息仍开启时出现不同 ID 的 message_start | different-id |
| BLOCK_PAIR | 消息开启时重复启动仍开启的索引，或停止未开启的索引 | duplicate-start / wrong-index / orphan-stop |
| MESSAGE_UNFINISHED | 用户确认录制完整，最后一条 SSE 帧完整，且 EOF 时消息仍然开启 | end-of-stream |

同 ID 的重复开启作为兼容处理，不重置状态。ping 可穿插。错误帧、扩展块、坏 JSON、显式事件名不匹配、已关闭索引再次开启、收尾元数据后出现内容块等其他未覆盖的生命周期边界均返回无法判定。首次确定的违例会停止规则扫描，后续帧仍出现在时间线中。录制上限 10 MB 和 20,000 个数据事件，Worker 内分析。时间线仅展示规范事件名与行号，默认显示首 200 行并以 200 行为单位翻页。

JSON 只包含固定规则版本、违例标识、关系和合成事件。HTML 使用同一合成见证生成，可断网打开。独立 TypeScript 测试使用同一规则实现，运行时不依赖项目或联网。首版自带 12 个合成示例。

## 开发交接

阅读本文件和 PRD。先写首个违例、未知边界及输入秘密不进入见证的检查；再实现共享解析与规则、固定模板及同规则复验；最后接入本地导入、时间线和三个下载入口，验证桌面、窄屏、离线 HTML 与独立测试。README 记录实际复验证据。远程发布按当前授权执行。
