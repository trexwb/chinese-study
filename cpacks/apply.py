#!/usr/bin/env python3
"""把 cpacks/ 下的内容片段包全量再生为 data/ 主文件。

与参考项目 english-study 的「锚点增量插入」不同，本管线是全量再生：
data/*.js 的内容完全由 cpacks/*.json 决定，每次运行都从头重写。

特性：
- 路径全部相对本脚本定位，仓库可整体搬动。
- 幂等：同样的包反复运行，生成的文件逐字节一致。
- 原子：先读全、验全，再统一写盘；任何包 JSON 解析失败、结构非法或
  不在归属表里，都不写任何文件并以非 0 退出。
- 条目一律不写 id，合并时自动生成「包名-序号」（各包内部从 1 起）。
- 结束打印每包条数统计。

用法：
  python3 cpacks/apply.py
  （之后运行 node cpacks/validate.mjs 做字段契约校验）
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PACKS = HERE
DATA = os.path.join(ROOT, "data")

HEADER = "// 由 cpacks/apply.py 生成，勿手改"

# 导出常量 -> 归属的包。列表顺序即拼接顺序（同常量多包按此首尾相接），
# 与 docs/schema.md 第三节归属表逐行一致。
OWNERS = {
    "classics": ["classics-junior-poem", "classics-junior-prose", "classics-senior"],
    "textbooks": ["tb-7", "tb-8", "tb-9", "tb-senior"],
    "basics": ["basics-zyxz", "basics-cy", "basics-bjbd", "basics-xxyy", "basics-whcs"],
    "readings": ["reading-jssw", "reading-xsylw", "reading-smfwl", "reading-wyw"],
    "books": ["books-junior", "books-senior"],
    "prompts": ["writing-prompts"],
    "skills": ["writing-skills"],
    "materials": ["writing-materials-cl", "writing-materials-mj"],
    "essays": ["writing-essays"],
    "exams": ["exam-zhongkao-a", "exam-zhongkao-b", "exam-gaokao-a", "exam-gaokao-b"],
    "culture": ["knowledge-whcs"],
    "devices": ["knowledge-sf"],
    "wenyanWords": ["knowledge-wyw"],
    "templates": ["knowledge-mb"],
}

PACK_TO_CONST = {pack: const for const, packs in OWNERS.items() for pack in packs}

# 数据文件 -> 该文件内导出常量的顺序
FILES = [
    ("classics.js", ["classics"]),
    ("textbooks.js", ["textbooks"]),
    ("basics.js", ["basics"]),
    ("reading.js", ["readings"]),
    ("books.js", ["books"]),
    ("writing.js", ["prompts", "skills", "materials", "essays"]),
    ("exams.js", ["exams"]),
    ("knowledge.js", ["culture", "devices", "wenyanWords", "templates"]),
]


def load_packs():
    """读取全部 cpacks/*.json 并做结构检查。返回 {包名: 条目列表}。"""
    if not os.path.isdir(PACKS):
        return {}, []
    names = sorted(f for f in os.listdir(PACKS) if f.endswith(".json"))
    packs = {}
    for fname in names:
        pack = fname[: -len(".json")]
        if pack not in PACK_TO_CONST:
            raise ValueError(
                f"{fname}: 包名不在 docs/schema.md 归属表里，拒绝合并（防止内容被静默丢弃）"
            )
        path = os.path.join(PACKS, fname)
        try:
            with open(path, encoding="utf-8") as f:
                entries = json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise ValueError(f"{fname}: JSON 解析失败：{error}") from error
        if not isinstance(entries, list):
            raise ValueError(f"{fname}: 包顶层必须是 JSON 数组，实际是 {type(entries).__name__}")
        for index, entry in enumerate(entries):
            if not isinstance(entry, dict):
                raise ValueError(f"{fname}: 第 {index + 1} 条不是对象，不能作为条目合并")
            if "id" in entry:
                raise ValueError(
                    f"{fname}: 第 {index + 1} 条写了 id——条目一律不写 id，合并时自动生成"
                )
        packs[pack] = entries
    return packs, names


def with_ids(entries, pack):
    """给一包条目补 id：「包名-序号」，序号在各包内部从 1 起。"""
    return [dict(id=f"{pack}-{index}", **entry) for index, entry in enumerate(entries, 1)]


def render_file(constants, merged):
    """把若干常量渲染成一个合法 ESM 文件文本。"""
    lines = [HEADER, ""]
    for constant in constants:
        entries = merged[constant]
        if not entries:
            lines.append(f"export const {constant} = [];")
            lines.append("")
            continue
        lines.append(f"export const {constant} = [")
        for entry in entries:
            block = json.dumps(entry, ensure_ascii=False, indent=2)
            lines.extend("  " + line for line in block.split("\n"))
            lines[-1] += ","
        lines.append("];")
        lines.append("")
    return "\n".join(lines)


def main():
    try:
        packs, names = load_packs()

        # 先在内存里合成全部内容，确认无误后再统一写盘。
        merged = {}
        for constant, const_packs in OWNERS.items():
            entries = []
            for pack in const_packs:
                entries.extend(with_ids(packs.get(pack, []), pack))
            merged[constant] = entries

        changed = []
        os.makedirs(DATA, exist_ok=True)
        for fname, constants in FILES:
            text = render_file(constants, merged)
            path = os.path.join(DATA, fname)
            old = None
            if os.path.exists(path):
                with open(path, encoding="utf-8") as f:
                    old = f.read()
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            state = "已写入" if old != text else "无变化"
            if old != text:
                changed.append(fname)
            total = sum(len(merged[c]) for c in constants)
            print(f"{fname}: {state}，共 {total} 条（{'、'.join(constants)}）")
    except ValueError as error:
        print(f"!! {error}", file=sys.stderr)
        print("!! 未写入任何文件。", file=sys.stderr)
        sys.exit(1)
    except OSError as error:
        print(f"!! 读写失败：{error}", file=sys.stderr)
        sys.exit(1)

    if names:
        print("\n每包条数：")
        for fname in names:
            pack = fname[: -len(".json")]
            print(f"  - {fname} → {PACK_TO_CONST[pack]}: {len(packs[pack])} 条")
    else:
        print("\ncpacks/ 下还没有内容包（*.json），本次生成的是空数组骨架。")

    print(f"\n完成。本次实际改动 {len(changed)} 个文件。接着跑：node cpacks/validate.mjs")


if __name__ == "__main__":
    main()
