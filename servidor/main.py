"""
Gemelo digital de la grúa torre - servidor local.
Plataforma de deformación por material (Introducción al Diseño Mecánico).

Uso:
    python servidor/main.py               -> busca el Arduino; si no lo encuentra, usa el simulador
    python servidor/main.py --simulador   -> fuerza el simulador
    python servidor/main.py --puerto COM3 -> usa ese puerto serie

Luego abre http://127.0.0.1:8000 (se abre solo).
"""
import argparse
import asyncio
import json
import os
import sys
import threading
import webbrowser
from contextlib import asynccontextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

import config as C
from fuentes import FuenteSerial, Simulador, buscar_arduino
from motor import Motor

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(RAIZ, "web")

fuente = None
motor = None
clientes = set()


def preparar_fuente(args):
    global fuente, motor
    puerto = None if args.simulador else (args.puerto or buscar_arduino())
    if puerto:
        try:
            fuente = FuenteSerial(puerto)
            print(f"[OK] Usando Arduino en {puerto}")
        except Exception as e:  # noqa: BLE001
            print(f"[!] No se pudo abrir {puerto}: {e}. Se usará el simulador.")
            fuente = None
    if fuente is None:
        fuente = Simulador()
        print("[OK] Usando el simulador (no hay Arduino conectado)")
    motor = Motor(fuente_nombre=fuente.nombre, simulado=isinstance(fuente, Simulador))
    hilo = threading.Thread(target=fuente.correr, args=(motor.procesar,), daemon=True)
    hilo.start()


async def difundir():
    periodo = 1.0 / C.FRECUENCIA_ENVIO_HZ
    while True:
        await asyncio.sleep(periodo)
        if not clientes:
            continue
        foto = motor.instantanea()
        foto["pot_giro"] = getattr(fuente, "pot_giro", None)
        foto["pot_altura"] = getattr(fuente, "pot_altura", None)
        msg = json.dumps(foto)
        for ws in list(clientes):
            try:
                await ws.send_text(msg)
            except Exception:  # noqa: BLE001
                clientes.discard(ws)


@asynccontextmanager
async def ciclo_vida(app):
    tarea = asyncio.create_task(difundir())
    yield
    tarea.cancel()
    fuente.detener()


app = FastAPI(lifespan=ciclo_vida)


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    clientes.add(ws)
    await ws.send_text(json.dumps({
        "tipo": "config",
        "simulado": isinstance(fuente, Simulador),
        "fuente": fuente.nombre,
        "pot_giro": getattr(fuente, "pot_giro", None),
        "pot_altura": getattr(fuente, "pot_altura", None),
    }))
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            cmd = msg.get("cmd")
            if cmd == "pot":
                fuente.mover_potenciometros(msg.get("giro"), msg.get("altura"))
            elif cmd == "tara":
                fuente.tara()
    except WebSocketDisconnect:
        pass
    finally:
        clientes.discard(ws)


app.mount("/", StaticFiles(directory=WEB, html=True), name="web")


def main():
    ap = argparse.ArgumentParser(description="Gemelo digital de la grúa torre")
    ap.add_argument("--puerto", help="Puerto serie del Arduino (ej. COM3)")
    ap.add_argument("--simulador", action="store_true", help="Usar el simulador aunque haya Arduino")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--sin-navegador", action="store_true")
    args = ap.parse_args()
    # ¿Ya hay otra plataforma abierta en ese puerto?
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as prueba:
        if prueba.connect_ex((args.host, args.port)) == 0:
            print(f"[!] Ya hay una plataforma abierta en http://{args.host}:{args.port}")
            print("    Ciérrala primero (Ctrl + C en su terminal) o ejecuta en PowerShell:")
            print("    Get-Process python | Stop-Process -Force")
            return
    preparar_fuente(args)
    url = f"http://{args.host}:{args.port}"
    print(f"[OK] Plataforma en {url}")
    if not args.sin_navegador:
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
