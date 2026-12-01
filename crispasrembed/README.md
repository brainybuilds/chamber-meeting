# crispasrembed

基于 **FunASR CAM++** 的音频向量化服务：输入音频，输出说话人声纹向量（单位化 Float32）。
目标运行环境是 Mac Mini M4，与 chamber-meeting 的识别服务解耦、单独部署。

**它只做一件事：音频 → 向量。** 不做文字转写，也不做说话人聚类——
转写由识别服务（crispasr）负责，聚类由 chamber-meeting 的本地服务拿本服务的向量完成
（见 `service/diarize-local.ts`：滑窗取向量 → 聚类 → 逐轮转写），本服务只把「某一段声音」变成向量。

---

## 为什么单独拆出来

原来声纹向量是识别服务附带的（服务端 `--diarize-embedder titanet`）：想换向量模型、
想升级显卡、想让 Mac Mini 专机跑推理，都必须动识别服务。拆开之后：

* 向量模型可以独立更换（CAM++ / 别的 FunASR 声纹模型），升级只影响这一个进程；
* Mac Mini M4 可以专机跑向量化，识别服务留在原来的机器上；
* 它挂了不影响转写，转写挂了也不影响它——两边各自有健康检查。

---

## 目录结构

| 文件 | 职责 |
| --- | --- |
| `server.py` | HTTP 服务（FastAPI）：健康检查、向量化、批量、比对 |
| `cli.py` | 命令行：`selftest` / `embed` / `verify`，部署前用它核对安装 |
| `embedder.py` | CAM++ 与 FSMN-VAD 的封装：加载、切段、推理、设备退路 |
| `audio_io.py` | 音频解码（RIFF 自解析，ffmpeg / soundfile 兜底）与重采样 |
| `voiceprint.py` | 单位化、加权平均、余弦相似度、Float32 字节编解码 |
| `settings.py` | 运行参数：命令行 > 环境变量 > 默认值 |
| `start.sh` | Mac 一键：建 venv、装依赖、启动 |
| `requirements.txt` | 依赖清单（Python 3.10 - 3.12） |

---

## 安装与启动（Mac）

```bash
cd crispasrembed
bash start.sh                          # 首次会建 .venv、装依赖、下载模型
```

手动方式（注意用国内源）：

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
python cli.py selftest                 # 27 项纯数学自检，不需要模型，装完先跑它
python server.py --port 8090           # 启动服务
```

`start.sh` 每次启动都会校验依赖能否导入，缺了就自动装；
想强制更新依赖用 `FORCE_INSTALL=1 bash start.sh`，安装日志落在 `install.log`。

### 安装源

**pip 依赖**：`start.sh` 默认走清华源（同步完整，torch 的 macOS arm64 wheel 也有）：

```bash
bash start.sh                                                     # 默认清华
PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple bash start.sh   # 换阿里云
PIP_INDEX_URL=off bash start.sh                                   # 走官方 PyPI
```

镜像失败（403 / 证书 / 超时）会自动退回官方源重试一次。想全局生效，写进 pip 配置：

```bash
pip config set global.index-url https://pypi.tuna.tsinghua.edu.cn/simple
```

备选镜像：阿里云 `https://mirrors.aliyun.com/pypi/simple`、
中科大 `https://pypi.mirrors.ustc.edu.cn/simple`、
腾讯 `https://mirrors.cloud.tencent.com/pypi/simple`。

**模型权重**：从 **ModelScope** 拉取（`modelscope.cn`，国内站点，直连即可，不需要镜像）——
CAM++ 约 30 MB、FSMN-VAD 约 1 MB，缓存在 `~/.cache/modelscope`（可用 `--model-cache` 改到外置盘）。
万一走到 HuggingFace 的路径，服务已默认把 `HF_ENDPOINT` 指向 `hf-mirror.com`；
想改用官方源就自己 `export HF_ENDPOINT=https://huggingface.co`。

### 关于设备（M4）

默认 **CPU** 推理，够用且最稳。想试 GPU：

```bash
python server.py --device auto         # cuda → mps → cpu 自动选
python server.py --device mps          # 强制 MPS
```

MPS 上个别算子不被 torch 支持是常态，因此本服务有两层退路：**加载阶段**和**首次推理**
在 MPS/CUDA 上失败时，都会自动改用 CPU 重载模型再跑，日志里会写清楚原因。

---

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查：模型状态、维度、设备、累计统计 |
| GET | `/v1/models` | 模型清单（`id` 就是要填进配置的模型名） |
| POST | `/v1/audio/embeddings` | 单文件向量化，支持切片与分段向量 |
| POST | `/v1/audio/embeddings/batch` | 多文件向量化，单个文件失败不影响其它 |
| POST | `/v1/audio/embeddings/verify` | 两段音频比相似度（标定阈值用） |

交互式文档在 `/docs`。

