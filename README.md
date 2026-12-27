# LilGree Agent ChatGPT

一个中文多模型工作台。把写作、编程、研究和生活助手分组，各自保留模型、指令、记忆与对话。邀请多位助手在同一群聊里互相评议、共同写稿。支持第三方模型和本机 Ollama。

[在线使用网页版](https://lilgree-agent.lilgree.chatgpt.site) · [下载桌面版](https://github.com/lilgree548-cyber/lilgree-agent-electron-ChatGPT/releases/latest) · [深色界面](screenshots/night.png) · [手机界面](screenshots/mobile.png) · [安装与验证](RELEASE.md)

![LilGree 主界面](screenshots/home.png)

## 从第一次对话开始

1. 点击侧栏顶部的 **新建分组** 或 **新建 Agent** 来整理和创建助手。要开始新对话，点击助手旁的 **…** 并选择「新对话」。点输入框左下角切换模型服务，可搜索模型名或服务商。默认文本通道先请求 Pollinations，失败后会尝试 LLM7。匿名服务可能限流，也可能长期不可用。
2. 点输入框下方的任务按钮填入草稿，按需补充后发送。用 **Shift + Enter** 换行，**⌘ / Ctrl + K** 查找标题和正文。浏览器可能保留部分快捷键，也可以直接使用侧栏按钮。
3. 点左上方的助手名称修改指令和头像。点输入框右下方的记忆按钮管理跨对话偏好。助手旁的 **…** 可置顶、编辑和删除。悬停一秒可查看说明。
4. 从 **＋**、拖放或粘贴添加文本、代码、PDF 或图片。PDF 为尽力提取，扫描件不支持 OCR。图片请选支持视觉的模型。对话可导出 Markdown，设置中可导出与追加助手定义，导出不含密钥、服务地址、独立记忆或聊天记录。

## 让多个 Agent 一起完成任务

从侧栏点 **新建群聊**，按发言顺序选至少两位助手。各自的模型、指令和工具设置继续生效。点击群名可以调整成员和模式。

- **小组讨论** 可选一轮分享观点，或两轮互相评议。后发言的助手能看到之前的有效回复。
- **共同创作** 每位助手先贡献一次，再由指定主笔整合成稿。点击 **保存成稿** 单独下载作品，或从顶部导出带署名的完整群聊。
- **试一试** 选通用助手、研究助理和写作助手，让写作助手担任主笔。输入「为街区书店策划周六下午三点的开业活动，写一封 150 字以内的邀请函，说明如何参与」。
- **用量与隐私** 三人两轮讨论会发言六次，三人共同创作会发言四次。工具调用和免费通道切换可能增加请求数。停止会取消剩余发言。群聊历史与附件会发给参与模型，包括后来加入的成员。单聊记录不带入，长期记忆默认关闭。开启后，模型输出可能透露记忆内容。请避免分享敏感资料。

![新建群聊与指定主笔](screenshots/rooms.png)

## 选择运行方式

- **Mac 和 Windows** 在发布页下载与你的架构匹配的安装包。Mac 将应用拖入「应用程序」。新版采用独立应用标识，不覆盖原版数据。设备策略可能拦截未经公证或未签名的应用，请遵循本机的安全设置。
- **本地模型** 安装并启动 [Ollama](https://ollama.com/)，运行 `ollama pull qwen2.5:1.5b`，然后在模型服务中选择 Ollama 并检测本机。模型权重需要另行下载。选择支持工具的模型才能调用工具。
- **自定义 API** 选择「自定义」，填写 OpenAI 兼容的 Base URL（例如 `https://api.openai.com/v1`）、模型 ID 和自己的密钥。服务需支持流式 Chat Completions。远程地址须为 HTTPS。供应商设置在当前本地账号中共享，每个助手可单独选择服务商和模型。
- **网页** 静态版直连所选服务。部分服务会受浏览器跨域或本地网络限制，可改用桌面版。演示模式可离线测试计算器和时间查询，不调用大模型。

## 隐私与授权

本地账号用于区分工作资料，无云端同步，也不提供设备级加密。桌面端按账号保存工作区、对话与配置，API 密钥通过 Electron safeStorage 存储。网页版按账号使用浏览器本地存储，密钥只保留在当前标签页的内存中。清除站点数据会删除本地记录。建议在可信设备使用，定期导出重要内容。

使用在线模型时，消息、相关上下文、已设置的记忆、适用的附件和工具结果会发送到所选服务。切换服务后继续已有对话也会发送历史记录。请勿向公共免费通道提供敏感内容。桌面端读取、写入工作区文件或请求网页前会弹出确认，请核对路径或地址。网页版工具仅有计算和时间。

## 开发与构建

使用 Node.js 24 和 Python 3。运行下列命令启动 Electron。

```sh
npm ci
npm run check
npm run build:web
npm test
npm start
```

静态版可用 `python3 -m http.server 8080 --bind 127.0.0.1 --directory web` 测试。修改共享界面后请重新生成 web/ 与 docs/。图标子集通过 `node scripts/assets.js` 更新。

使用 `python3 scripts/make-icon.py` 生成桌面图标，在 macOS 运行 `npm run dist:mac` 或在 Windows 运行 `npm run dist:win`。推送与 package.json 一致的版本标签将触发独立的 Mac arm64、Mac x64 和 Windows x64 构建，验证打包应用的首屏后发布安装包及 SHA-256 清单。

## 来源

本项目基于 [LilGree Agent Electron](https://github.com/lilgree548-cyber/lilgree-agent-electron/tree/07563bd) 精修，沿用 [MIT 许可证](LICENSE)。界面采用 [Lucide 图标](src/renderer/lucide-license.txt)。ChatGPT 为项目版本标识。本项目独立开发，与 OpenAI 无官方隶属关系，不附带 ChatGPT 订阅、API 密钥或保证可用的免费额度。

## 界面回归测试

安装 Python Playwright 后可运行以下命令。脚本使用临时浏览器配置与本地 HTTP 服务，模拟模型响应，不需要密钥，不读取个人对话。

```sh
python3 -m pip install playwright==1.56.0
python3 -m playwright install chromium
python3 scripts/check-ui.py
```

测试覆盖上传并裁剪头像、助手间草稿隔离、中文输入法回车、计算器、Markdown 导出、账号切换、历史搜索、删除确认、移动端导航、自定义服务流式回复和记忆传递。
