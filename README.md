# Chamber Meeting

OpenChamber 的会议扩展：把一场会议从**录音**一路做到**会议纪要文件**。

录音 → AI 转写与发言人分离 → 确认参与人 → AI 整理纪要 → 确认会议内容 → AI 生成文件 → 获取会议文件。

七个步骤里四个需要人工确认，三个由后台服务自动完成，中间产物全部落在本地，不依赖云端。

## 特性

- **本地录音**：面板 iframe 拿不到麦克风，采集由本地服务执行，原始 PCM 写进 `data/audio/<会议 id>/<录音 id>.wav`。Windows（dshow）/ macOS（avfoundation）/ Linux（pulse、alsa、arecord）各自适配，支持暂停续录，WAV 保持连续。
- **实时转写**：服务与识别服务保持 WebSocket 长连接（vLLM Realtime 协议），音频按 200ms 批量上行以压低帧开销，面板轮询增量文本。离线转写走同一套服务。
- **说话人分离**：本地服务按 4 秒 / 步进 2 秒滑窗取声纹向量 → 聚类 → 连续同簇并成一轮 → 每轮单独送识别，文字天生带发言人归属。声纹库按模型名过滤，认人分 `matched / pending / unknown` 三档。
- **纪要生成**：按后台配置的提示词模板生成摘要、会议过程、关键结论与待办事项。模型来源优先复用 OpenChamber「设置 → 服务商」里已配好的服务商与密钥。
- **文档产出**：转写全文、会议纪要（DOCX / PDF）、待办清单、原始录音。DOCX 模板上传后可直接渲染，服务端自行解析 docx 版式并绘制 PDF，支持页面尺寸、字体、缩进、表格合并、页眉页脚页码域。
- **文件使用**：五份产物可单独下载、预览，或勾选后打包成 zip；也可一键投递到 PIC 的收件箱。
- **数据本地化**：SQLite 存储，录音与上传件都在扩展目录下，路径可通过 `CM_DATA_DIR` / `CM_DB_PATH` 改到别处。

## 快速开始

### 前置条件

| 依赖 | 说明 |
| --- | --- |
| OpenChamber | `>= 1.24.0` |
| Node.js 20+ | 构建与服务运行时 |
| FFmpeg | 录音与音频解码。Windows：`winget install Gyan.FFmpeg`；macOS：`brew install ffmpeg`；Linux：`sudo apt install ffmpeg` |
| 识别服务 | vLLM Realtime 协议的转写服务（crispasr / audio.cpp 一类），地址在面板配置 |

Linux 上也可用 `arecord`（alsa-utils）；macOS / Linux 备用 `sox`。

### 构建

```bash
npm install
npm run build
```

产物：`panel/main.js`（面板）与 `service/main.js`（本地服务）。仓库里已提交构建产物，装好依赖后可直接运行。

### 开发

```bash
npm run watch      # 面板增量构建
npm run preview    # 构建并在浏览器预览（未连接宿主，读本地缓存）
npm run typecheck  # 面板 + 服务两份 tsconfig 一起检查
```

## 配置

配置在扩展面板的「后台管理」里，写入 `service-config.json`（已在 `.gitignore` 中，属于运行时文件）。

| 配置项 | 作用 |
| --- | --- |
| 识别服务地址与会话 | 转写服务地址、可选模型 |
| 声纹向量化接口 | 填了就用外部向量服务，留空则退回识别服务自带的说话人与声纹标签 |
| 声纹规范值 | 认人阈值，默认 0.5（CAM++ 口径） |
| 纪要整理设置 | 模型来源、提示词模板 |
| 允许本机网页访问 | 打开后本机页面可免令牌直连本地服务（`allowLocalOrigins`） |

服务默认监听宿主分配的临时端口，并额外固定监听 `41933`，供自建 web 服务托管的页面自动发现。

## 可选：独立声纹向量服务

`crispasrembed/` 是基于 FunASR CAM++ 的向量化服务，输入音频、输出单位化 Float32 声纹向量，与转写服务解耦、可单独部署（目标环境 Mac Mini M4）。

它只做「音频 → 向量」：转写归识别服务，聚类归本地服务。拆分后可独立更换向量模型、专机跑推理，且任一服务故障不影响另一侧。

```bash
cd crispasrembed
bash start.sh                    # 首次会建 .venv、装依赖、下载模型
python cli.py selftest           # 27 项纯数学自检，不需要模型
python server.py --port 8090     # 启动
```

接口、参数、排错见 [`crispasrembed/README.md`](crispasrembed/README.md)。

## 项目结构

```
chamber-meeting/
├── src/                     # 面板前端（TypeScript，esbuild 打成 IIFE）
│   ├── app/                 # 外壳、步骤流、生命周期、状态
│   ├── components/          # 通用 UI 组件
│   ├── pages/               # 各步骤页面：录音、参与人、纪要、文件、设置…
│   ├── services/            # 录音、转写、声纹、纪要、产物生成
│   ├── state/               # 会议状态、模型与模板配置
│   ├── utils/               # docx/xlsx/pdf/zip 等自实现工具
│   └── openchamber/         # 宿主桥接与直连服务通道
├── service/                 # 本地服务（Node，esbuild 打成 CJS）
│   ├── handlers/            # 路由处理：会议、录音、采集、转写、声纹、纪要、导出…
│   ├── recorder.ts          # 跨平台录音后端探测
│   ├── capture.ts           # 麦克风采集会话（单例）
│   ├── asr.ts               # 识别服务客户端
│   ├── diarize*.ts          # 说话人分离
│   ├── llm.ts               # 模型调用
│   ├── docx-layout.ts       # docx 版式解析 → PDF
│   └── schema*.sql          # SQLite 迁移
├── panel/                   # 构建产物（panel/index.html + main.js）
├── crispasrembed/           # 可选的 Python 声纹向量服务
└── scripts/preview.mjs      # 本地预览
```

## 数据存储

| 路径 | 内容 |
| --- | --- |
| `meeting.db` | SQLite：会议、参与人、转写分段、发言人、声纹、待办、模板 |
| `data/audio/<会议 id>/` | 原始录音 WAV |
| `data/tmp/` | 上传临时件，启动时清理 |
| `service-config.json` | 运行时配置 |

数据库、录音目录、上传件与运行时配置均已排除在版本库外。

## 浏览器与平台

面向现代浏览器（Chrome / Edge / Safari / Firefox 近两年版本）。采集依赖本机录音程序，服务只监听回环地址。

## 许可证

[MIT](LICENSE) © 2026 brainybuilds