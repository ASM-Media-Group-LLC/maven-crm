import PreJoinLobby from "@/pages/messenger/videocall/PreJoinLobby";

// /harness.html?ver=sala-de-espera[&app=mac] → la sala de espera de la reunión
// (01/12/2026). Con &app=mac se ve como en la ventana de la app de computador
// (sin barra del sistema). La cámara es la de verdad del navegador.
export default function BancoSalaDeEspera() {
  if (new URLSearchParams(window.location.search).get("app") === "mac") {
    document.documentElement.classList.add("en-escritorio", "escritorio-mac", "ventana-reunion");
  }
  return (
    <PreJoinLobby
      roomName="meet-demo"
      displayName="Alvaro Stephan Mejía"
      callDisplayName="Reunión"
      onJoin={() => {}}
      quienesEstan={{ cargando: false, personas: [{ id: "g", user_id: "g", nombre: "Grace Gelves M.", avatar_url: null, seed: null }] as never }}
    />
  );
}
