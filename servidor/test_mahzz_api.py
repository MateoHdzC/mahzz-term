import base64
import hashlib
import json
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer

import mahzz_api


class SinRedirecciones(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


abrir = urllib.request.build_opener(SinRedirecciones).open


def b64url(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


class PruebasLogin(unittest.TestCase):
    def setUp(self):
        self.pedidos_a_google = []

        def google_falso(campos):
            self.pedidos_a_google.append(campos)
            if campos.get("code") == "codigo-bueno":
                return 200, {"access_token": "acceso", "refresh_token": "renovacion-123", "expires_in": 3599, "id_token": "x"}
            if campos.get("refresh_token") == "renovacion-123":
                return 200, {"access_token": "acceso-nuevo", "expires_in": 3599}
            return 400, {"error": "invalid_grant"}

        config = mahzz_api.Config({"GOOGLE_CLIENT_ID": "cliente", "GOOGLE_CLIENT_SECRET": "secreto", "BASE_URL": "https://ejemplo.test"})
        self.estado = mahzz_api.Estado()
        self.servidor = ThreadingHTTPServer(("127.0.0.1", 0), mahzz_api.crear_manejador(config, self.estado, google_falso))
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.servidor.server_address[1]}"
        self.verificador = b64url(b"v" * 32)
        self.desafio = b64url(hashlib.sha256(self.verificador.encode()).digest())
        self.state_app = b64url(b"s" * 32)

    def tearDown(self):
        self.servidor.shutdown()
        self.servidor.server_close()

    def get(self, ruta):
        try:
            return abrir(self.base + ruta)
        except urllib.error.HTTPError as error:
            return error

    def post(self, ruta, cuerpo):
        pedido = urllib.request.Request(self.base + ruta, data=json.dumps(cuerpo).encode(), method="POST")
        pedido.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(pedido) as respuesta:
                return respuesta.status, json.loads(respuesta.read())
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def empezar(self):
        consulta = urllib.parse.urlencode({"puerto": 51234, "state": self.state_app, "desafio": self.desafio})
        respuesta = self.get(f"/api/auth/google?{consulta}")
        self.assertEqual(respuesta.status, 302)
        destino = urllib.parse.urlsplit(respuesta.headers["Location"])
        return destino, dict(urllib.parse.parse_qsl(destino.query))

    def volver(self, state, code="codigo-bueno"):
        respuesta = self.get("/api/auth/google/callback?" + urllib.parse.urlencode({"state": state, "code": code}))
        self.assertEqual(respuesta.status, 302)
        destino = urllib.parse.urlsplit(respuesta.headers["Location"])
        return destino, dict(urllib.parse.parse_qsl(destino.query))

    def test_flujo_completo(self):
        destino, a_google = self.empezar()
        self.assertEqual(destino.netloc, "accounts.google.com")
        self.assertEqual(a_google["redirect_uri"], "https://ejemplo.test/api/auth/google/callback")
        self.assertNotIn("secreto", destino.geturl())

        vuelta, a_la_app = self.volver(a_google["state"])
        self.assertEqual(vuelta.netloc, "127.0.0.1:51234")
        self.assertEqual(a_la_app["state"], self.state_app)
        self.assertEqual(self.pedidos_a_google[0]["client_secret"], "secreto")

        estado, tokens = self.post("/api/auth/canjear", {"codigo": a_la_app["code"], "verificador": self.verificador})
        self.assertEqual(estado, 200)
        self.assertEqual(tokens, {"access_token": "acceso", "refresh_token": "renovacion-123", "expires_in": 3599})

        estado, _ = self.post("/api/auth/canjear", {"codigo": a_la_app["code"], "verificador": self.verificador})
        self.assertEqual(estado, 400)

    def test_canjear_con_otro_verificador_falla(self):
        _, a_google = self.empezar()
        _, a_la_app = self.volver(a_google["state"])
        estado, _ = self.post("/api/auth/canjear", {"codigo": a_la_app["code"], "verificador": b64url(b"x" * 32)})
        self.assertEqual(estado, 400)

    def test_state_falsificado_se_rechaza(self):
        _, a_google = self.empezar()
        cuerpo, _, firma = a_google["state"].partition(".")
        datos = json.loads(base64.urlsafe_b64decode(cuerpo + "=" * (-len(cuerpo) % 4)))
        datos["puerto"] = 9999
        trucho = b64url(json.dumps(datos).encode()) + "." + firma
        respuesta = self.get("/api/auth/google/callback?" + urllib.parse.urlencode({"state": trucho, "code": "codigo-bueno"}))
        self.assertEqual(respuesta.status, 400)
        self.assertEqual(self.pedidos_a_google, [])

    def test_usuario_cancela(self):
        _, a_google = self.empezar()
        respuesta = self.get("/api/auth/google/callback?" + urllib.parse.urlencode({"state": a_google["state"], "error": "access_denied"}))
        a_la_app = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(respuesta.headers["Location"]).query))
        self.assertEqual(a_la_app["error"], "access_denied")
        self.assertNotIn("code", a_la_app)

    def test_puerto_invalido(self):
        consulta = urllib.parse.urlencode({"puerto": 80, "state": self.state_app, "desafio": self.desafio})
        self.assertEqual(self.get(f"/api/auth/google?{consulta}").status, 400)

    def test_renovar(self):
        estado, tokens = self.post("/api/auth/renovar", {"refresh_token": "renovacion-123"})
        self.assertEqual((estado, tokens["access_token"]), (200, "acceso-nuevo"))
        estado, tokens = self.post("/api/auth/renovar", {"refresh_token": "revocada-hace-rato"})
        self.assertEqual((estado, tokens["error"]), (401, "invalid_grant"))

    def test_limite_de_pedidos(self):
        codigos = [self.post("/api/auth/renovar", {"refresh_token": "renovacion-123"})[0] for _ in range(mahzz_api.LIMITE_POR_MINUTO + 1)]
        self.assertEqual(codigos[-1], 429)