### 请求参数（`/v1/audio/embeddings`，multipart 表单）

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `file` | 是 | 音频文件。16 kHz 单声道 WAV 最省事（面板录音就是这个格式） |
| `start_ms` / `end_ms` | 否 | 只算这一段（毫秒）。识别服务给出发言人区间后按段请求时用 |
| `include_segments` | 否 | `true` 时额外返回每个语音片段的向量与时间 |
| `vad` | 否 | `false` 时跳过 VAD，整段当一个片段算（调用方已切好片段时用得上） |

### 返回字段

```json
{
  "object": "embedding",
  "model": "iic/speech_campplus_sv_zh-cn_16k-common",
  "dim": 192,
  "normalized": true,
  "embedding": [0.031, -0.077, "…共 192 个"],
  "duration_ms": 60000,
  "speech_ms": 42830,
  "segment_count": 12,
  "offset_ms": 0,
  "elapsed_ms": 812,
  "device": "cpu"
}
```

* `embedding`：**已单位化**的 Float32 向量，直接可以算余弦相似度；
* `speech_ms` / `segment_count`：VAD 认定为语音的时长与片段数——语音太少时（比如
  几乎全是静音）结果不可信，调用方可以据此决定要不要采用；
* `offset_ms`：请求带 `start_ms` 时回填切片起点，方便把分段向量的时间戳还原到整段录音；
* 出错时返回 `{"detail": "…"}`：`400` 音频读不了/切片不合理，`413` 超过大小上限，
  `401` 密钥不对，`503` 模型还在加载或加载失败，`502` 推理失败。

### 示例

```bash
# 整段音频 → 一个向量
curl -s -F "file=@meeting.wav" http://127.0.0.1:8090/v1/audio/embeddings | head -c 400

# 只算 12.5s - 30.2s 这一段，并带上分段向量
curl -s -F "file=@meeting.wav" -F "start_ms=12500" -F "end_ms=30200" \
     -F "include_segments=true" http://127.0.0.1:8090/v1/audio/embeddings

# 多文件
curl -s -F "files=@a.wav" -F "files=@b.wav" http://127.0.0.1:8090/v1/audio/embeddings/batch

# 两段音频像不像同一个人
curl -s -F "file1=@spk1.wav" -F "file2=@spk1-again.wav" \
     http://127.0.0.1:8090/v1/audio/embeddings/verify

# 健康检查
curl -s http://127.0.0.1:8090/health
```

---

## 与 chamber-meeting 对接

chamber-meeting 的「确认参与人」走的就是这套接口，链路如下：

```text
识别服务（只做转写）                本服务（CAM++）
  每一轮的纯文字          ◀──   本地服务：滑窗取向量 → 聚类 → 连续同簇并成一轮
        │                              ▲
        │                              └─ 每个窗口一次（/batch 批量接口）
        └──────── 服务侧按声纹库自动认人 ────┘
                     （matched / pending / unknown）
```

* **说话人由本地服务切分，不用识别服务的 `speaker` 标签**：实测那个字段给不出可用轮次
  （一段 22 秒的两人对话只返回一个标签，同一个人的两段录音标签还会乱跳）。本地服务按
  4 秒 / 步进 2 秒滑窗，用批量接口一次拿回几十个窗口向量，相似度达到门限（面板的
  「声纹规范值」）才算同一个人，连续同簇的窗口并成一轮；
* 轮次定好之后，每一轮单独送识别服务转写（只上传这一轮的音频），文字因此天生带发言人归属；
* 每位发言人的声纹 = 该簇窗口向量的平均（再单位化），入库与认人同一口径；
* 本地解码复用离线转写那套（16 kHz 单声道 WAV 直接读，其它格式交给 ffmpeg），每段录音只解码一次；
* 配置项在扩展面板的「录音大模型配置 → 声纹向量化接口」；**留空则退回识别服务自带的
  声纹与说话人标签**（服务端带 `--diarize-embedder` 的老路子），两条路都能用；
* 匹配、录入、重新匹配都在本地服务里完成，面板拿到的只有相似度与分档。

`start_ms` / `end_ms` 与 `/verify` 留给手工排查与阈值标定用——本地分离把窗口在自己这边
切好再按批上传，不依赖这两个参数。

对接时有三个必须注意的点：

* **模型名要一致。** 声纹库按 `model` 过滤（`service/handlers/speakers.ts` 里的
  `candidatesOf`），titanet 的条目和 CAM++ 的条目不可互相比较。服务侧用的是本服务
  响应里的 `model` 字段，所以配置里不需要再填模型名。
* **阈值要按 CAM++ 标定。** 旧默认值（规范值 0.75 / 可能值 0.3）是 titanet 口径，
  现在已经换成 CAM++ 的 0.5 / 0.25；若仍看到旧值，说明那份配置被手工调过。
  建议用 `verify` 接口跑一批同人 / 不同人的音频对，取分界点。
* **向量格式已经对齐。** 返回的是单位化 Float32 数组，与 `service/voiceprint.ts` 的
  `encodeEmbedding`（Float32 小端）一致，可以直接写进 `voiceprints.embedding` 这个 BLOB，
  不需要额外的量纲换算。

