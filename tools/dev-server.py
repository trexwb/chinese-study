#!/usr/bin/env python3
"""语文小站本地静态文件服务器（仅 python3 标准库）。

路由：
- `/`            → dev/index.html（本地开发入口，引用 dev/dist 下的构建产物）
- `/dist/<path>` → dev/dist/<path>（bun build 产物）
- 其余路径       → 仓库根（styles.css、data/*.js 等，供无构建环境直读）

用法：python3 tools/dev-server.py [--port 4173] [--host 127.0.0.1]
"""

import argparse
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def translate_path(self, path):
        clean = urlsplit(path).path
        if clean in ("", "/"):
            return str(ROOT / "dev" / "index.html")
        if clean.startswith("/dist/"):
            return str(ROOT / "dev" / clean.lstrip("/"))
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stdout.write("%s - %s\n" % (self.address_string(), fmt % args))


def main() -> int:
    parser = argparse.ArgumentParser(description="语文小站静态开发服务器")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()

    index = ROOT / "dev" / "index.html"
    if not index.is_file():
        print(f"错误：缺少 {index}", file=sys.stderr)
        return 1
    bundle = ROOT / "dev" / "dist" / "main.js"
    if not bundle.is_file():
        print("提示：dev/dist/main.js 不存在，请先运行 bun build dev/main.jsx --outdir dev/dist")

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"语文小站开发服务器：http://{args.host}:{args.port}/  （Ctrl+C 停止）")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