def id_token(**cambios):
    datos = {
        "iss": "https://accounts.google.com",
        "aud": "cliente",
        "exp": 4_000_000_000,
        "sub": "g-123",
        "email": "mateo@ejemplo.com",
        "email_verified": True,
        "name": "Mateo",
        "picture": "https://foto",
    }
    datos.update(cambios)
    return "cabecera." + b64url(json.dumps(datos).encode()) + ".firma"


class PruebasLoginWeb(unittest.TestCase):
    def setUp(self):
        self.token = id_token()
        self.respuesta_galeria = (200, {"codigo": "codigo-galeria"})
        self.avisos = []

        def google_falso(campos):
            if campos.get("code") == "codigo-bueno":
                return 200, {"access_token": "acceso", "id_token": self.token}
            return 400, {"error": "invalid_grant"}

        def galeria_falsa(url, clave, persona):
            self.avisos.append((url, clave, persona))
            return self.respuesta_galeria

        self.entorno = {
            "GOOGLE_CLIENT_ID": "cliente",
            "GOOGLE_CLIENT_SECRET": "secreto",
            "BASE_URL": "https://ejemplo.test",
            "CLAVE_INTERNA": "clave-123",
            "GALERIA_INTERNA": "http://galeria:8081",
        }
        self.servidor = self.levantar(self.entorno, google_falso, galeria_falsa)
        self.base = f"http://127.0.0.1:{self.servidor.server_address[1]}"

    def levantar(self, entorno, google, galeria):
        servidor = ThreadingHTTPServer(
            ("127.0.0.1", 0), mahzz_api.crear_manejador(mahzz_api.Config(entorno), mahzz_api.Estado(), google, galeria)
        )
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        self.addCleanup(servidor.server_close)
        self.addCleanup(servidor.shutdown)
        return servidor

    def get(self, ruta, cookie=None):
        pedido = urllib.request.Request(self.base + ruta)
        if cookie:
            pedido.add_header("Cookie", cookie)
        try:
            return abrir(pedido)
        except urllib.error.HTTPError as error:
            return error

    def empezar(self, volver="/u/alguien"):
        respuesta = self.get("/api/auth/web?" + urllib.parse.urlencode({"volver": volver}))
        self.assertEqual(respuesta.status, 302)
        destino = urllib.parse.urlsplit(respuesta.headers["Location"])
        cookie = respuesta.headers["Set-Cookie"].split(";")[0]
        return dict(urllib.parse.parse_qsl(destino.query)), cookie, respuesta.headers["Set-Cookie"]

    def volver(self, state, cookie, code="codigo-bueno"):
        consulta = {"state": state}
        if code:
            consulta["code"] = code
        respuesta = self.get("/api/auth/google/callback?" + urllib.parse.urlencode(consulta), cookie)
        self.assertEqual(respuesta.status, 302)
        destino = urllib.parse.urlsplit(respuesta.headers["Location"])
        return destino, dict(urllib.parse.parse_qsl(destino.query))

    def test_flujo_completo(self):
        a_google, cookie, cabecera = self.empezar()
        self.assertEqual(a_google["scope"], "openid email profile")
        self.assertEqual(a_google["prompt"], "select_account")
        self.assertNotIn("access_type", a_google)
        for parte in ("HttpOnly", "Secure", "SameSite=Lax", "Path=/api/auth"):
            self.assertIn(parte, cabecera)

        destino, consulta = self.volver(a_google["state"], cookie)
        self.assertEqual(f"{destino.scheme}://{destino.netloc}{destino.path}", "https://ejemplo.test/api/galeria/entrar")
        self.assertEqual(consulta, {"codigo": "codigo-galeria", "volver": "/u/alguien"})
        url, clave, persona = self.avisos[0]
        self.assertEqual((url, clave), ("http://galeria:8081", "clave-123"))
        self.assertEqual(persona, {"sub": "g-123", "mail": "mateo@ejemplo.com", "nombre": "Mateo", "foto": "https://foto"})

    def error_de(self, destino, consulta):
        self.assertEqual(destino.path, "/entrar/")
        return consulta["error"]

    def test_sin_cookie_o_con_otra(self):
        a_google, _, _ = self.empezar()
        self.assertEqual(self.error_de(*self.volver(a_google["state"], None)), "login_vencido")
        self.assertEqual(self.error_de(*self.volver(a_google["state"], "mahzz_login=otra")), "login_vencido")
        self.assertEqual(self.avisos, [])

    def test_cancelado_en_google(self):
        a_google, cookie, _ = self.empezar()
        self.assertEqual(self.error_de(*self.volver(a_google["state"], cookie, code=None)), "cancelado")

    def test_id_token_que_no_sirve(self):
        for cambios in (
            {"aud": "otro-cliente"},
            {"iss": "https://malo.com"},
            {"exp": 1},
            {"email_verified": False},
            {"sub": ""},
        ):
            self.token = id_token(**cambios)
            a_google, cookie, _ = self.empezar()
            self.assertEqual(self.error_de(*self.volver(a_google["state"], cookie)), "google_rechazo", cambios)
        self.token = "no-es-un-jwt"
        a_google, cookie, _ = self.empezar()
        self.assertEqual(self.error_de(*self.volver(a_google["state"], cookie)), "google_rechazo")
        self.assertEqual(self.avisos, [])

    def test_galeria_caida_o_cuenta_borrada(self):
        self.respuesta_galeria = (502, {})
        a_google, cookie, _ = self.empezar()
        self.assertEqual(self.error_de(*self.volver(a_google["state"], cookie)), "galeria_caida")
        self.respuesta_galeria = (409, {"error": "cuenta_borrada"})
        a_google, cookie, _ = self.empezar()
        self.assertEqual(self.error_de(*self.volver(a_google["state"], cookie)), "cuenta_borrada")

    def test_volver_a_otro_sitio_se_descarta(self):
        for volver in ("//malo.com", "https://malo.com", "/\\malo.com"):
            a_google, cookie, _ = self.empezar(volver)
            _, consulta = self.volver(a_google["state"], cookie)
            self.assertNotIn("volver", consulta, volver)

    def test_apagado_sin_clave_interna(self):
        entorno = {**self.entorno, "CLAVE_INTERNA": ""}
        servidor = self.levantar(entorno, lambda campos: (400, {}), lambda *a: (500, {}))
        self.base = f"http://127.0.0.1:{servidor.server_address[1]}"
        self.assertEqual(self.get("/api/auth/web").status, 503)

    def test_leer_id_token_directo(self):
        self.assertIsNotNone(mahzz_api.leer_id_token(id_token(), "cliente"))
        self.assertIsNone(mahzz_api.leer_id_token(id_token(email_verified="true"), "cliente"))


if __name__ == "__main__":
    unittest.main()
