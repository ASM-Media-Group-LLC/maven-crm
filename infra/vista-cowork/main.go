// El servidor recibe permisos breves por sala. No tiene una clave administradora
// de LiveKit. Solo retransmite paquetes de video mientras está el espectador.
package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"os"
	"sync"
	"time"

	lk "github.com/livekit/protocol/livekit"
	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4"
)

type encargo struct {
	Id, Visor, Control, Entrada string
	Salidas                     map[string]string
}
type vista struct {
	actual encargo
	hasta  time.Time
}

var mu sync.Mutex
var activas = map[string]*vista{}

func permite(fuente lk.TrackSource, tipo sdk.TrackKind) bool {
	return tipo == sdk.TrackKindVideo && (fuente == lk.TrackSource_CAMERA || fuente == lk.TrackSource_SCREEN_SHARE)
}

func atender(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+os.Getenv("FIRMA"))) != 1 {
		w.WriteHeader(403)
		return
	}
	var e encargo
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&e) != nil || len(e.Id) != 64 || e.Visor == "" || e.Control == "" || e.Entrada == "" || len(e.Salidas) > 16 {
		w.WriteHeader(400)
		return
	}
	mu.Lock()
	defer mu.Unlock()
	v := activas[e.Id]
	if v == nil {
		if len(activas) >= 12 {
			w.WriteHeader(503)
			return
		}
		v = &vista{}
		activas[e.Id] = v
		go v.ejecutar()
	}
	v.actual = e
	v.hasta = time.Now().Add(105 * time.Second)
	w.WriteHeader(202)
}
func (v *vista) datos() (encargo, bool) {
	mu.Lock()
	defer mu.Unlock()
	return v.actual, time.Now().Before(v.hasta)
}
func (v *vista) ejecutar() {
	e, _ := v.datos()
	defer func() { mu.Lock(); delete(activas, e.Id); mu.Unlock() }()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	conectar := func(token string, cb *sdk.RoomCallback) (*sdk.Room, error) {
		cb.OnDisconnected = cancel
		return sdk.ConnectToRoomWithToken(os.Getenv("SALA_URL"), token, cb, sdk.WithAutoSubscribe(false))
	}
	control, err := conectar(e.Control, sdk.NewRoomCallback())
	if err != nil {
		return
	}
	defer control.Disconnect()
	// No acceder al origen hasta que el anfitrión esté realmente en su vista.
	limite := time.Now().Add(20 * time.Second)
	for control.GetParticipantByIdentity(e.Visor) == nil {
		if time.Now().After(limite) || ctx.Err() != nil {
			return
		}
		time.Sleep(200 * time.Millisecond)
	}
	salidas := sync.Map{}
	defer salidas.Range(func(_, valor any) bool { valor.(*sdk.Room).Disconnect(); return true })
	cb := sdk.NewRoomCallback()
	cb.OnTrackSubscribed = func(t *webrtc.TrackRemote, p *sdk.RemoteTrackPublication, usuario *sdk.RemoteParticipant) {
		sala, ok := salidas.Load(usuario.Identity())
		if !ok || !permite(p.Source(), p.Kind()) || t.Kind() != webrtc.RTPCodecTypeVideo {
			return
		}
		go enviarVideo(ctx, t, p, usuario, sala.(*sdk.Room))
	}
	entrada, err := conectar(e.Entrada, cb)
	if err != nil {
		return
	}
	defer entrada.Disconnect()
	reloj := time.NewTicker(time.Second)
	defer reloj.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-reloj.C:
			permisos, vigente := v.datos()
			if !vigente || control.GetParticipantByIdentity(e.Visor) == nil {
				return
			}
			for id, token := range permisos.Salidas {
				persona := entrada.GetParticipantByIdentity(id)
				if persona == nil {
					if vieja, ok := salidas.LoadAndDelete(id); ok {
						vieja.(*sdk.Room).Disconnect()
					}
					continue
				}
				if _, ok := salidas.Load(id); !ok {
					salida, err := sdk.ConnectToRoomWithToken(os.Getenv("SALA_URL"), token, sdk.NewRoomCallback(), sdk.WithAutoSubscribe(false))
					if err != nil {
						return
					}
					salidas.Store(id, salida)
				}
				for _, track := range persona.TrackPublications() {
					p, ok := track.(*sdk.RemoteTrackPublication)
					if !ok || !permite(p.Source(), p.Kind()) {
						continue
					}
					if !p.IsSubscribed() && !p.IsMuted() {
						_ = p.SetSubscribed(true)
					}
					if p.IsSubscribed() && p.IsMuted() {
						_ = p.SetSubscribed(false)
					}
				}
			}
		}
	}
}
func enviarVideo(ctx context.Context, t *webrtc.TrackRemote, p *sdk.RemoteTrackPublication, u *sdk.RemoteParticipant, sala *sdk.Room) {
	local, err := webrtc.NewTrackLocalStaticRTP(t.Codec().RTPCodecCapability, p.SID(), u.Identity())
	if err != nil {
		return
	}
	datos := p.TrackInfo()
	pub, err := sala.LocalParticipant.PublishTrack(local, &sdk.TrackPublicationOptions{Name: p.SID(), Source: p.Source(), VideoWidth: int(datos.Width), VideoHeight: int(datos.Height)})
	if err != nil {
		_ = p.SetSubscribed(false)
		return
	}
	defer sala.LocalParticipant.UnpublishTrack(pub.SID())
	// Pedir un fotograma completo al inicio y al recuperar paquetes.
	proximo := time.Time{}
	for ctx.Err() == nil && !p.IsMuted() {
		if time.Now().After(proximo) {
			u.WritePLI(t.SSRC())
			proximo = time.Now().Add(5 * time.Second)
		}
		paquete, _, err := t.ReadRTP()
		if err != nil || ctx.Err() != nil || p.IsMuted() {
			return
		}
		if local.WriteRTP(paquete) != nil {
			_ = p.SetSubscribed(false)
			return
		}
	}
}
func main() {
	if len(os.Getenv("FIRMA")) < 48 || os.Getenv("SALA_URL") == "" {
		os.Exit(1)
	}
	s := http.Server{Addr: "127.0.0.1:18793", Handler: http.HandlerFunc(atender), ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 6 * time.Second, WriteTimeout: 6 * time.Second, IdleTimeout: 20 * time.Second}
	if s.ListenAndServe() != nil {
		os.Exit(1)
	}
}
