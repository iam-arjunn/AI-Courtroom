"""
AI-Courtroom Launcher
Boots both FastAPI backend (port 8000) and Vite frontend (port 5173),
prefers the backend virtual environment automatically, and opens the browser.
"""
import os
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "Frontend"


def _resolve_backend_python() -> str:
    candidates = [
        BACKEND_DIR / ".venv" / "Scripts" / "python.exe",
        BACKEND_DIR / ".venv" / "bin" / "python",
    ]
    for path in candidates:
        if path.exists():
            return str(path)
    return sys.executable


def main() -> None:
    if not (FRONTEND_DIR / "node_modules").exists():
        print("Warning: Frontend/node_modules not found. Run 'npm install' inside Frontend/.")

    python_bin = _resolve_backend_python()
    print(f"Starting AI-Courtroom Backend (http://localhost:8000) using {python_bin}...")
    backend_proc = subprocess.Popen(
        [python_bin, "-m", "uvicorn", "main:app", "--reload", "--port", "8000"],
        cwd=str(BACKEND_DIR),
    )

    print("Starting AI-Courtroom Frontend (http://localhost:5173)...")
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    frontend_proc = subprocess.Popen(
        [npm_cmd, "run", "dev"],
        cwd=str(FRONTEND_DIR),
    )

    time.sleep(2.5)
    webbrowser.open("http://localhost:5173")
    print("AI-Courtroom is running! Press Ctrl+C to stop both servers.")

    try:
        while True:
            if backend_proc.poll() is not None or frontend_proc.poll() is not None:
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nShutting down AI-Courtroom servers...")
    finally:
        for proc in (backend_proc, frontend_proc):
            if proc.poll() is None:
                proc.terminate()
        for proc in (backend_proc, frontend_proc):
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    main()
