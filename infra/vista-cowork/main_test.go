package main

import (
	"github.com/livekit/protocol/auth"
	lk "github.com/livekit/protocol/livekit"
	sdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/webrtc/v4"
	"github.com/pion/webrtc/v4/pkg/media"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestPermisos(t *testing.T) {
	if permite(lk.TrackSource_MICROPHONE, sdk.TrackKindAudio) || permite(lk.TrackSource_SCREEN_SHARE_AUDIO, sdk.TrackKindAudio) || permite(lk.TrackSource_CAMERA, sdk.TrackKindAudio) || permite(lk.TrackSource_UNKNOWN, sdk.TrackKindVideo) {
		t.Fatal("fuente no permitida")
	}
	t.Setenv("FIRMA", strings.Repeat("x", 64))
	w := httptest.NewRecorder()
	atender(w, httptest.NewRequest("POST", "/", strings.NewReader("{}")))
	if w.Code != 403 {
		t.Fatal("falta autorización")
	}
}

// Solo contra el servidor aislado de pruebas, nunca una sala de la empresa.
func TestSala(t *testing.T) {
	const url = "ws://prueba-sala:7880"
	if os.Getenv("SIMULAR") != "1" {
		t.Skip("requiere el simulador local")
	}
	t.Setenv("SALA_URL", url)
	token := func(sala, quien string, pub, sub bool) string {
		g := &auth.VideoGrant{Room: sala, RoomJoin: true, CanPublish: &pub, CanSubscribe: &sub}
		if sala == "vista" && pub {
			g.CanPublishSources = []string{"camera", "screen_share"}
		}
		jwt, err := auth.NewAccessToken("devkey", "secret").SetIdentity(quien).SetVideoGrant(g).ToJWT()
		if err != nil {
			t.Fatal(err)
		}
		return jwt
	}
	src, err := sdk.ConnectToRoomWithToken(url, token("origen", "uno", true, false), sdk.NewRoomCallback())
	if err != nil {
		t.Fatal(err)
	}
	defer src.Disconnect()
	done := make(chan struct{})
	defer close(done)
	for _, fuente := range []lk.TrackSource{lk.TrackSource_CAMERA, lk.TrackSource_SCREEN_SHARE, lk.TrackSource_MICROPHONE, lk.TrackSource_SCREEN_SHARE_AUDIO} {
		codec := webrtc.MimeTypeVP8
		if fuente == lk.TrackSource_MICROPHONE || fuente == lk.TrackSource_SCREEN_SHARE_AUDIO {
			codec = webrtc.MimeTypeOpus
		}
		track, err := webrtc.NewTrackLocalStaticSample(webrtc.RTPCodecCapability{MimeType: codec}, fuente.String(), "stream")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = src.LocalParticipant.PublishTrack(track, &sdk.TrackPublicationOptions{Source: fuente, Name: fuente.String(), VideoWidth: 320, VideoHeight: 240}); err != nil {
			t.Fatal(err)
		}
		go func() {
			tick := time.NewTicker(50 * time.Millisecond)
			defer tick.Stop()
			for {
				select {
				case <-done:
					return
				case <-tick.C:
					_ = track.WriteSample(media.Sample{Data: []byte{0x10, 0, 0, 0x9d, 1, 0x2a, 0x40, 1, 0xf0, 0, 1, 2, 3}, Duration: 50 * time.Millisecond})
				}
			}
		}()
	}
	recibido := make(chan lk.TrackSource, 8)
	cb := sdk.NewRoomCallback()
	cb.OnTrackSubscribed = func(track *webrtc.TrackRemote, p *sdk.RemoteTrackPublication, rp *sdk.RemoteParticipant) {
		go func() {
			if _, _, err := track.ReadRTP(); err == nil {
				recibido <- p.Source()
			}
		}()
	}
	visor, err := sdk.ConnectToRoomWithToken(url, token("vista", "visor", false, true), cb)
	if err != nil {
		t.Fatal(err)
	}
	defer visor.Disconnect()
	v := &vista{hasta: time.Now().Add(35 * time.Second), actual: encargo{Id: "prueba", Visor: "visor", Control: token("vista", "__control", false, false), Entrada: token("origen", "monitor", false, true), Salidas: map[string]string{"uno": token("vista", "uno", true, false)}}}
	fin := make(chan struct{})
	go func() { v.ejecutar(); close(fin) }()
	llegaron := map[lk.TrackSource]bool{}
	limite := time.After(25 * time.Second)
	for len(llegaron) < 2 {
		select {
		case f := <-recibido:
			if f != lk.TrackSource_CAMERA && f != lk.TrackSource_SCREEN_SHARE {
				t.Fatal("audio en destino")
			}
			llegaron[f] = true
		case <-fin:
			t.Fatal("se interrumpió la vista")
		case <-limite:
			t.Fatal("sin imagen", llegaron)
		}
	}
	time.Sleep(500 * time.Millisecond)
	p := visor.GetParticipantByIdentity("uno")
	if p == nil || len(p.TrackPublications()) != 2 {
		t.Fatal("el visor debe recibir exactamente dos pistas")
	}
	t.Log("cámara y pantalla recibidas, cero pistas de audio")
	visor.Disconnect()
	select {
	case <-fin:
	case <-time.After(6 * time.Second):
		t.Fatal("no cerró al salir")
	}
}
