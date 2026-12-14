#!/usr/bin/env python3
"""Build Dulshan's D|R|P email signature.

Run this from the folder that holds the five source images:
    dulshan-photo.jpg, dulshan-name.png, DRP_LOGO_Main_Blck.png,
    DRP_HH_LOGO_Main_Black.png, drp-signature-banner-palm_1.png

It creates:
    ./upload/email-signature/   (the 5 web-ready images)
    ./upload/email-signature.zip
    ./dulshan-signature.html    (live URLs, paste into your email client)
    ./preview.html              (local images, for checking the layout)
and opens preview.html in your default browser.

Nothing is uploaded anywhere.
"""
import os
import shutil
import subprocess
import sys
import webbrowser
import zipfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "Pillow"])
    from PIL import Image

HERE = Path.cwd()
OUT_DIR = HERE / "upload" / "email-signature"
ZIP_PATH = HERE / "upload" / "email-signature.zip"
LIVE_BASE = "https://www.dubairapidproperties.com/email-signature/"
LOCAL_BASE = "upload/email-signature/"
MAX_BYTES = 200 * 1024

SOURCES = {
    "photo": "dulshan-photo.jpg",
    "name": "dulshan-name.png",
    "logo": "DRP_LOGO_Main_Blck.png",
    "hh_logo": "DRP_HH_LOGO_Main_Black.png",
    "banner": "drp-signature-banner-palm_1.png",
}


def on_white(img: Image.Image) -> Image.Image:
    """Flatten any transparency onto solid white and return an RGB image."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.getchannel("A"))
        return bg
    return img.convert("RGB")


def make_logo(src: Path, dst: Path, width: int = 240) -> None:
    img = on_white(Image.open(src))
    height = round(img.height * width / img.width)
    img = img.resize((width, height), Image.LANCZOS)
    img.save(dst, "PNG", optimize=True)


def make_banner(src: Path, dst: Path) -> int:
    img = on_white(Image.open(src))  # original width kept (1184px)
    quality = 85
    while True:
        img.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
        if dst.stat().st_size <= MAX_BYTES or quality <= 50:
            return quality
        quality -= 5


SIGNATURE = """<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;">
  <tr>
    <td style="padding:16px 4px 16px 4px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="96" valign="top" style="padding-right:12px;"><img src="{BASE}dulshan-photo.jpg" width="96" alt="Dulshan Imantha" style="display:block;width:96px;height:auto;border:0;"></td>
          <td valign="middle">
            <img src="{BASE}dulshan-name.png" width="150" alt="Dulshan Imantha" style="display:block;width:150px;max-width:100%;height:auto;border:0;">
            <div style="font-family:'Times New Roman',Times,serif;font-size:15px;line-height:20px;font-weight:bold;color:#f16622;padding:4px 0 10px 0;">Marketing Manager</div>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td valign="middle" style="padding:0 10px 0 0;"><a href="https://www.dubairapidproperties.com" style="text-decoration:none;border:0;"><img src="{BASE}drp-logo.png" width="80" alt="D|R|P Dubai Rapid Properties" style="width:80px;height:auto;display:block;border:0;"></a></td>
                <td width="1" style="width:1px;background:#cccccc;font-size:0;line-height:0;">&nbsp;</td>
                <td valign="middle" style="padding:0 0 0 10px;"><img src="{BASE}drp-hh-logo.png" width="80" alt="D|R|P Holiday Homes" style="width:80px;height:auto;display:block;border:0;"></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">
        <tr>
          <td width="22" valign="top" style="font-family:'Times New Roman',Times,serif;font-size:13px;line-height:18px;font-weight:bold;color:#f16622;">T:</td>
          <td style="font-family:'Times New Roman',Times,serif;font-size:14px;line-height:18px;color:#000000;"><a href="tel:+971507716205" style="color:#000000;text-decoration:none;">+971 50 771 6205</a></td>
        </tr>
        <tr>
          <td width="22" valign="top" style="font-family:'Times New Roman',Times,serif;font-size:13px;line-height:18px;font-weight:bold;color:#f16622;">E:</td>
          <td style="font-family:'Times New Roman',Times,serif;font-size:14px;line-height:18px;color:#000000;"><a href="mailto:dulshan@dubairapidproperties.com" style="color:#0000ee;">dulshan@dubairapidproperties.com</a></td>
        </tr>
        <tr>
          <td width="22" valign="top" style="font-family:'Times New Roman',Times,serif;font-size:13px;line-height:18px;font-weight:bold;color:#f16622;">W:</td>
          <td style="font-family:'Times New Roman',Times,serif;font-size:14px;line-height:18px;color:#000000;"><a href="https://www.dubairapidproperties.com" style="color:#0000ee;">www.dubairapidproperties.com</a></td>
        </tr>
        <tr>
          <td width="22" valign="top" style="font-family:'Times New Roman',Times,serif;font-size:13px;line-height:18px;font-weight:bold;color:#f16622;">A:</td>
          <td style="font-family:'Times New Roman',Times,serif;font-size:14px;line-height:18px;color:#000000;">D|R|P, Golden Mile 9, Palm Jumeirah, Dubai, UAE</td>
        </tr>
      </table>
      <p style="margin:14px 0 14px 0;font-family:'Times New Roman',Times,serif;font-size:12px;line-height:16px;color:#555555;">This transmission contains information that may be confidential and proprietary. If you are not the intended recipient (or authorized to receive it for the intended recipient), you are hereby notified that any copying, forwarding, distribution, or use of this information is strictly prohibited. If you have received this transmission in error, please notify us immediately and delete it from your system.</p>
      <img src="{BASE}drp-banner.jpg" width="100%" alt="D|R|P - Luxury Property Specialist in Dubai" style="display:block;width:100%;max-width:592px;height:auto;border:0;">
    </td>
  </tr>
