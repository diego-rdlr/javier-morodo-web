// Envío de formularios de HubSpot (Forms API v3, sin autenticación) desde el navegador.
// El dominio javiermorodo.com está registrado en HubSpot (Seguimiento > Dominios de sitio
// adicionales); sin eso, HubSpot responde 200 pero manda el envío a Spam.
const PORTAL = '51345487';

type ErrorHubspot = { errorType?: string; message?: string };

function enviar(formGuid: string, campos: Record<string, string>) {
  const hutk = document.cookie.match(/(?:^|; )hubspotutk=([^;]+)/)?.[1];
  return fetch(`https://api.hsforms.com/submissions/v3/integration/submit/${PORTAL}/${formGuid}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: Object.entries(campos)
        .filter(([, valor]) => valor.trim() !== '')
        .map(([name, valor]) => ({ objectTypeId: '0-1', name, value: valor.trim() })),
      context: { pageUri: location.href, pageName: document.title, ...(hutk ? { hutk } : {}) },
    }),
  });
}

/**
 * Campos que HubSpot rechazó solo por no estar en el formulario (FIELD_NOT_IN_FORM_DEFINITION).
 * El mensaje trae el nombre así: "Error in 'fields.phone'. ...".
 */
export function camposFueraDelFormulario(errores: ErrorHubspot[]): string[] | null {
  if (!errores.length || errores.some((e) => e.errorType !== 'FIELD_NOT_IN_FORM_DEFINITION')) return null;
  const nombres = errores.map((e) => e.message?.match(/fields\.([\w-]+)/)?.[1]);
  return nombres.every(Boolean) ? (nombres as string[]) : null;
}

export async function enviarFormularioHubspot(formGuid: string, campos: Record<string, string>) {
  let respuesta = await enviar(formGuid, campos);
  let detalle = respuesta.ok ? '' : await respuesta.text().catch(() => '');

  // Si la web pide un campo que el formulario de HubSpot aún no tiene, reintenta sin él:
  // mejor que el mensaje llegue sin ese dato a que se pierda.
  if (!respuesta.ok) {
    let errores: ErrorHubspot[] = [];
    try {
      errores = JSON.parse(detalle).errors ?? [];
    } catch {}
    const sobrantes = camposFueraDelFormulario(errores);
    if (sobrantes) {
      console.warn(`HubSpot: el formulario no tiene ${sobrantes.join(', ')}; se reenvía sin esos campos.`);
      const resto = Object.fromEntries(Object.entries(campos).filter(([k]) => !sobrantes.includes(k)));
      respuesta = await enviar(formGuid, resto);
      detalle = respuesta.ok ? '' : await respuesta.text().catch(() => '');
    }
  }

  if (!respuesta.ok) {
    // HubSpot explica el rechazo en `errors` (campo faltante, correo bloqueado, consentimiento, etc.)
    throw new Error(`HubSpot respondió ${respuesta.status}: ${detalle}`);
  }
}
