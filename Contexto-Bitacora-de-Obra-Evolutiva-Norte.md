# Contexto: Bitácora de Obra — Evolutiva Norte

> **Para el próximo chat:** este archivo resume todo lo hecho hasta ahora en la app **Bitácora y Avance de Obra** de Evolutiva Norte (reporte fotográfico de avance de obras en Yerba Buena, Tafí Viejo y Centro de Tucumán). Usalo como punto de partida: el código está en el repositorio indicado abajo.

### Reglas para seguir trabajando
- Respondé en español rioplatense.
- La app es **sin login**: siempre carga la misma persona y el autor queda fijo en "Ernesto". No hay estados del avance.
- Lo primero es el celular en obra:
  - Botones grandes, de 44 px o más.
  - Tiene que funcionar con 4G floja y con cortes de señal.
- No agregar secciones que no se pidan, y no mezclar esta app con otras.
- Cambios de base de datos:
  - Hacerlos como migración nueva en `supabase/migrations/`.
  - Que sean compatibles con la versión publicada de la app.
- Desplegar con push a la rama; Netlify publica solo.

- **Repositorio:** `ernestonegro/avance-de-obra`, rama `claude/modest-davinci-clhdat`
- **App publicada:** https://precious-peony-da6c45.netlify.app (Netlify)
- **Base de datos y fotos:** Supabase, proyecto `evwoxjmpbrvcfadnzitr`, bucket `fotos-avance`

---

## Stack

- React 19 + Vite 8 + Tailwind CSS 4 + íconos Lucide, como app instalable (PWA con `vite-plugin-pwa`).
- Supabase:
  - Postgres con seguridad por filas (RLS).
  - Funciones RPC `security definer`.
  - Storage público para las fotos.
- Netlify:
  - Hosting.
  - Funciones `netlify/functions/*`: notificaciones push y borrado de avances, con la clave de servidor `SUPABASE_SERVICE_ROLE_KEY`.
- Sin login: la app usa la clave pública (anon) de Supabase.

---

## Cronología

### 1. Pedido inicial
Módulo "Bitácora y Avance de Obra", pensado primero para el celular:
- Formulario de carga rápida con compresión de fotos en el celular (1920 px, unos 400 KB, más una miniatura de 480 px).
- Feed cronológico con filtros y visor de fotos a pantalla completa.
- Reporte para el cliente, imprimible a PDF y con enlace público de sólo lectura.
- Esquema SQL con RLS.
- Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.

### 2. Sin login
La app funciona sin usuarios. La base sólo permite leer y crear; los cambios delicados pasan por funciones RPC.

### 3. Revisión de errores
Se corrigieron, entre otros:
- Claves `sb_publishable_` mandadas como JWT.
- Un doble toque cancelaba la subida.
- Fotos en blanco al imprimir.
- Un bucle infinito de reintentos en el feed.
- Scroll horizontal en el celular.
- Fechas desbordadas en iPhone.

### 4. Conexión con Supabase
Se cargaron la URL y la clave del proyecto, y se aplicó el SQL.

### 5. Diseño para computadora
- Barra lateral oscura e indicadores de la obra.
- Línea de tiempo y visor de fotos con panel lateral.
- Formulario en dos columnas.

### 6. Obras
Opción para **editar** el nombre, la dirección y el cliente de una obra, en lugar de borrarla.

### 7. Cartel de Netlify
El cartel "Powered by Netlify" se desactiva en Netlify → Project configuration → General.

### 8. Sin límite de fotos
Se quitó el máximo de 12 fotos por avance (migración `20261119000000_sin_limite_fotos.sql`).

### 9. Notificaciones push
- Llegan al celular de todo el equipo cuando se carga un avance (Web Push con claves VAPID guardadas en `config_push`).
- Se configuró `SUPABASE_SERVICE_ROLE_KEY` en Netlify. Hubo un deploy bloqueado por el escaneo de secretos, porque primero se había pegado la clave pública en lugar de la de servidor.

### 10. Enlaces en vivo para clientes
- Quedan activos hasta tocar **Finalizar enlace** y muestran el día a día de la obra (migración `20261121000000_enlaces_en_vivo.sql`).
- Se comprobó en Supabase que la migración quedó aplicada.

### 11. Borrar avances
- Botón **Borrar**, con confirmación, en cada registro.
- Lo hace una función de Netlify, que borra el registro y también sus fotos en Storage.

### 12. Carpetas por día (parte diario)
- La Bitácora muestra **una carpeta por día y obra**, con las fotos de portada, la cantidad de registros y fotos, y las etapas.
- Cada carpeta abre el **parte diario** (`/dia/AAAA-MM-DD?obra=…`):
  - Resumen de "Qué se hizo".
  - Todas las fotos del día juntas.
  - Los registros en orden de hora.
  - Botones Día anterior / Día siguiente.
  - Imprimir / PDF.