</table>
"""


def page(body: str, title: str) -> str:
    return (
        "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
        f"<title>{title}</title>\n</head>\n<body style=\"margin:0;padding:0;background:#ffffff;\">\n"
        f"{body}</body>\n</html>\n"
    )


def main() -> None:
    missing = [f for f in SOURCES.values() if not (HERE / f).is_file()]
    if missing:
        sys.exit("Missing source files in " + str(HERE) + ":\n  " + "\n  ".join(missing))

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Images
    shutil.copyfile(HERE / SOURCES["photo"], OUT_DIR / "dulshan-photo.jpg")
    shutil.copyfile(HERE / SOURCES["name"], OUT_DIR / "dulshan-name.png")
    make_logo(HERE / SOURCES["logo"], OUT_DIR / "drp-logo.png")
    make_logo(HERE / SOURCES["hh_logo"], OUT_DIR / "drp-hh-logo.png")
    banner_q = make_banner(HERE / SOURCES["banner"], OUT_DIR / "drp-banner.jpg")

    files = ["dulshan-photo.jpg", "dulshan-name.png", "drp-logo.png", "drp-hh-logo.png", "drp-banner.jpg"]
    warnings = [f for f in files if (OUT_DIR / f).stat().st_size > MAX_BYTES]

    # 2. Zip (extracts as email-signature/...)
    with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(OUT_DIR, "email-signature/")
        for f in files:
            zf.write(OUT_DIR / f, f"email-signature/{f}")

    # 3 + 4. HTML
    (HERE / "dulshan-signature.html").write_text(SIGNATURE.replace("{BASE}", LIVE_BASE), encoding="utf-8")
    (HERE / "preview.html").write_text(
        page(SIGNATURE.replace("{BASE}", LOCAL_BASE), "Signature preview - Dulshan Imantha"), encoding="utf-8"
    )

    # 5. Summary
    print("\nupload/email-signature.zip contents:")
    with zipfile.ZipFile(ZIP_PATH) as zf:
        for info in zf.infolist():
            if not info.is_dir():
                print(f"  {info.filename:<36} {info.file_size / 1024:7.1f} KB")
    print(f"  (banner saved at JPEG quality {banner_q})")
    print(f"zip size: {ZIP_PATH.stat().st_size / 1024:.1f} KB")
    for f in files:
        with Image.open(OUT_DIR / f) as im:
            print(f"  {f}: {im.width}x{im.height}px")
    if warnings:
        print("WARNING: over 200 KB:", ", ".join(warnings))
    print("\nFinal image URLs:")
    for f in files:
        print("  " + LIVE_BASE + f)
    print("\nWrote dulshan-signature.html and preview.html")

    webbrowser.open((HERE / "preview.html").resolve().as_uri())


if __name__ == "__main__":
    main()
