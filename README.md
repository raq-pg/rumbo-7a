# Rumbo al 7a

App web para planificar y registrar entrenamientos de escalada: bloques, semanas, días y ejercicios, temporizador para suspensiones, esfuerzo por serie, grado de vías y bloques, ejercicios unilaterales y métricas. Cada persona tiene su propio plan y sus registros. Las cuentas nuevas no pueden usarla hasta que quien administra las aprueba.

La web es estática (HTML, CSS y JavaScript sin compilación) y se publica en GitHub Pages. Los datos y las cuentas están en Supabase.

## Puesta en marcha

1. **Crea un proyecto en Supabase.** Elige una región europea si tus usuarios están en Europa.
2. **Crea las tablas.** En SQL Editor, pega y ejecuta en orden los archivos de `supabase/migrations/`.
3. **Conecta la web.** En Project Settings > API Keys, copia la clave publicable (`sb_publishable_…`). Ponla junto a la URL del proyecto en `site/js/config.js`. No uses aquí la clave secreta.
4. **Publica.** Haz público el repositorio (GitHub Pages lo exige en el plan gratuito). En Settings > Pages, elige *GitHub Actions* como origen. Después, lanza el flujo *Probar y publicar* desde Actions o sube un cambio.
5. **Indica la dirección de la web a Supabase.** En Authentication > URL Configuration, pon la dirección de GitHub Pages, con la barra final, como Site URL y también en Redirect URLs.
6. **Decide cómo tratar los correos.** El correo incluido en Supabase solo llega a miembros de tu organización y tiene un límite de 2 por hora. Hay dos opciones:
   - Desactivar *Confirm email* en el proveedor Email de Authentication. Cualquiera puede registrarse con un correo que no es suyo, así que comprueba con cada persona que la solicitud es suya antes de aprobarla. La recuperación de contraseña no funcionará para los demás.
   - Configurar un servidor SMTP propio y dejar la confirmación activada.
7. **Nombra a la primera persona administradora.** Regístrate en la web y ejecuta en SQL Editor `select private.make_admin('tu-correo');`.

Desde ese momento, las solicitudes aparecen en **Cuenta > Accesos**. No se envía ningún aviso por correo.

Los proyectos gratuitos de Supabase se pausan tras unos 7 días con poca actividad. Se reactivan desde su panel. Descarga de vez en cuando una copia desde **Cuenta > Copia de tus datos**.

## Seguridad

- Los permisos los aplica Postgres con Row Level Security, no la web. Sin aprobación no se puede leer ni escribir ningún dato.
- Cada persona solo accede a su plan y a sus sesiones. Quien administra la app ve nombres, correos y estado de acceso, pero no los entrenamientos ajenos. Quien tenga acceso al panel de Supabase sí puede ver toda la base de datos.
- La clave publicable está pensada para estar a la vista. La clave secreta no debe aparecer en este repositorio.

## Desarrollo

```sh
npm start   # http://localhost:8080
npm test    # cálculos, temporizador y copias
```

Los permisos se prueban con `tests/auth_stub.sql`, la migración y `tests/permisos.sql`, en ese orden, sobre un Postgres vacío. El flujo de GitHub Actions lo hace en cada cambio.

| Ruta | Contenido |
| --- | --- |
| `site/js/main.js` | Arranque y decisión de qué pantalla mostrar |
| `site/js/auth.js`, `account.js` | Entrada, solicitud de acceso, cuenta y aprobaciones |
| `site/js/app.js` | Entrenar, plan, historial, métricas y temporizador |
| `site/js/logic.js` | Cálculos sin interfaz |
| `site/js/store.js` | Lectura y escritura en Supabase |
| `supabase/migrations/` | Tablas y permisos |

`site/vendor/` contiene supabase-js 2.120.0 sin modificar (licencia MIT).
