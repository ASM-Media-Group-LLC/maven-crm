# Vista visual de Cowork

El servicio recibe desde cowork-session permisos breves para una sola vista.
Solo se conecta a la sala de origen con el supervisor presente. Reenvía las
pistas de cámara y pantalla de los participantes asignados, sin grabarlas.
No recibe la clave de administración de LiveKit. El navegador solo conoce la
sala de destino y no puede publicar. La autorización de la vista se renueva cada
45 segundos y se corta si no se ha renovado en 105 segundos o al salir el visor.

## Instalación y pruebas

Compilar con `CGO_ENABLED=0 go build -o visor .`. El proceso usa SALA_URL (el
servidor de llamadas de Maven) y FIRMA (secreto aleatorio de al menos 48
caracteres). Escucha en 127.0.0.1:18793. El proxy HTTPS solo reenvía la ruta de
la vista y no guarda cuerpos ni credenciales. Los secretos COWORK_VISOR_URL y
COWORK_VISOR_FIRMA de la función señalan al proxy y al mismo secreto.

`go test ./...` comprueba permisos. Para la integración, crear una red privada
aislada sin puertos publicados y un LiveKit de desarrollo con nombre prueba-sala
en esa red. Ejecutar allí `SIMULAR=1 go test -v ./...`. La prueba publica cuatro
pistas sintéticas, verifica que se reciban las dos de video y que la conexión
termine al salir. Nunca se usa una sala de empresa para la prueba.
