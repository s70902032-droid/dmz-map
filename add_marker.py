#!/usr/bin/env python3
"""从命令行维护地图标记。"""

import argparse
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import tempfile

MARKERS = Path(__file__).resolve().with_name("markers.json")
ORIGIN_X, ORIGIN_Y = 710, 990
CELL_SIZE = 268
COLUMNS = "ABCDEFGHIJ"


def grid_for(x, y):
    column = math.floor((x - ORIGIN_X) / CELL_SIZE)
    row = math.floor((y - ORIGIN_Y) / CELL_SIZE)
    if 0 <= column < len(COLUMNS) and 0 <= row < 9:
        return f"{COLUMNS[column]}{row + 1}"
    return ""


def grid_name(value):
    value = value.upper()
    if not re.fullmatch(r"[A-J][1-9]", value):
        raise argparse.ArgumentTypeError("格子必须在 A1 至 J9 之间。")
    return value


def save(data):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=MARKERS.parent, delete=False
        ) as handle:
            temporary = Path(handle.name)
            json.dump(data, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        temporary.chmod(MARKERS.stat().st_mode & 0o777)
        temporary.replace(MARKERS)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def git(*args, **kwargs):
    return subprocess.run(["git", *args], cwd=MARKERS.parent, check=True, **kwargs)


def commit_change(message):
    git("add", "--", MARKERS.name)
    git("commit", "-m", message, "--", MARKERS.name)
    git("push")


def finite(value):
    number = float(value)
    if not math.isfinite(number):
        raise argparse.ArgumentTypeError("请输入有限数字")
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    commands = parser.add_subparsers(dest="command", required=True)
    add = commands.add_parser("add", help="添加或更新标记")
    remove = commands.add_parser("remove", help="删除标记")
    commands.add_parser("list", help="列出标记")

    for command in (add, remove):
        command.add_argument("--push", action="store_true", help="提交并推送 markers.json")
        command.add_argument("--dry-run", action="store_true", default=argparse.SUPPRESS,
                             help="预览 JSON")
    remove.add_argument("id")
    add.add_argument("--id", required=True)
    add.add_argument("--name", required=True)
    add.add_argument("--type", choices=("key", "boss", "item", "other"), required=True)
    position = add.add_mutually_exclusive_group(required=True)
    position.add_argument("--x", type=finite)
    position.add_argument("--grid", type=grid_name)
    add.add_argument("--y", type=finite)
    add.add_argument("--dx", type=finite)
    add.add_argument("--dy", type=finite)
    add.add_argument("--note", default="")
    add.add_argument("--approx", action="store_true", help="标为约略位置（使用 --grid 时自动标记）")
    args = parser.parse_args()

    if args.command == "add":
        if args.grid:
            if args.y is not None:
                add.error("--grid 不能与 --y 同用")
            dx = 0.5 if args.dx is None else args.dx
            dy = 0.5 if args.dy is None else args.dy
            if not (0 <= dx < 1 and 0 <= dy < 1):
                add.error("--dx 和 --dy 必须大于等于 0 且小于 1")
            x = ORIGIN_X + (COLUMNS.index(args.grid[0]) + dx) * CELL_SIZE
            y = ORIGIN_Y + (int(args.grid[1]) - 1 + dy) * CELL_SIZE
            grid = args.grid
        else:
            if args.y is None:
                add.error("--x 和 --y 必须同时提供")
            if args.dx is not None or args.dy is not None:
                add.error("--dx 和 --dy 需与 --grid 同用")
            x, y = args.x, args.y
            if not (0 <= x < 4096 and 0 <= y < 4096):
                add.error("像素坐标必须位于 4096 × 4096 底图内")
            grid = grid_for(x, y)

    data = json.loads(MARKERS.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("markers"), list):
        raise ValueError("markers.json 必须包含 markers 数组")
    markers = data["markers"]
    if not all(isinstance(marker, dict) for marker in markers):
        raise ValueError("markers 数组中的每条标记必须是对象")
    if args.command == "list":
        print(json.dumps(markers, ensure_ascii=False, indent=2))
        return

    if not args.id.strip():
        parser.error("标记 ID 不能为空")
    index = next((i for i, marker in enumerate(markers) if marker.get("id") == args.id), None)
    if args.command == "add":
        tokyo = timezone(timedelta(hours=9), "Asia/Tokyo")
        marker = {
            "id": args.id, "name": args.name, "type": args.type,
            "x": x, "y": y, "grid": grid, "note": args.note,
            "updated": datetime.now(tokyo).date().isoformat(),
        }
        if args.approx or args.grid:
            marker["approx"] = True
        if index is None:
            markers.append(marker)
        else:
            markers[index] = marker
    else:
        if index is None:
            remove.error(f"未找到标记 {args.id}")
        markers.pop(index)

    if args.dry_run:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return
    save(data)
    if args.push:
        try:
            commit_change(f"marker: {args.command} {args.id}")
        except (OSError, subprocess.CalledProcessError) as error:
            raise ValueError(f"markers.json 已写入，Git 操作失败：{error}") from error


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(f"操作失败：{error}")
