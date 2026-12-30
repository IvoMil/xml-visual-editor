"""Assemble MkDocs build_docs/ from docs/wiki/ without duplicating screenshots."""

from __future__ import annotations

import re
import shutil
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
WIKI_DIR = REPO_ROOT / "docs" / "wiki"
SCREENSHOTS_DIR = REPO_ROOT / "vscode-extension" / "resources" / "screenshots"
ICON_PATH = REPO_ROOT / "vscode-extension" / "resources" / "icons" / "icon.png"
OUT_DIR = REPO_ROOT / "build_docs"

IMG_PREFIX = "../../vscode-extension/resources/screenshots/"
IMG_PATTERN = re.compile(r"\.\./\.\./vscode-extension/resources/screenshots/([^\s\)]+)")
TOP_BREADCRUMB = re.compile(r"^\[Home\]\(Home\.md\)\s*›[^\n]*\n+", re.MULTILINE)
BOTTOM_NAV = re.compile(r"\n+---\s*\n+(?:Previous|Next):[^\n]*\s*$", re.MULTILINE)

EXTRA_CSS = """\
.md-typeset img {
  border: 1px solid rgba(128, 128, 128, 0.22);
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}
.md-header__button.md-logo img {
  border: none;
  border-radius: 0;
  box-shadow: none;
}
"""


def main() -> None:
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    assets_dir = OUT_DIR / "assets"
    shots_out = assets_dir / "screenshots"
    shots_out.mkdir(parents=True, exist_ok=True)

    referenced: set[str] = set()
    page_count = 0

    for md_file in sorted(WIKI_DIR.glob("*.md")):
        if md_file.name.startswith("_"):
            continue

        text = md_file.read_text(encoding="utf-8")
        for match in IMG_PATTERN.finditer(text):
            referenced.add(match.group(1))

        text = TOP_BREADCRUMB.sub("", text, count=1)
        text = BOTTOM_NAV.sub("\n", text)
        text = text.replace(IMG_PREFIX, "assets/screenshots/")
        text = text.replace("(Home.md)", "(index.md)")

        dest_name = "index.md" if md_file.name == "Home.md" else md_file.name
        (OUT_DIR / dest_name).write_text(text.rstrip() + "\n", encoding="utf-8")
        page_count += 1

    missing: list[str] = []
    for name in sorted(referenced):
        src = SCREENSHOTS_DIR / name
        if not src.exists():
            missing.append(name)
            continue
        shutil.copy2(src, shots_out / name)

    if missing:
        raise FileNotFoundError(f"Missing referenced screenshots: {', '.join(missing)}")

    if ICON_PATH.exists():
        shutil.copy2(ICON_PATH, assets_dir / "icon.png")

    (assets_dir / "extra.css").write_text(EXTRA_CSS, encoding="utf-8")
    print(f"Prepared {page_count} pages and {len(referenced)} screenshots in {OUT_DIR}")


if __name__ == "__main__":
    main()
