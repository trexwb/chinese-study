#!/usr/bin/env python3
"""把 styles/base.css 与 styles/ 下其余 css 按文件名排序拼接，生成根目录 styles.css。

- base.css 永远在最前，其余按文件名升序追加；
- 全量再生、幂等：内容没变化时不改写文件；
- 仅用 python3 标准库。

用法：python3 tools/merge_css.py
"""

import sys
from pathlib import Path

HEADER = "/* 由 tools/merge_css.py 生成：styles/base.css 在前，其余按文件名排序拼接，勿手改 */\n"


def read_css(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    return text.strip() + "\n"


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    styles_dir = root / "styles"
    if not styles_dir.is_dir():
        print(f"错误：找不到样式目录 {styles_dir}", file=sys.stderr)
        return 1

    base = styles_dir / "base.css"
    if not base.is_file():
        print(f"错误：缺少 {base}", file=sys.stderr)
        return 1

    others = sorted(
        p.name for p in styles_dir.glob("*.css") if p.name != "base.css"
    )
    ordered = ["base.css"] + others

    parts = []
    for name in ordered:
        path = styles_dir / name
        parts.append(f"/* ===== {name} ===== */\n\n" + read_css(path))

    content = HEADER + "\n" + "\n\n".join(parts)

    target = root / "styles.css"
    if target.is_file() and target.read_text(encoding="utf-8") == content:
        print(f"styles.css 已是最新（{len(ordered)} 个文件，{len(content)} 字节），未改动")
        return 0

    target.write_text(content, encoding="utf-8")
    print(f"已生成 styles.css：合并 {len(ordered)} 个文件（{' → '.join(ordered)}），{len(content)} 字节")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
