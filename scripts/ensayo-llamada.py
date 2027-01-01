"""Prueba aislada en una sala de diagnóstico de LiveKit. Requiere livekit de Python.
Recibe por stdin un JSON con url y dos tokens efímeros limitados a la misma sala
vacía diagnostico-*. No abre dispositivos, no graba y no se une a cuentas reales.
"""
import asyncio
import json
import math
import sys
from array import array

from livekit import rtc


async def ensayo(config):
    salas = [rtc.Room(), rtc.Room()]
    recibidos = [0, 0, 0]
    tareas = []
    reconexiones = []
    flujos = {}

    async def medir(track, i):
        audio = track.kind == rtc.TrackKind.KIND_AUDIO
        stream = rtc.AudioStream(track) if audio else rtc.VideoStream(track)
        try:
            async for evento in stream:
                if audio and max(evento.frame.data, default=0) > 100:
                    recibidos[i] += 1
                if not audio and evento.frame.width == 320 and evento.frame.height == 180:
                    recibidos[2] += 1
        finally:
            await stream.aclose()

    def escuchar(sala, i):
        @sala.on("track_subscribed")
        def suscrito(track, pub, participante):
            # Una republicación puede mantener activa la lectura anterior.
            clave = (i, track.kind)
            if clave in flujos:
                flujos[clave].cancel()
            flujos[clave] = asyncio.create_task(medir(track, i))
            tareas.append(flujos[clave])

        @sala.on("reconnected")
        def volvio():
            reconexiones.append(i)

    fuentes = []
    try:
        for i, sala in enumerate(salas):
            escuchar(sala, i)
            await sala.connect(config["url"], config["tokens"][i])
            if not sala.name.startswith("diagnostico-") or len(sala.remote_participants) != i:
                raise RuntimeError("La sala de prueba no está aislada")
        for i, sala in enumerate(salas):
            fuente = rtc.AudioSource(48000, 1, queue_size_ms=120)
            fuentes.append(fuente)
            pista = rtc.LocalAudioTrack.create_audio_track("tono", fuente)
            await sala.local_participant.publish_track(
                pista, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE))
        video = rtc.VideoSource(320, 180)
        pantalla = rtc.LocalVideoTrack.create_video_track("patron", video)
        await salas[0].local_participant.publish_track(
            pantalla, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_SCREENSHARE, video_codec=rtc.VideoCodec.VP8, simulcast=False))
        tono = array("h", [int(4500 * math.sin(2 * math.pi * n / 96)) for n in range(960)])
        imagenes = [rtc.VideoFrame(320, 180, rtc.VideoBufferType.RGBA,
                                   bytes([x, 122, 185, 255]) * 320 * 180) for x in (20, 215)]

        async def enviar():
            n = 0
            while True:
                await asyncio.gather(*(a.capture_frame(rtc.AudioFrame(
                    tono.tobytes(), 48000, 1, 960)) for a in fuentes))
                if n % 5 == 0:
                    video.capture_frame(imagenes[(n // 5) % 2])
                n += 1

        tareas.append(asyncio.create_task(enviar()))
        for fase in ("INICIO", "SIMULATE_SIGNAL_RECONNECT", "SIMULATE_FULL_RECONNECT"):
            if fase != "INICIO":
                antes = len(reconexiones)
                await salas[0].simulate_scenario(rtc.SimulateScenarioKind.Value(fase))
                for _ in range(150):
                    if len(reconexiones) > antes:
                        break
                    await asyncio.sleep(.1)
                if len(reconexiones) == antes:
                    raise RuntimeError("Sin confirmación de reconexión")
            await asyncio.sleep(6)
            base = recibidos.copy()
            await asyncio.sleep(4)
            delta = [x-y for x, y in zip(recibidos, base)]
            print("Reconexiones", len(reconexiones))
            print(fase, "audio A/B y pantalla en 4 s", delta, flush=True)
            if min(delta[:2]) < 300 or max(delta[:2]) > 450 or delta[2] < 5:
                raise RuntimeError("Faltó sonido o pantalla en la etapa " + fase)
    finally:
        for tarea in tareas:
            tarea.cancel()
        await asyncio.gather(*tareas, return_exceptions=True)
        await asyncio.gather(*(s.disconnect() for s in salas))
        await asyncio.gather(*(a.aclose() for a in fuentes))


if __name__ == "__main__":
    asyncio.run(asyncio.wait_for(ensayo(json.load(sys.stdin)), 85))
