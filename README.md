# Cerebros Creativos

[Web](https://cerebroscreativos.org/) · [Cursos](https://cerebroscreativos.org/cursos/) · [Blog](https://cerebroscreativos.org/blog/) · [Aula](https://cerebroscreativos.org/aula/) · [Portal](https://portal.cerebroscreativos.org/)

La web pública se genera en HTML y se sirve con GitHub Pages desde la raíz de `main`. Cloudflare administra el dominio. El portal es un Worker independiente con una base privada D1. El despliegue del portal no depende de los cambios editoriales.

## Cómo empezar

1. En el primer correo, tocá **Crear mi contraseña**. Escribí una frase de 12 caracteres o más y tocá **Guardar y entrar**. Las próximas veces entrá por **Acceder**. Si olvidaste la contraseña, pedí un enlace nuevo desde ahí.
2. En **Personas**, el titular da de alta al adulto responsable o a la persona que va a dar clases. Si el grupo ya existe, podés hacer el alta y la inscripción en un solo paso. Un adulto puede gestionar varios estudiantes. Todos los colaboradores empiezan sin privilegios de administración.
3. En **Inscripciones**, creá el grupo con su curso, horario, docente y enlaces. Después elegí al titular de la familia, indicá el nombre con el que saldrá el certificado e inscribí al estudiante.
4. En **Clases**, el docente puede agendar encuentros individuales o una serie semanal, suspender fechas y tomar asistencia. La agenda descargable guarda los inicios de clase en el calendario del dispositivo. Si cambia el horario hay que volver a importarla.
5. Usá **Materiales** para publicar lecturas, grabaciones, avisos y prácticas. El estudiante retoma lo pendiente desde Inicio. En **Tareas** se entregan respuestas y enlaces. El docente puede aprobar o pedir una corrección.
6. En **Cuotas → Datos para transferir**, guardá el alias, CBU o CVU, el titular y el banco o billetera. Usá tu contraseña del portal para confirmar. Al crear una cuota, indicá importe en pesos, concepto y vencimiento. La familia hace la transferencia y adjunta el comprobante. La academia verifica el ingreso antes de marcar la cuota como pagada.
7. En **Solicitudes**, la familia puede avisar una ausencia, pedir una recuperación, consultar o solicitar un certificado. Solo el titular puede emitirlo. El PDF queda disponible en **Certificados** dentro de la cuenta de esa familia.
8. En **Perfil** se puede cambiar la contraseña, el teléfono y la recepción de avisos de actividad. El cambio de contraseña cierra las sesiones abiertas.

Para gestionar altas, inscripciones y certificados desde el chat, consultá [Operaciones de la academia](_portal/OPERACIONES.md). Los requisitos de acceso y la recuperación del servicio están en la misma guía.

## Publicaciones

La automatización de Codex Cloud sigue la [guía editorial](_sitekit/EDITORIAL.md). Cada nota tiene un archivo en `_sitekit/notas/`. Los archivos `posteo.jpg` y `posteo.txt` quedan al lado de la nota para que el equipo pueda compartirlos. El RSS está en [blog/feed.xml](https://cerebroscreativos.org/blog/feed.xml).

Los programas provienen de `data/trayectos.json` y `_sitekit/cursos.json`. Las plantillas y los textos institucionales están en `_sitekit/`. Después de editar, ejecutar `npm run build` y revisar los cambios generados antes de publicar.

## Validación local

Usar Node 24, npm y Chromium en un clon de trabajo. El portal de producción usa las APIs nativas de Cloudflare. Las dependencias de Miniflare están aisladas en `_portal/checks` y solo intervienen en las pruebas.

```sh
npm test
npm ci --prefix _portal/checks --ignore-scripts
npm run test:worker
npm run test:browser
npm run build
```

Para revisar la web pública, iniciar `python3 -m http.server 8333 --bind 127.0.0.1` desde la raíz y correr `npm run visual` en otra terminal. Se puede definir `CHROMIUM_PATH`. El verificador usa el Chromium del sistema o el instalado con Playwright. Las pruebas de permisos, aula, panel, PDFs y correos trabajan en bases efímeras sin entregar mensajes.

## Privacidad

Este repositorio es público. Los datos de alumnos y docentes, credenciales, documentos, comprobantes, invitaciones e historiales privados quedan fuera del repositorio, de Issues, de los registros de CI y del sitio estático. Las capturas de pruebas se hacen con datos sintéticos.
