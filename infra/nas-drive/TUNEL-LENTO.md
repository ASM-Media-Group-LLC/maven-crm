# Por qué el Drive baja lento y cómo acelerar el túnel (30/11/2026)

La gente dice que bajar contenido del Drive (NAS) es muy lento. Se midió el
camino entero de un video real de 515 MB (`navegador → puerta 147.93.3.97 →
Tailscale → mini5 → disco`):

| Tramo | Velocidad medida |
|---|---|
| Disco de la mini (lectura, ya despierto) | **~193 MB/s** |
| Internet de la mini (networkQuality) | 880 Mbps bajada · **281 Mbps subida** |
| Internet de un Mac de la oficina | 436 Mbps bajada |
| Solo el túnel Tailscale mini ↔ puerta (1 conexión) | **~9,5 MB/s (≈ 76 Mbps)** ← el cuello |
| Desde fuera por la puerta, 1 conexión | ~10–12 MB/s |
| Desde fuera por la puerta, 4 conexiones a la vez | ~26 MB/s en total |

Conclusión: el disco y los internets sobran; lo que limita es **el túnel de
Tailscale entre la mini y la puerta**, sobre todo por conexión. Un video de
1 GB tarda ~1½ min con 1 conexión.

## Lo que ya hace Maven (PR «Drive: bajar archivos grandes en pedazos a la vez»)

En Chrome/Edge de computador, un archivo de 64 MB o más baja en 4 pedazos a la
vez y se escribe directo en el disco («Guardar como»): ~2½ veces más rápido.
Safari y el teléfono siguen igual. Eso **no** arregla el túnel; lo aprovecha.

## Lo que falta: acelerar el túnel (lo hace Jhon)

1. **Un solo Tailscale en la mini.** Hoy corren dos a la vez: el de servidor
   (`unlok-server-5`, utun0, 100.64.206.91) y la app de escritorio con la
   sesión de corp@ (`unlok-workstation`, utun5, 100.127.43.97). La puerta
   entra por la app (ver `puerta/docker-compose.yml`). Dejar uno:
   - Opción simple: que la puerta pueda llegar a `unlok-server-5` (en la
     consola de Tailscale, ACL de `tag:mini5` ← `maven-drive-puerta-2`),
     cambiar `--to` en `puerta/docker-compose.yml` a
     `unlok-server-5.tail11d450.ts.net:8790`, redeplegar en Dokploy y cerrar
     la app de escritorio de Tailscale en la mini.
   - Probar `/salud` desde fuera antes de cerrar la app (el 25/11 ese cambio
     dio 502).
2. **Misma versión de Tailscale** en la mini (cliente 1.102.3 ≠ servidor
   1.104.7) y en la puerta (`tailscale/tailscale:stable` al día).
3. **Afinar el servidor de la puerta (147.93.3.97)**, como recomienda
   Tailscale para tráfico alto:
   ```bash
   # en el host del Dokploy (root)
   cat >/etc/sysctl.d/99-maven-puerta.conf <<'EOF'
   net.core.default_qdisc = fq
   net.ipv4.tcp_congestion_control = bbr
   net.core.rmem_max = 33554432
   net.core.wmem_max = 33554432
   net.ipv4.tcp_rmem = 4096 131072 33554432
   net.ipv4.tcp_wmem = 4096 131072 33554432
   EOF
   sysctl --system
   # UDP GRO para WireGuard (cambiar eth0 por la interfaz con la IP pública)
   ethtool -K eth0 rx-udp-gro-forwarding on rx-gro-list off
   ```
4. **Medir otra vez** (mismo método que arriba): en la mini, firmar un permiso
   `get` de 10 min con `firma.mjs` (sin imprimir el secreto) y comparar
   `curl -H "Range: bytes=0-199999999"` contra `http://127.0.0.1:8790/o` y
   contra `https://drive.147-93-3-97.nip.io/o`. Meta: 1 conexión por la puerta
   ≥ 25 MB/s.

Más allá de eso, el techo es la **subida de la oficina (281 Mbps ≈ 35 MB/s)**,
que se reparte entre todos los que bajan a la vez.
