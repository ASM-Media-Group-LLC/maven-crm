"""Ícono de la app de iPhone: la misma M de frontend/scripts/genera-iconos.py.

iOS pide un PNG de 1024×1024, cuadrado y SIN transparencia (el sistema redondea
las esquinas solo). Uso: npm run icono (desde movil/).
"""
import importlib.util, os
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    "iconos", os.path.join(AQUI, "..", "..", "frontend", "scripts", "genera-iconos.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

DESTINO = os.path.join(AQUI, "..", "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset", "AppIcon-512@2x.png")
icono = mod.icono(1024, False, 0.62).convert("RGB")
icono.save(DESTINO)
print("listo:", os.path.normpath(DESTINO))

# Pantalla de arranque: el mismo fondo con la M chica al centro (2732×2732, iOS la recorta).
SPLASH = os.path.join(AQUI, "..", "ios", "App", "App", "Assets.xcassets", "Splash.imageset")
splash = mod.icono(2732, False, 0.16).convert("RGB")
for nombre in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
    splash.save(os.path.join(SPLASH, nombre))
print("listo: pantalla de arranque")