---

## 常驻运行（launchd）

`~/Library/LaunchAgents/ai.crispasrembed.plist`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ai.crispasrembed</string>
  <key>ProgramArguments</key>
  <array>
    <string>/Users/you/crispasrembed/.venv/bin/python</string>
    <string>/Users/you/crispasrembed/server.py</string>
    <string>--port</string><string>8090</string>
    <string>--device</string><string>auto</string>
  </array>
  <key>WorkingDirectory</key><string>/Users/you/crispasrembed</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/Users/you/crispasrembed/service.log</string>
  <key>StandardErrorPath</key><string>/Users/you/crispasrembed/service.err.log</string>
</dict>
</plist>
```

```bash
launchctl load ~/Library/LaunchAgents/ai.crispasrembed.plist
curl -s http://127.0.0.1:8090/health     # 状态应为 ok
```

局域网使用时建议加 `--api-key <密钥>`：除 `/health` 与文档页外都要带
`Authorization: Bearer <密钥>` 或 `X-API-Key: <密钥>`。

---

## 命令行

```bash
python cli.py selftest                          # 纯数学与解析自检，不加载模型
python cli.py embed meeting.wav --segments      # 看每一段的切法与维度
python cli.py embed a.wav b.wav --out vectors/  # 批量存成 .npy + .json（回填声纹库用）
python cli.py verify a.wav b.wav --threshold 0.5
```

子命令与服务端共用同一批模型参数（`--model`、`--device`、`--no-vad`、`--max-chunk-ms` …），
两边默认值完全一致，所以在命令行验过的结果与服务一致。

---

## 参数速查

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--host` / `--port` | `0.0.0.0` / `8090` | 监听地址（识别服务占了 8080/8082，这里错开） |
| `--api-key` | 空 | 填了以后校验密钥 |
| `--model` | `iic/speech_campplus_sv_zh-cn_16k-common` | CAM++ 模型 id 或本地目录 |
| `--model-revision` | 空 | 指定模型版本 |
| `--vad-model` | `iic/speech_fsmn_vad_zh-cn-16k-common-pytorch` | VAD 模型 |
| `--no-vad` | 关 | 关闭 VAD，整段算一个向量 |
| `--min-speech-ms` | `800` | 丢弃多短的语音碎片 |
| `--max-chunk-ms` | `20000` | 单个片段上限（CAM++ 训练在短句上） |
| `--max-segments` | `32` | 单次最多算几段，超出按时间轴均匀取样 |
| `--device` | `cpu` | `auto` / `cpu` / `mps` / `cuda` |
| `--max-upload-mb` | `200` | 单文件大小上限 |
| `--wait-load-ms` | `60000` | 加载期间请求最多等多久，超时才 503 |
| `--verify-threshold` | `0.5` | `verify` 接口默认判定线 |
| `--model-cache` | 空 | 模型缓存目录（`MODELSCOPE_CACHE`） |
| `--no-warmup` | 关 | 跳过启动热身 |

环境变量同名前加 `CRISPASREMBED_`，例如 `CRISPASREMBED_PORT=8091`。

---

## 排错

**`ModuleNotFoundError: No module named 'uvicorn'`（或 fastapi / funasr）**
`.venv` 里没有本服务的依赖，通常是从别处复制过来的目录里已经带了个 `.venv`。直接补装：

```bash
.venv/bin/python -m pip install -r requirements.txt
```

**启动后 `/health` 一直是 `loading`**
首次运行在下载模型。看服务日志；网络受限时先手动下载或用 `--model-cache` 指到已有缓存。

**`/health` 返回 `failed` + `error`**
错误原文就在 `error` 字段里（模型 id 写错、缓存目录不可写、torch 装坏了都有可能）。

**请求返回 503**
模型还在加载（超过 `--wait-load-ms`）或加载失败。`/health` 的 `state` 一眼能看出来。

**MPS 报算子不支持**
已经自动退回 CPU，日志里会有 `在 mps 上推理失败…改用 CPU 重载模型后重试`，
第二次请求就正常了。

**pip 安装很慢或超时**
确认走的是国内源（安装时会打印 `>>> 安装源：…`）。手动装的话带上
`-i https://pypi.tuna.tsinghua.edu.cn/simple`；torch 体积最大，慢主要慢在它。

**上传 mp3 / m4a 报「无法解析音频」**
装 `brew install ffmpeg`（优先用它，格式最全），或 `pip install soundfile` 走兜底解码。
面板录音本来就是 16 kHz 单声道 WAV，不装也能跑。

**`dim` 是 192**
CAM++ 的标准维度。如果模型换成别的，这个数字会变——**入库的模型名和维度要跟着改**，
声纹库按模型过滤，混着存等于匹配不上。

**48 kHz 输入会不会失真**
会自动重采样到 16 kHz：装了 `soxr` 用它，其次 `scipy`，都没有则线性插值
（不会改变基频，只是有轻微混叠）。建议装上 `soxr`。
