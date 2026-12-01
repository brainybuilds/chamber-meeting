#!/usr/bin/env bash
# Mac（含 M4）一键启动：建虚拟环境、补依赖、起服务。
#
#   bash start.sh                       # 默认 0.0.0.0:8090，CPU 推理
#   bash start.sh --device auto         # 想试 MPS 就交给 auto 选（失败会自动退回 CPU）
#   FORCE_INSTALL=1 bash start.sh       # 强制重装/更新依赖
#   PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple bash start.sh
#   PIP_INDEX_URL=off bash start.sh     # 走官方 PyPI，不套镜像
#
# 依赖检查每次都做：.venv 可能是别的项目建的（或者装到一半失败过），
# 只按「目录是否存在」判断，就会出现「复用了环境但缺 uvicorn」这种情况。
#
# 两条写法约束（macOS 自带的 bash 3.2 是逐字节解析的）：
#   1. 变量一律写 ${VAR}：紧跟变量名的中文标点会被并进变量名，
#      `（$REQUIRED）` 在 bash 3.2 上会被读成变量 `REQUIRED）`，直接报 unbound variable；
#   2. 变量与命令替换后面不要紧跟中文标点，留个空格或换行。
# 本机实测：同样的写法在 bash 5.x 上正常，3.2 上必炸——所以别改成省略花括号的写法。
set -euo pipefail

cd "$(dirname "$0")"

PYTHON="${PYTHON:-python3}"
VENV_PY="./.venv/bin/python"
# 判据取真正会被加载的包：少了任何一个都直接起不来
REQUIRED="fastapi, uvicorn, numpy, multipart, torch, funasr"

# 国内 pip 镜像（清华源同步完整，含 torch 的 macOS arm64 wheel）。
# 用 pip 自己的环境变量传参，免得拼命令行；已有的 PIP_INDEX_URL 优先。
if [ "${PIP_INDEX_URL:-}" = "off" ]; then
  unset PIP_INDEX_URL
  MIRROR="官方 PyPI"
else
  export PIP_INDEX_URL="${PIP_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple}"
  export PIP_TIMEOUT="${PIP_TIMEOUT:-60}"
  export PIP_RETRIES="${PIP_RETRIES:-3}"
  MIRROR="${PIP_INDEX_URL}"
fi

if [ ! -x "${VENV_PY}" ]; then
  python_version="$("${PYTHON}" --version 2>&1)"
  echo ">>> 创建虚拟环境 .venv ：${python_version}"
  "${PYTHON}" -m venv .venv
fi

need_install="${FORCE_INSTALL:-}"
if [ -z "${need_install}" ]; then
  if "${VENV_PY}" -c "import fastapi, uvicorn, numpy, multipart, torch, funasr" >/dev/null 2>&1; then
    echo ">>> 依赖已就绪：${REQUIRED}"
  else
    need_install=1
  fi
fi

if [ -n "${need_install}" ]; then
  echo ">>> 安装源：${MIRROR}"
  echo "    首次会拉 torch + funasr（数百 MB），完整日志见 install.log"
  "${VENV_PY}" -m pip install --upgrade pip
  if ! "${VENV_PY}" -m pip install -r requirements.txt 2>&1 | tee install.log; then
    # 镜像 403/证书/超时都可能发生：退回官方源再试一次，别让安装卡死在换源上
    echo ">>> 镜像安装失败，改用官方 PyPI 重试"
    env -u PIP_INDEX_URL "${VENV_PY}" -m pip install -r requirements.txt 2>&1 | tee -a install.log
  fi
fi

echo ">>> 启动服务；模型首次运行会从 ModelScope（国内站点）下载权重"
exec "${VENV_PY}" server.py "$@"
