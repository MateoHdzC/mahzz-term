import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
import time

ejecutable = sys.argv[1]
entorno = dict(os.environ, MAHZZTERM_DATOS=tempfile.mkdtemp())
entorno["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
app = subprocess.Popen([ejecutable], env=entorno)
respuestas = queue.Queue()


def leer(salida):
    for linea in salida:
        respuestas.put(json.loads(linea))


def fallar(motivo):
    print("FALLÓ:", motivo)
    app.kill()
    sys.exit(1)


time.sleep(20)
if app.poll() is not None:
    fallar(f"la app se cerró sola con código {app.returncode}")

mcp = subprocess.Popen([ejecutable, "--mcp"], env=entorno, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
threading.Thread(target=leer, args=(mcp.stdout,), daemon=True).start()


def pedir(numero, herramienta, argumentos):
    mensaje = {"jsonrpc": "2.0", "id": numero, "method": "tools/call", "params": {"name": herramienta, "arguments": argumentos}}
    mcp.stdin.write(json.dumps(mensaje) + "\n")
    mcp.stdin.flush()
    try:
        texto = json.dumps(respuestas.get(timeout=60), ensure_ascii=False)
    except queue.Empty:
        fallar(f"{herramienta} no respondió")
    print(herramienta, argumentos, "->", texto)
    return texto


pedir(1, "listar_pestanas", {})
suma = pedir(2, "ejecutar", {"comando": "echo resultado-$((40 + 2))-ñandú", "timeout_s": 30})
error = pedir(3, "ejecutar", {"comando": "cd /usr/local && (exit 7)", "timeout_s": 30})
pestanas = pedir(4, "listar_pestanas", {})
subprocess.run(["screencapture", "-x", "captura-mac.png"], check=False)

if "resultado-42-ñandú" not in suma:
    fallar("el bloque no trajo la salida del comando")
if "7" not in error.replace('"id": 7', ""):
    fallar("el bloque no trajo el código de salida")
if "/usr/local" not in pestanas:
    fallar("no se actualizó la carpeta del panel")

mcp.kill()
app.kill()
print("LISTO: abre, ejecuta comandos y arma bloques")
