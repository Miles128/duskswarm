#!/usr/bin/env python3
"""下载并校验离线美术素材包到 assets_src/（仅标准库 + 系统 curl，不进 npm 依赖）。"""

from __future__ import annotations

import hashlib
import json
import pathlib
import subprocess
import sys
import urllib.request
import zipfile

BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS_SRC = REPO_ROOT / "assets_src"
MANIFEST_PATH = REPO_ROOT / "tools" / "art" / "sources.json"


def sha256_of(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def curl_download(url: str, dest: pathlib.Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    subprocess.run(
        [
            "curl",
            "-fL",
            "--retry",
            "4",
            "--retry-delay",
            "2",
            "--connect-timeout",
            "15",
            "--max-time",
            "180",
            "-A",
            BROWSER_UA,
            "-e",
            "https://kenney.nl/",
            "-o",
            str(tmp),
            url,
        ],
        check=True,
    )
    tmp.replace(dest)


def resolve_download_url(api_url: str, homepage: str) -> str:
    req = urllib.request.Request(
        api_url,
        headers={"User-Agent": BROWSER_UA, "Referer": homepage},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    url = data.get("url")
    if not isinstance(url, str) or not url.startswith("https://"):
        raise SystemExit(f"下载接口未返回有效 url: {api_url}")
    return url


def extract_zip_flat(archive: pathlib.Path, out_dir: pathlib.Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive) as zf:
        names = [n for n in zf.namelist() if n and not n.startswith("__MACOSX/")]
        first = names[0] if names else ""
        top = first.split("/")[0] + "/" if "/" in first else ""
        if top and not all(n.startswith(top) for n in names):
            top = ""
        for member in zf.infolist():
            if member.filename.startswith("__MACOSX/"):
                continue
            if top and not member.filename.startswith(top):
                continue
            rel = member.filename[len(top) :]
            if not rel:
                continue
            target = out_dir / rel
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(zf.read(member))


def main() -> None:
    manifest: list[dict] = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    dl_dir = ASSETS_SRC / "_downloads"
    dl_dir.mkdir(parents=True, exist_ok=True)
    changed = False
    for entry in manifest:
        kind = entry["kind"]
        expected = entry.get("sha256")
        if kind == "zip":
            archive = dl_dir / f"{entry['key']}.zip"
            out_dir = ASSETS_SRC / entry["extract_subdir"]
            need_download = not archive.exists()
            if archive.exists() and expected and sha256_of(archive) != expected:
                print(f"哈希不匹配，重新下载 {entry['key']}")
                archive.unlink()
                need_download = True
            if need_download:
                print(f"下载 {entry['key']} ...")
                dl_url = (
                    resolve_download_url(entry["url"], entry["homepage"])
                    if entry.get("resolve_api")
                    else entry["url"]
                )
                curl_download(dl_url, archive)
            digest = sha256_of(archive)
            if expected and digest != expected:
                raise SystemExit(f"{entry['key']} SHA256 校验失败: {digest} != {expected}")
            entry["sha256"] = digest
            changed = True
            if not (out_dir / entry["root_marker"]).exists():
                print(f"解压 {entry['key']} -> {out_dir}")
                if out_dir.exists():
                    import shutil

                    shutil.rmtree(out_dir)
                extract_zip_flat(archive, out_dir)
        else:
            target = ASSETS_SRC / entry["dest"]
            need_download = not target.exists()
            if target.exists() and expected and sha256_of(target) != expected:
                target.unlink()
                need_download = True
            if need_download:
                print(f"下载 {entry['key']} ...")
                curl_download(entry["url"], target)
            digest = sha256_of(target)
            if expected and digest != expected:
                raise SystemExit(f"{entry['key']} SHA256 校验失败: {digest} != {expected}")
            entry["sha256"] = digest
            changed = True
        print(f"ok {entry['key']} sha256={entry['sha256'][:16]}...")
    if changed:
        MANIFEST_PATH.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        sys.exit(f"下载失败（curl 退出码 {exc.returncode}），请检查网络后重跑")
