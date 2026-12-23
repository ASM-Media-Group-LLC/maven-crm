import AVFoundation
import Capacitor
import UIKit

// La captura sigue en WebRTC. Este puente solo gestiona la sesión de voz de
// iOS, compartida por todas las salas. Nunca pide el micro ni cambia el mute.
@objc(AudioLlamadaPlugin)
final class AudioLlamadaPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AudioLlamadaPlugin"
    let jsName = "AudioLlamada"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "establecer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reintentar", returnType: CAPPluginReturnPromise)
    ]

    private let audio = AVAudioSession.sharedInstance()
    private var previa: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private enum Estado { case disponible, interrumpida, esperaAccion }
    private var estado: Estado = .disponible
    private var recarga: NSKeyValueObservation?

    @objc func establecer(_ call: CAPPluginCall) {
        let activa = call.getBool("activa") == true
        DispatchQueue.main.async {
            if activa {
                self.iniciar()
            } else {
                self.terminar()
            }
            call.resolve()
        }
    }

    // Tras una interrupción sin permiso de reanudación automática se espera
    // a que la persona toque el micrófono. Esto nunca inicia una sesión nueva.
    @objc func reintentar(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.previa != nil, self.estado != .interrumpida, self.activar() else {
                call.resolve(["disponible": false])
                return
            }
            self.estado = .disponible
            self.notifyListeners("recuperar", data: [:])
            call.resolve(["disponible": true])
        }
    }

    private func iniciar() {
        guard previa == nil else { return }
        previa = (audio.category, audio.mode, audio.categoryOptions)
        let centro = NotificationCenter.default
        centro.addObserver(self, selector: #selector(interrupcion), name: AVAudioSession.interruptionNotification, object: audio)
        centro.addObserver(self, selector: #selector(accesorio), name: AVAudioSession.routeChangeNotification, object: audio)
        centro.addObserver(self, selector: #selector(sistemaDisponible), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
        centro.addObserver(self, selector: #selector(sistemaDisponible), name: UIApplication.didBecomeActiveNotification, object: nil)
        // Si WebKit reinicia la página, puede que ya no llegue el aviso de colgar.
        recarga = webView?.observe(\.isLoading) { [weak self] vista, _ in
            if vista.isLoading { self?.terminar() }
        }
        _ = activar()
    }

    private func activar() -> Bool {
        do {
            // iOS elige el auricular o el altavoz. No forzar una ruta al cambiar de app.
            if audio.category != .playAndRecord || audio.mode != .voiceChat {
                var opciones: AVAudioSession.CategoryOptions = [.allowBluetoothHFP]
                if audio.categoryOptions.contains(.defaultToSpeaker) { opciones.insert(.defaultToSpeaker) }
                try audio.setCategory(.playAndRecord, mode: .voiceChat, options: opciones)
            }
            try audio.setActive(true)
            return true
        } catch {
            // Otra llamada puede tener prioridad. Se reintenta al recuperar el audio.
            NSLog("Maven: sesión de voz no disponible (%ld)", (error as NSError).code)
            return false
        }
    }

    @objc private func interrupcion(_ aviso: Notification) {
        guard let tipo = aviso.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
        let valor = aviso.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
        DispatchQueue.main.async { [weak self] in
            guard let self, self.previa != nil else { return }
            if tipo == AVAudioSession.InterruptionType.began.rawValue {
                self.estado = .interrumpida
            } else if tipo == AVAudioSession.InterruptionType.ended.rawValue {
                let permiso = AVAudioSession.InterruptionOptions(rawValue: valor).contains(.shouldResume)
                self.estado = permiso ? .disponible : .esperaAccion
            }
            if self.estado == .disponible {
                self.recuperar()
            } else {
                self.notifyListeners("recuperar", data: ["interrumpida": true])
            }
        }
    }

    @objc private func sistemaDisponible(_ aviso: Notification) {
        recuperar()
    }

    @objc private func accesorio(_ aviso: Notification) {
        guard let valor = aviso.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let motivo = AVAudioSession.RouteChangeReason(rawValue: valor),
              motivo == .oldDeviceUnavailable || motivo == .newDeviceAvailable else { return }
        // No reaccionar a los cambios de categoría que genera activar().
        recuperar()
    }

    private func recuperar() {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.previa != nil, self.estado == .disponible, self.activar() else { return }
            self.notifyListeners("recuperar", data: [:])
        }
    }

    private func terminar() {
        guard let anterior = previa else { return }
        previa = nil
        recarga = nil
        estado = .disponible
        NotificationCenter.default.removeObserver(self)
        // Respetar a otro reproductor si ya tomó la sesión.
        guard audio.category == .playAndRecord && audio.mode == .voiceChat else { return }
        try? audio.setActive(false, options: .notifyOthersOnDeactivation)
        try? audio.setCategory(anterior.0, mode: anterior.1, options: anterior.2)
    }
}
