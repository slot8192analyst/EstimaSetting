#!/usr/bin/env python3
"""data/machines/<id>/*.json を正として data/machines.json（一覧用マスタ）を作り直す。

各機種JSONから name / kana / maker / type / intro / image と
カウント件数・メモ件数・注目度の最大値を拾うので、machines.json を手で直す必要はない。

使い方:
  python3 build_index.py data            # data/machines/ を読んで data/machines.json を書く
  python3 build_index.py data --dry      # 書き換えずに結果だけ表示
"""
import json
import sys
from datetime import date
from pathlib import Path


def kind_of(it):
    """v2 は kind をそのまま使う。未変換の v1（kind なし）は本文の語で判定する。"""
    k = it.get("kind")
    if k in ("count", "memo"):
        return k
    return "count" if "カウント" in str(it.get("text", "")) else "memo"


def load_machine(p: Path):
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None
    return d if isinstance(d, dict) and "todo" in d else None


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    root = Path(sys.argv[1])
    dry = "--dry" in sys.argv
    mdir = root / "machines"

    rows = []
    for sub in sorted(p for p in mdir.iterdir() if p.is_dir()):
        cands = [sub / "index.json", sub / f"{sub.name}.json"]
        cands += [p for p in sub.glob("*.json") if p not in cands]
        d = None
        for c in cands:
            if c.exists():
                d = load_machine(c)
                if d:
                    break
        if not d:
            print("skip:", sub.name)
            continue
        items = (d.get("todo") or {}).get("items", [])
        counts = sum(1 for x in items if kind_of(x) == "count")
        stars = [x["stars"] for x in items if isinstance(x.get("stars"), int)]
        rows.append({
            "id": d.get("id") or sub.name,
            "name": d.get("name", ""),
            "kana": d.get("kana", ""),
            "maker": d.get("maker", ""),
            "type": d.get("type", ""),
            "intro": d.get("intro", ""),
            "image": d.get("image", ""),
            "count": counts,
            "memo": len(items) - counts,
            "stars": max(stars) if stars else 0,
            "keywords": d.get("keywords", []),
            "tags": d.get("tags", []),
        })

    out = {"updated": date.today().isoformat(), "machines": rows}
    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    if dry:
        print(text)
        return
    (root / "machines.json").write_text(text, encoding="utf-8")
    print(f"machines.json: {len(rows)} 機種")
    for r in rows:
        print(f"  {r['id']:22s} {r['type']:6s} count={r['count']} memo={r['memo']} star={r['stars']}")


if __name__ == "__main__":
    main()
