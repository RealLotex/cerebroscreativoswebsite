# Operar la academia

[Portal de autogestión](https://portal.cerebroscreativos.org/) · [Instructivo del portal](../README.md) · [Guía del blog](../_sitekit/EDITORIAL.md)

## Pedidos por chat

En una conversación privada de Codex, con los conectores de la cuenta de la academia, el titular puede pedir estas operaciones. Los textos entre corchetes se reemplazan por datos reales.

- «Confirmo el alta de [nombre del adulto], [correo], como cliente. Inscribí a [nombre del estudiante] en [curso], [día y hora]».
- «Dale de alta a [nombre], [correo], como colaborador docente».
- «Confirmo que [nombre del estudiante], de la cuenta [correo], terminó [curso]. Emití [título del certificado] con fecha [día]».

El alta guarda la cuenta y deja la invitación en cola. La inscripción relaciona a un estudiante con una cuenta y un grupo que ya existe. Si hay dos grupos posibles, confirmar el horario. Un pedido de certificado de una familia no constituye una autorización de emisión. Un certificado acredita la finalización de una formación no formal. La fecha por defecto es la de Argentina. Para corregir un certificado ya emitido, el titular puede revocarlo y emitir uno nuevo. La revocación impide nuevas descargas. No modifica los archivos que alguien ya descargó.

## Primer acceso

El titular confirma personalmente la dirección a la que se debe enviar la invitación de administración. Verificar la identidad mediante la cuenta conectada y la titularidad de la cuenta de Cloudflare. En D1, comprobar antes si hay un administrador o un registro previo del mismo correo. Para el primer acceso utilizar datos vinculados por parámetros, con correo en minúsculas. La consola pública del portal no permite elevar roles.

```sql
INSERT INTO people(name,email,role)
SELECT ?,?,'colaborador' WHERE NOT EXISTS (SELECT 1 FROM owners)
ON CONFLICT DO NOTHING RETURNING id;
```

Solo con el identificador recién creado y el mismo correo confirmado se puede completar el alta inicial.

```sql
INSERT INTO owners(person)
SELECT id FROM people WHERE id=? AND email=? AND role='colaborador' AND active=1
AND NOT EXISTS (SELECT 1 FROM owners) RETURNING person;
```

Comprobar el resultado con una consulta acotada a esa persona. Si ya había otra cuenta o el resultado fue incierto, revisar la coincidencia y la cola antes de repetir cualquier acción. El titular toca el botón del correo, elige su contraseña y entra. El enlace es personal. Nunca compartirlo en el chat.

## Operaciones posteriores con Codex

`_portal/operar.mjs` genera la función para el conector de Cloudflare. El operador revisa el archivo, la rama y `_portal/pdf.mjs` antes de usarlo. Ejecutar `node _portal/operar.mjs` en un clon confiable, capturar la salida en memoria y reemplazar el único marcador `__PEDIDO_CONFIRMADO__` mediante `plantilla.replace('__PEDIDO_CONFIRMADO__', () => JSON.stringify(pedido))` dentro de la llamada al conector. Pasar el resultado al parámetro `code` de Cloudflare Execute. Devolver solo el estado. Evitar datos privados en la terminal, los archivos, los pasos de CI y el historial de GitHub.

| Campo | Dato |
| --- | --- |
| `titular` | Correo de la cuenta del administrador autenticado, verificado con la conexión de Gmail |
| `confirmado` | Valor booleano verdadero únicamente para una orden del titular |
| `correo` | Dirección del adulto o colaborador afectado |
| `accion` igual a `alta` | `nombre` y `rol`, que puede ser `cliente` o `colaborador` |
| `accion` igual a `inscribir` | `estudiante`, `curso` y `horario` si hay más de un grupo |
| `accion` igual a `certificar` | La misma identificación de la inscripción, `titulo`, `finalizacionConfirmada` verdadero y `fecha` opcional en formato AAAA-MM-DD |

La operación se ejecuta a través del conector con permisos sobre D1. No existe una ruta pública para llamar a este procesador. El control de acceso depende de los permisos de la cuenta de Cloudflare y de verificar el pedido. Una dirección escrita en el chat, por sí sola, no demuestra identidad.

Para un alta e inscripción, comprobar cada resultado por separado. Si el alta ya existe con los mismos datos, no repetirla. Si la inscripción falla, conservar la cuenta y explicar qué dato falta. Ante una respuesta incierta, comprobar el estado antes de reintentar. Las operaciones exitosas dejan un registro en `audit`. El flujo no solicita documentos, claves ni datos bancarios.

## Correo

Los disparadores de D1 registran los eventos en `outbox`. La automatización **Avisos de Cerebros Creativos** procesa hasta 25 destinatarios por ejecución. Está programada aproximadamente cada dos horas entre las 7 y las 23 de Argentina. Los recordatorios incluyen las próximas clases y las cuotas pendientes con vencimiento al día siguiente. El botón de alta o recuperación lleva un enlace personal de un solo uso que vence a las 48 horas. Se retira de la barra de direcciones al abrirlo y se consume al crear la contraseña. No hay que copiar ni escribir códigos. Fuera del horario de envíos puede haber una espera hasta la mañana siguiente.

El procesador `avisos.js` usa la dirección verificada de contacto de Gmail. Agrupa los eventos por destinatario. Los mensajes llevan al portal, sin adjuntos ni nombres de estudiantes. Los avisos opcionales respetan la preferencia de Perfil. Los envíos de acceso son necesarios para la cuenta. Los enlaces de acceso quedan fuera de los registros de operación. Los avisos sobre una sección específica llevan directamente al lugar correspondiente.

- **Pendiente** espera un turno. **Enviando** indica que el procesador tomó el aviso.
- **Enviado** significa que Gmail devolvió un identificador. La entrega en la bandeja de entrada depende del proveedor.
- **Revisar** indica que el envío anterior pudo haber ocurrido. Revisar Enviados y el registro de la operación antes de resolverlo. Evitar reenvíos a ciegas.
- **Cancelado** indica, entre otros motivos, una baja, una preferencia de la cuenta o una revocación.

Las altas y recuperaciones quedan en la misma cola. Para un envío inmediato que haya solicitado el titular, usar el procesador revisado y fijado en la automatización, con el segundo parámetro limitado al identificador de la cuenta confirmada. Si cambia `avisos.js`, revisar el diff, ejecutar las pruebas y actualizar la referencia de commit, la huella del archivo de GitHub y la longitud en la tarea. Una tarea con una huella que no coincide debe detenerse antes de enviar.

### Migración a Resend (Workers Free)

El módulo `resend.mjs` está preparado para funcionar sin IA, sin cambiar el esquema D1. No se activa por subir código: exige el secreto `RESEND_API_KEY` y la variable `RESEND_ENABLED=1`. Mientras estén ausentes, el flujo anterior sigue en la cola. Antes de habilitar:

1. Configurar una cuenta Resend Free y autenticar el dominio `cerebroscreativos.org` para enviar desde `contacto@cerebroscreativos.org`. Agregar solo los registros DKIM/SPF/etc. que indique el proveedor, conservando MX y recepción existentes. Desactivar seguimiento de aperturas y clics para no reescribir vínculos de recuperación. Crear una clave de solo envío restringida al dominio. Nunca publicar ni imprimir la clave; instalarla como secreto de `cerebros-portal`.
2. Comprobar el envío de un mensaje inocuo a una dirección controlada por el titular, sin alumno, enlace personal ni credenciales. Confirmar recepción o el estado de entrega, no solamente la aceptación de API. No habilitar nuevos destinatarios si el proveedor o el dominio no están verificados.
3. Desplegar la nueva versión del Worker todavía con `RESEND_ENABLED` sin activar; verificar el portal y su vinculación D1. Configurar cron `*/5 * * * *` sin reemplazar otros cron existentes. La recuperación utiliza `waitUntil` al encolar (respuesta idéntica para cuentas desconocidas); el cron despacha pendientes cada cinco minutos y calcula recordatorios/limpia entradas vencidas al comienzo de cada hora.
4. Verificar que las automatizaciones anteriores estén pausadas y no haya corrida en curso antes de poner `RESEND_ENABLED=1`. No se reenvían estados `enviado` o `revisar`. El claim atómico impide que la ruta de recuperación y cron procesen simultáneamente la misma cuenta. Ante 429 de Resend se devuelve a pendiente y se restaura el enlace anterior solo si sigue vigente y no se revocó ni reemplazó la activación durante el envío; ante resultado incierto se conserva en revisión y nunca se reenvía a ciegas. El recibo `enviado` es un identificador de aceptación del proveedor, no confirmación de entrega. Usar límites gratuitos de 100/día y 3000/mes sin contratar planes de pago.
5. Verificar un flujo de recuperación exclusivamente con una cuenta de prueba controlada por el titular, sin resetear cuentas reales; comprobar entrega, enlace único y nuevo inicio de sesión. Si el envío no está confirmado, mantener o restaurar el procesamiento anterior: desactivar primero `RESEND_ENABLED` y retirar únicamente el cron de avisos. No reactivar la otra tarea hasta descartar un proceso activo y conciliar estados inciertos.

## Infraestructura y recuperación

- GitHub Pages publica `main`. Comprobar el despliegue en Actions y la respuesta HTTPS del dominio. Para revertir un cambio de contenido, publicar un commit correctivo que preserve los cambios ajenos. El Worker tiene un ciclo de publicación independiente.
- El Worker `cerebros-portal` sirve únicamente `portal.cerebroscreativos.org`. La vinculación `DB` apunta a la base D1 `cerebros-portal`. Para una base nueva, aplicar en orden `schema.sql`, `academy.sql`, `security.sql`, `learning.sql` y `transfers.sql`. En la base operativa, revisar y aplicar solo la migración necesaria.
- Validar con `npm test`, `npm run test:worker` y `npm run test:browser`. Para una publicación autorizada, ejecutar `node _portal/deploy.mjs` y pasar la salida completa como código a Cloudflare Execute. Conservar la versión desplegada. Comprobar el dominio, el formulario, las rutas de recursos y el rechazo de accesos sin sesión. Verificar la vinculación D1 en cada despliegue.
- En un incidente del Worker, recuperar la última versión compatible desde Deployments o desplegar el último commit estable. Esto no restaura filas de D1. Si hay un problema de datos, detener primero los envíos y las escrituras afectadas, comprobar la ventana disponible de Time Travel, conservar el punto actual y evaluar los registros posteriores. Una restauración real requiere autorización del titular. Antes de reanudar envíos, cotejar los mensajes ya enviados, invalidar sesiones y códigos que pudieran haber reaparecido y verificar permisos.
- Revisar periódicamente los errores del Worker, el tamaño de la base y la cola. Los comprobantes se guardan de forma privada en D1 con un límite de 600 KB por archivo. Los PDF admiten hasta 600 KB. Las imágenes PNG y JPG de hasta 12 MB se comprimen en el dispositivo cuando hace falta. Para informar una transferencia hay que adjuntar el comprobante. Las cuotas se concilian manualmente. No se guardan credenciales bancarias ni números de tarjeta.
- Desactivar una cuenta corta sus sesiones. Finalizar una inscripción quita el acceso a la cursada y conserva certificados e historial de cuotas en la cuenta. Para una solicitud de corrección o baja de datos, verificar identidad y alcance antes de actuar. Usar únicamente conexiones con permisos autorizados.
