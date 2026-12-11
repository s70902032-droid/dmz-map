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


def cell_bounds(cell):
    c = COLUMNS.index(cell[0])
    r = int(cell[1]) - 1
    return (ORIGIN_X + c * CELL_SIZE, ORIGIN_Y + r * CELL_SIZE,
            ORIGIN_X + (c + 1) * CELL_SIZE, ORIGIN_Y + (r + 1) * CELL_SIZE)


def parse_points(text):
    pts = []
    for part in text.replace(";", " ").split():
        xy = part.split(",")
        if len(xy) != 2:
            raise ValueError(f"坐标格式应为 x,y：{part}")
        pts.append([finite(xy[0]), finite(xy[1])])
    return pts


def cells_of_circle(cx, cy, r):
    cells = []
    for ri in range(9):
        for ci in range(len(COLUMNS)):
            x1 = ORIGIN_X + ci * CELL_SIZE
            y1 = ORIGIN_Y + ri * CELL_SIZE
            nx = min(max(cx, x1), x1 + CELL_SIZE)
            ny = min(max(cy, y1), y1 + CELL_SIZE)
            if (nx - cx) ** 2 + (ny - cy) ** 2 <= r * r:
                cells.append(f"{COLUMNS[ci]}{ri + 1}")
    return cells


def cells_of_bounds(x1, y1, x2, y2):
    cells = []
    c0 = math.floor((x1 - ORIGIN_X) / CELL_SIZE)
    c1 = math.floor((x2 - 0.001 - ORIGIN_X) / CELL_SIZE)
    r0 = math.floor((y1 - ORIGIN_Y) / CELL_SIZE)
    r1 = math.floor((y2 - 0.001 - ORIGIN_Y) / CELL_SIZE)
    for r in range(r0, r1 + 1):
        for c in range(c0, c1 + 1):
            if 0 <= c < len(COLUMNS) and 0 <= r < 9:
                cells.append(f"{COLUMNS[c]}{r + 1}")
    return cells


def area_command(args, data):
    areas = data.setdefault("areas", [])
    if not isinstance(areas, list):
        raise ValueError("markers.json 的 areas 必须是数组")
    if args.command == "area-list":
        print(json.dumps(areas, ensure_ascii=False, indent=2))
        return None
    if not args.id.strip():
        raise ValueError("区域 ID 不能为空")
    index = next((i for i, a in enumerate(areas) if isinstance(a, dict) and a.get("id") == args.id), None)
    if args.command == "area-remove":
        if index is None:
            raise ValueError(f"未找到区域 {args.id}")
        areas.pop(index)
        return f"area: remove {args.id}"
    tokyo = timezone(timedelta(hours=9), "Asia/Tokyo")
    area = {"id": args.id, "name": args.name, "type": args.type, "shape": args.shape}
    if args.shape == "circle":
        if args.x is None or args.y is None or args.r is None or args.r <= 0:
            raise ValueError("circle 需要 --x --y --r（半径，像素，须大于 0）")
        area.update(x=args.x, y=args.y, r=args.r)
        box = (args.x - args.r, args.y - args.r, args.x + args.r, args.y + args.r)
    elif args.shape == "rect":
        if None in (args.x1, args.y1, args.x2, args.y2):
            raise ValueError("rect 需要 --x1 --y1 --x2 --y2")
        area.update(x1=args.x1, y1=args.y1, x2=args.x2, y2=args.y2)
        box = (min(args.x1, args.x2), min(args.y1, args.y2), max(args.x1, args.x2), max(args.y1, args.y2))
    elif args.shape in ("polygon", "polyline"):
        pts = parse_points(args.points or "")
        need = 3 if args.shape == "polygon" else 2
        if len(pts) < need:
            raise ValueError(f"{args.shape} 至少需要 {need} 个点，格式 --points 'x,y x,y ...'")
        area["points"] = pts
        box = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
    else:
        cells = [grid_name(c) for c in (args.cells or "").replace(",", " ").split()]
        if not cells:
            raise ValueError("cells 需要 --cells 'H6 H7'")
        area["cells"] = cells
        bs = [cell_bounds(c) for c in cells]
        box = (min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs))
    if args.color:
        if not re.fullmatch(r"#[0-9a-fA-F]{3,8}", args.color):
            raise ValueError("--color 需为 #RRGGBB 格式")
        area["color"] = args.color
    if args.grid_label:
        area["grid"] = args.grid_label
    elif args.shape == "circle":
        area["grid"] = " ".join(cells_of_circle(args.x, args.y, args.r))
    else:
        area["grid"] = " ".join(cells_of_bounds(*box))
    area["note"] = args.note
    area["updated"] = datetime.now(tokyo).date().isoformat()
    if args.approx:
        area["approx"] = True
    if index is None:
        areas.append(area)
    else:
        areas[index] = area
    print("覆盖格子：" + (area["grid"] or "（网格外）"))
    return f"area: add {args.id}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    commands = parser.add_subparsers(dest="command", required=True)
    add = commands.add_parser("add", help="添加或更新标记")
    remove = commands.add_parser("remove", help="删除标记")
    commands.add_parser("list", help="列出标记")
    area_add = commands.add_parser("area-add", help="添加或更新区域")
    area_remove = commands.add_parser("area-remove", help="删除区域")
    commands.add_parser("area-list", help="列出区域")
    for command in (area_add, area_remove):
        command.add_argument("--push", action="store_true", help="提交并推送 markers.json")
        command.add_argument("--dry-run", action="store_true", default=argparse.SUPPRESS, help="预览 JSON")
    area_remove.add_argument("id")
    area_add.add_argument("--id", required=True)
    area_add.add_argument("--name", required=True)
    area_add.add_argument("--type", choices=("boss", "zone", "poi", "other"), default="zone")
    area_add.add_argument("--shape", choices=("circle", "rect", "polygon", "polyline", "cells"), required=True)
    for opt in ("--x", "--y", "--r", "--x1", "--y1", "--x2", "--y2"):
        area_add.add_argument(opt, type=finite)
    area_add.add_argument("--points", help="polygon/polyline 的点：'x,y x,y ...'")
    area_add.add_argument("--cells", help="cells 的格子：'H6 H7'")
    area_add.add_argument("--color", help="#RRGGBB")
    area_add.add_argument("--grid-label", help="手动指定网格说明，默认按范围自动计算")
    area_add.add_argument("--note", default="")
    area_add.add_argument("--approx", action="store_true", help="标为约略范围")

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
    if args.command.startswith("area-"):
        message = area_command(args, data)
        if message is None or args.dry_run:
            if args.dry_run:
                print(json.dumps(data, ensure_ascii=False, indent=2))
            return
        save(data)
        if args.push:
            try:
                commit_change(message)
            except (OSError, subprocess.CalledProcessError) as error:
                raise ValueError(f"markers.json 已写入，Git 操作失败：{error}") from error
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
