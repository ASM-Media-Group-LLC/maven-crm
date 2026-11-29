# Tipos de horario (Fijo · Elige entre varios · Full flexible)

Decisiones de Alvaro (dueño), 28/11/2026. Regla de oro: **solo cambia algo para quien
tenga prendido un tipo distinto de «Fijo»**. Quien sigue en Fijo (todos hoy) no nota nada.
Todo por Posición / persona / empresa; nada fijo en el código (debe servir a otras empresas).

## Tipos (en la Posición; la persona puede tener otro y manda)
| Tipo | Marcar entrada | Tarde | Falta | Pago |
|---|---|---|---|---|
| **Fijo** (por defecto) | igual que hoy, desde *N* min antes (N = ajuste de empresa, hoy 15) | igual que hoy | igual que hoy | igual que hoy |
| **Elige entre varios** | a cualquier hora; si cae en uno de sus horarios (desde N min antes) es normal; fuera de todos = horas «por aprobar» | contra el horario que eligió (el de comienzo más cercano a su entrada) | solo si no hizo ninguno en el día | lo de su horario elegido; un 2.º horario el mismo día = horas extra por aprobar |
| **Full flexible** | a cualquier hora | nunca | nunca | todo lo marcado hasta el **máximo semanal**; lo de más, por aprobar |

- Cada horario de «Elige entre varios» tiene nombre, entrada, salida y **sus días**. Una empresa puede tener 0, 1 o más.
- **Máximo semanal** (horas, lunes–domingo) y **tope diario** (horas): en la Posición; la persona puede tener otro número. Vacío = sin tope. El tope diario cierra el turno solo (cierre 'olvido'), además del cierre por inactividad de hoy.
- Comida en Full flexible: solo cupo de minutos (no aplica la hora obligatoria de comida del #307).
- Cowork / Argos: igual que hoy mientras esté en turno (marca abierta).

## Quién decide
- Permiso nuevo de Posición **«Decide sobre horarios flexibles»**. En esta empresa: RR. HH., Admin y Dueño.
- Bandeja en Argos **«Revisar flexibles»**: solo días raros — pasó el máximo semanal o el tope diario, horas fuera de sus horarios, 2.º horario el mismo día, tarde (Elige entre varios), mucho tiempo sin pantalla, cierre por olvido.
- Botones: **Bien · Tarde · Rechazar horas** (con motivo opcional). La persona recibe aviso en Maven.
- Horas por aprobar sin decisión: no se pagan hasta decidir.

## Empresa (Ajustes → Empresa)
- «Minutos antes para marcar entrada» (hoy 15 fijo en turno_entrar, mi_turno y vigilar_marcas).
- «Minutos de tolerancia para contar tarde» (hoy 5). Si un rol tiene la suya, manda la del rol.
- Parte 2 (aparte, no en esta rama): zona horaria por empresa (hoy America/Bogota fijo).

## Quién lo usa al aplicar en Kash
Posición Chatters, Brainer, Daniel y Vanessa → «Elige entre varios» con 2 horarios:
**8 AM–4 PM** o **4 PM–12 AM**, los dos de **lunes a domingo** (Alvaro, 28/11/2026).

## Cómo quedó hecho (28/11/2026, Claude)
- «Elige entre varios»: cuenta **el horario que ya empezó** al marcar (el de comienzo más
  tardío ≤ entrada + minutos antes; uno de ayer que no terminó también cuenta; antes de
  todos, el primero). 13:00 → AM 5 h tarde; 15:45 → PM a tiempo; 16:10 → PM 10 min tarde.
- Tarde con la tolerancia de siempre (rol → empresa → 5). A la bandeja solo va si pasó de
  **«muy tarde»** (horas, en la Posición o la persona; vacío = nunca va a la bandeja).
- Con varias Posiciones manda la más flexible (libre > opciones > fijo).
- Los días raros se calculan al leer; la tabla `horario_revisiones` guarda la decisión.
- Pago: a quien no es Fijo se le restan las horas de más (máximos) hasta aprobarlas y se
  le suman las de fuera de su horario solo si se aprueban (Bien o Tarde).
- Migración: `supabase/migrations/20261129023603_tipos_de_horario.sql` (aplicada en Kash con OK del dueño).
