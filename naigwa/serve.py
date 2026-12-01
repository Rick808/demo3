#!/usr/bin/env python3
"""Serve the static page and, when OPENAI_API_KEY is set, edit uploads.

The key is read from the environment only. It is never written to disk or sent to the page.
"""

import json
import os
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REFERENCE = ROOT / "samples" / "target-nailong.jpg"
PORT = int(os.environ.get("PORT", "8765"))
MAX_BYTES = 8 * 1024 * 1024

PROMPT = (
    "Edit the first image. Replace the real person or anime character with the yellow "
    "character shown in the second image, 黄色奶龙: a smooth rounded yellow body, short arms, "
    "green circular eyes with black pupils, and a small closed-mouth smile. Keep the first "
    "image's background, camera framing, waterline, lighting, and any text exactly, including "
    "the word groupies if it is present. Match the original pose as closely as the rounded body "
    "allows. Do not add a cream-colored frog, flat color stickers, or a new background."
)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/swap":
            self.send_error(404)
            return
        key = os.environ.get("OPENAI_API_KEY", "").strip()
        if not key:
            self._json(503, {
                "error": "missing_key",
                "key": "OPENAI_API_KEY",
                "message": "缺少环境变量 OPENAI_API_KEY。新照片要换成黄色奶龙，需要这个密钥调用 gpt-image-1 图像编辑。没有密钥时不会用色块冒充成片。",
            })
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BYTES + 4096:
            self._json(400, {"message": "图片为空或超过 8MB。"})
            return
        body = self.rfile.read(length)
        image = extract_upload(body, self.headers.get("Content-Type", ""))
        if not image:
            self._json(400, {"message": "没有收到图片。"})
            return
        try:
            png = edit_image(key, image)
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:500]
            self._json(502, {"message": "图像编辑接口返回错误：" + detail})
            return
        except Exception as exc:
            self._json(502, {"message": "图像编辑没有完成：" + str(exc)})
            return
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(png)))
        self.end_headers()
        self.wfile.write(png)


def extract_upload(body, content_type):
    marker = None
    for part in content_type.split(";"):
        part = part.strip()
        if part.startswith("boundary="):
            marker = part.split("=", 1)[1].strip().strip('"')
    if not marker:
        return None
    fence = ("--" + marker).encode()
    for chunk in body.split(fence):
        if b"name=\"image\"" not in chunk and b"name=image" not in chunk:
            continue
        split_at = chunk.find(b"\r\n\r\n")
        if split_at < 0:
            continue
        data = chunk[split_at + 4:]
        if data.endswith(b"\r\n"):
            data = data[:-2]
        if data:
            return data
    return None


def edit_image(key, image):
    boundary = "----naigwaBoundary7f3a"
    reference = REFERENCE.read_bytes()
    payload = b"".join([
        part(boundary, "model", "gpt-image-1"),
        part(boundary, "prompt", PROMPT),
        part(boundary, "size", "1024x1024"),
        file_part(boundary, "image", *image_meta(image), image),
        file_part(boundary, "image", "nailong.jpg", "image/jpeg", reference),
        ("--" + boundary + "--\r\n").encode(),
    ])
    request = urllib.request.Request(
        "https://api.openai.com/v1/images/edits",
        data=payload,
        method="POST",
        headers={
            "Authorization": "Bearer " + key,
            "Content-Type": "multipart/form-data; boundary=" + boundary,
        },
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        parsed = json.loads(response.read().decode("utf-8"))
    import base64
    return base64.b64decode(parsed["data"][0]["b64_json"])


def part(boundary, name, value):
    return (
        "--" + boundary + "\r\n"
        "Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n"
        + value + "\r\n"
    ).encode()


def image_meta(data):
    if data.startswith(b"\xff\xd8"):
        return "photo.jpg", "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "photo.webp", "image/webp"
    if data.startswith(b"GIF8"):
        return "photo.gif", "image/gif"
    return "photo.png", "image/png"


def file_part(boundary, name, filename, mime, data):
    head = (
        "--" + boundary + "\r\n"
        "Content-Disposition: form-data; name=\"" + name + "\"; filename=\"" + filename + "\"\r\n"
        "Content-Type: " + mime + "\r\n\r\n"
    ).encode()
    return head + data + b"\r\n"


def _json(self, status, payload):
    raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    self.send_response(status)
    self.send_header("Content-Type", "application/json; charset=utf-8")
    self.send_header("Content-Length", str(len(raw)))
    self.end_headers()
    self.wfile.write(raw)


Handler._json = _json


def main():
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print("http://127.0.0.1:%d" % PORT)
    if not os.environ.get("OPENAI_API_KEY", "").strip():
        print("OPENAI_API_KEY is not set. New photos will not be edited.")
    server.serve_forever()


if __name__ == "__main__":
    main()
