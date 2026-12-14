"""openWakeWord over WebSocket. Audio is processed in memory and never stored."""
import asyncio
import base64
import hashlib
import hmac
import json
import os
import tempfile
import time
from pathlib import Path

import httpx
import numpy as np
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from openwakeword.model import Model

BACKEND = os.getenv("BACKEND_URL", "http://localhost:5000").rstrip("/")
SECRET = os.environ["WAKEWORD_SECRET"]
ORIGINS = {o.strip().rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")}
MAX_CONNECTIONS = int(os.getenv("MAX_CONNECTIONS", "20"))
FRAME_BYTES = 2560  # 80 ms of 16 kHz 16-bit mono
CACHE = Path(tempfile.gettempdir()) / "wake_models"
CACHE.mkdir(exist_ok=True)

app = FastAPI()
active = 0


def valid_ticket(ticket: str) -> bool:
    try:
        expires, signature = ticket.split(".")
        expected = hmac.new(SECRET.encode(), expires.encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(signature, expected) and int(expires) > time.time()
    except ValueError:
        return False


def load(path: Path) -> Model:
    model = Model(wakeword_models=[str(path)], inference_framework="onnx")
    model.predict(np.zeros(1280, dtype=np.int16))  # fails here if the shape is incompatible
    return model


async def fetch_word(client: httpx.AsyncClient, word_id: str):
    res = await client.get(f"{BACKEND}/api/public/wake-words")
    res.raise_for_status()
    return next((w for w in res.json()["words"] if w["id"] == word_id), None)


async def model_path(client: httpx.AsyncClient, word) -> Path:
    path = CACHE / f"{int(word['version'])}_{word['id']}.onnx"
    if not path.exists():
        res = await client.get(f"{BACKEND}/api/public/wake-words/{word['id']}/model", headers={"x-wake-secret": SECRET})
        res.raise_for_status()
        path.write_bytes(res.content)
    return path


@app.get("/health")
def health():
    return {"ok": True, "connections": active}


@app.post("/validate")
async def validate(request: Request):
    if not hmac.compare_digest(request.headers.get("x-wake-secret", ""), SECRET):
        raise HTTPException(401)
    data = base64.b64decode((await request.json())["data"])
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "candidate.onnx"
        path.write_bytes(data)
        try:
            await asyncio.to_thread(load, path)
        except Exception:
            raise HTTPException(422, "Not a compatible openWakeWord ONNX model")
    return {"ok": True}


@app.websocket("/ws")
async def listen(ws: WebSocket):
    global active
    if ws.headers.get("origin", "").rstrip("/") not in ORIGINS or active >= MAX_CONNECTIONS:
        await ws.close(code=1008)
        return
    await ws.accept()
    active += 1
    try:
        # The first message authenticates, so the ticket never appears in URLs or access logs.
        start = json.loads(await asyncio.wait_for(ws.receive_text(), 5))
        if not valid_ticket(str(start.get("ticket", ""))):
            await ws.close(code=4001)
            return
        async with httpx.AsyncClient(timeout=10) as client:
            word = await fetch_word(client, str(start.get("wordId", "")))
            if not word:
                await ws.close(code=4004)
                return
            model = await asyncio.to_thread(load, await model_path(client, word))
            model.reset()
            threshold = min(0.95, max(0.05, 1 - float(word["sensitivity"])))
            await ws.send_json({"type": "ready"})
            checked, buffer = time.monotonic(), bytearray()
            while True:
                chunk = await asyncio.wait_for(ws.receive_bytes(), 30)
                if len(chunk) > FRAME_BYTES * 4:
                    await ws.close(code=1009)
                    return
                buffer += chunk
                while len(buffer) >= FRAME_BYTES:
                    frame = np.frombuffer(bytes(buffer[:FRAME_BYTES]), dtype=np.int16)
                    del buffer[:FRAME_BYTES]
                    scores = await asyncio.to_thread(model.predict, frame)
                    if max(scores.values()) >= threshold:
                        await ws.send_json({"type": "wake"})
                        model.reset()
                        buffer.clear()
                if time.monotonic() - checked > 30:  # picks up Admin edits, deactivation and deletion
                    checked = time.monotonic()
                    fresh = await fetch_word(client, word["id"])
                    if not fresh or fresh["version"] != word["version"]:
                        await ws.close(code=4004)
                        return
    except (WebSocketDisconnect, asyncio.TimeoutError):
        pass
    except Exception as err:
        print("wake socket error:", repr(err))
        try:
            await ws.close(code=1011)
        except RuntimeError:
            pass
    finally:
        active -= 1