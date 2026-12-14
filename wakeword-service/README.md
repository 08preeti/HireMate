# Wake-word service (openWakeWord)

    python3 -m venv .venv && . .venv/bin/activate
    pip install -r requirements.txt
    pip install openwakeword==0.6.0 --no-deps
    python -c "from openwakeword.utils import download_models; download_models(['none'])"
    cp .env.example .env   # fill in
    uvicorn app:app --env-file .env --host 0.0.0.0 --port 8765
    # tests nothing external: curl http://localhost:8765/health

Production: run behind a TLS proxy (wss://) with WebSocket upgrade enabled.