### 13. Sin estados
Se quitaron "Avance normal", "Requiere material", "Demora / imprevisto" y "Listo para inspección" del formulario, los filtros, las tarjetas, el reporte y las notificaciones.

### 14. Sin "Quién registra"
- Siempre carga la misma persona, así que el nombre queda fijo en "Ernesto".
- Se quitó el nombre de las tarjetas, el parte diario, el visor, el reporte y los avisos.

### 15. Barra inferior en iPhone
- **Problema:** la barra Bitácora / + / Reportes quedaba flotando a mitad de pantalla.
- **Solución:** la pantalla del celular ahora es una columna de alto fijo: encabezado, contenido con scroll propio y barra al pie, sin `position: fixed`.

### 16. Consultas de almacenamiento
- Las fotos ya se guardaban en Supabase; Netlify sólo publica la app.
- Uso al momento de la consulta: 115 fotos, unos 47 MB. Más tarde, al revisar el almacenamiento completo: 292 archivos (fotos y miniaturas), 62 MB.
- El plan gratis de Supabase da 1 GB.
- Mudarse a Cloudflare era posible, pero había que pasar las funciones de Netlify. Se recomendó quedarse en Netlify.

### 17. Carga confiable con 4G débil
Problemas detectados antes de editar:
1. Si la app se cerraba a mitad de la subida, se perdía todo.
2. Las fotos se comprimían recién al tocar "Registrar", y los originales de varios MB quedaban en memoria.
3. Una subida trabada esperaba hasta 2 minutos antes de reintentar.
4. El avance quedaba fechado cuando terminaba la subida: en la base había **3 avances en un día distinto al de sus fotos**.
5. No se distinguía "sin señal" de "subiendo".
6. Si la pantalla se bloqueaba, la subida se frenaba.

Mejoras aplicadas:
- **Borrador en el celular (IndexedDB):** guarda los campos, las fotos ya comprimidas y cuáles ya subieron. Al volver aparece "Tenés un avance a medio enviar" y sigue sin repetir lo subido.
- **Compresión en segundo plano** apenas se eligen las fotos. La vista previa pasa a la miniatura para liberar memoria.
- **Subida trabada:** si pasa 30 s sin progreso, se corta y se reintenta. Cada foto muestra el estado "Esperando señal".
- **Pantalla encendida** mientras sube (Wake Lock).
- **Fecha del parte:** botones Hoy / Ayer y un calendario de hasta 60 días atrás.
  - La app sugiere la fecha según el EXIF de las fotos.
  - La migración `20261217000000_fecha_del_parte.sql`, ya aplicada en Supabase, agrega `p_registrado_en` a `crear_avance`.
- Al terminar, un botón lleva directo a **Ver el parte del día**.

Se verificó con una prueba de punta a punta en un iPhone simulado:
- Corte de señal, app cerrada a mitad de la subida y subida trabada a propósito.
- La carga se reanudó sola.
- No se repitió ninguna subida.
- La fecha quedó en "Ayer", como se había elegido.

---

## Migraciones de Supabase (en orden)

| Archivo | Qué hace | Estado |
|---|---|---|
| `20261117000000_bitacora_avance_obra.sql` | Esquema base: tablas, RLS, `crear_avance`, reporte público, bucket | Aplicada |
| `20261118000000_editar_obras.sql` | Permite editar nombre, dirección y cliente de la obra | Aplicada |
| `20261119000000_sin_limite_fotos.sql` | Quita el tope de 12 fotos | Aplicada |
| `20261120000000_notificaciones_push.sql` | Suscripciones push, claves VAPID, `notificado_en` | Aplicada |
| `20261121000000_enlaces_en_vivo.sql` | Enlaces de cliente sin fecha de fin | Aplicada |
| `20261217000000_fecha_del_parte.sql` | `crear_avance` acepta la fecha del parte | Aplicada |

## Configuración en Netlify

- `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` están en `netlify.toml`.
- `SUPABASE_SERVICE_ROLE_KEY` está como variable secreta en Netlify; la usan las funciones.
- Después de cambiar una variable hay que volver a desplegar.

## Qué verificar tras cada despliegue

1. Cerrá la app del todo y volvé a abrirla para que cargue la versión nueva.
2. Cargá un avance con fotos: tienen que pasar por "Preparando…", subir y terminar en "Avance registrado".
3. Con modo avión a mitad de la subida, las fotos tienen que mostrar "Esperando señal" y seguir solas al volver la señal.
4. Si cerrás la app a mitad de la subida, al abrirla tiene que aparecer el aviso amarillo en la Bitácora y terminar sola.
5. Un avance cargado con "Ayer" tiene que quedar en la carpeta de ayer.
