// Panel de Tato (RF-12): revisar, corregir y exportar. Se entra con un link de un solo
// uso que manda el bot cuando Tato le escribe "panel"; el link abre una sesión de 12 horas.
// El link se gasta recién con el botón "Entrar" (POST): así no lo gasta ningún programa
// que abra links por su cuenta para armar una vista previa.

import type { Env } from "./env";
import { csvDeItems } from "./exportar";
import { aUtc, fechaLocal, formatear, horaLocal, validarFecha } from "./fechas";
import type { Ambito, Item, TipoItem } from "./items";
import { enviarMensaje } from "./telegram";

const MINUTO = 60_000;
const VIDA_DEL_LINK = 15 * MINUTO;
const VIDA_DE_LA_SESION = 12 * 60 * MINUTO;
const COOKIE = "sesion_panel";

const TIPOS: TipoItem[] = ["evento", "recordatorio", "pendiente", "nota"];
const AMBITOS: Ambito[] = ["concejo", "taller", "personal", "sin_definir"];
const ESTADOS: Item["estado"][] = ["abierto", "hecho", "borrado"];

function tokenAleatorio(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Le manda a Tato un link de un solo uso para entrar al panel. */
export async function mandarLinkDelPanel(env: Env, telegramUserId: number, origen: string, ahora: Date): Promise<void> {
  const token = tokenAleatorio();
  await env.DB.prepare("INSERT INTO panel_tokens (token, tipo, vence_en) VALUES (?, 'link', ?)")
    .bind(token, new Date(ahora.getTime() + VIDA_DEL_LINK).toISOString())
    .run();
  await enviarMensaje(env, telegramUserId, `Panel (vale 15 minutos y un solo uso):\n${origen}/panel/entrar?t=${token}`, undefined, {
    sinVistaPrevia: true,
  });
}

export async function manejarPanel(request: Request, env: Env, ahora = new Date()): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/panel/entrar" && request.method === "GET") {
    const token = esc(url.searchParams.get("t") ?? "");
    return pagina(
      "Asistente · panel",
      `<form method="post" action="/panel/entrar"><input type="hidden" name="t" value="${token}"><button type="submit">Entrar</button></form>`,
    );
  }
  if (url.pathname === "/panel/entrar" && request.method === "POST") {
    return entrar(env, String((await request.formData()).get("t") ?? ""), ahora);
  }
  if (!(await sesionValida(env.DB, request, ahora))) {
    return pagina("Sin acceso", `<p>El link venció o ya se usó. Escribile <b>panel</b> al bot para pedir otro.</p>`, 401);
  }

  if (url.pathname === "/panel" && request.method === "GET") return lista(env, url.searchParams.get("ver") === "todos");
  if (url.pathname === "/panel/items.csv") {
    return new Response(await csvDeItems(env.DB), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="asistente-${fechaLocal(ahora)}.csv"`,
      },
    });
  }
  const id = /^\/panel\/item\/(\d+)$/.exec(url.pathname)?.[1];
  if (id && request.method === "GET") return formulario(env, Number(id));
  if (id && request.method === "POST") return guardar(env, Number(id), await request.formData(), ahora);
  return pagina("No encontrado", "<p>No existe esa página.</p>", 404);
}

async function entrar(env: Env, token: string, ahora: Date): Promise<Response> {
  const link = await env.DB.prepare(
    "UPDATE panel_tokens SET usado = 1 WHERE token = ? AND tipo = 'link' AND usado = 0 AND vence_en > ? RETURNING token",
  )
    .bind(token, ahora.toISOString())
    .first();
  if (!link) return pagina("Sin acceso", `<p>El link venció o ya se usó. Escribile <b>panel</b> al bot para pedir otro.</p>`, 403);

  const sesion = tokenAleatorio();
  await env.DB.prepare("INSERT INTO panel_tokens (token, tipo, vence_en) VALUES (?, 'sesion', ?)")
    .bind(sesion, new Date(ahora.getTime() + VIDA_DE_LA_SESION).toISOString())
    .run();
  return new Response(null, {
    status: 303,
    headers: {
      // Redirige para sacar el token de la barra de direcciones y del historial.
      location: "/panel",
      "set-cookie": `${COOKIE}=${sesion}; Path=/panel; HttpOnly; Secure; SameSite=Strict; Max-Age=${VIDA_DE_LA_SESION / 1000}`,
    },
  });
}

async function sesionValida(db: D1Database, request: Request, ahora: Date): Promise<boolean> {
  const cookie = request.headers.get("cookie") ?? "";
  const sesion = cookie.split(";").map((c) => c.trim().split("=")).find(([nombre]) => nombre === COOKIE)?.[1];
  if (!sesion) return false;
  const fila = await db
    .prepare("SELECT 1 FROM panel_tokens WHERE token = ? AND tipo = 'sesion' AND vence_en > ?")
    .bind(sesion, ahora.toISOString())
    .first();
  return fila !== null;
}

// --- Páginas ---

function esc(texto: unknown): string {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function pagina(titulo: string, cuerpo: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<style>
  body { font: 15px/1.4 system-ui, sans-serif; margin: 0 auto; padding: 16px; max-width: 960px; color: #222; background: #fff; }
  a { color: #0b57d0; }
  nav { display: flex; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
  .tabla { overflow-x: auto; }
  .apagado { color: #888; }
  label { display: block; margin: 12px 0 4px; font-weight: 600; }
  input, select, textarea { font: inherit; padding: 6px; width: 100%; max-width: 420px; box-sizing: border-box; }
  button { font: inherit; padding: 8px 16px; margin-top: 16px; }
  .aviso { background: #fff4e5; padding: 8px 12px; border-radius: 6px; }
  @media (prefers-color-scheme: dark) {
    body { color: #e6e6e6; background: #161616; } a { color: #8ab4f8; }
    th, td { border-color: #333; } .aviso { background: #3a2c12; }
  }
</style></head>
<body><h1>${esc(titulo)}</h1>${cuerpo}</body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

function fechaDeItem(i: Pick<Item, "fecha_hora" | "tiene_hora">): string {
  return i.fecha_hora ? formatear(new Date(i.fecha_hora), i.tiene_hora === 1) : "";
}

async function lista(env: Env, todos: boolean): Promise<Response> {
  const { results: items } = await env.DB.prepare(
    `SELECT * FROM items ${todos ? "" : "WHERE estado = 'abierto'"} ORDER BY fecha_hora IS NULL, fecha_hora, id LIMIT 500`,
  ).all<Item>();
  const { results: problemas } = await env.DB.prepare(
    `SELECT id, recibida_en, estado, COALESCE(texto, transcripcion, '(audio sin transcribir)') AS contenido
     FROM capturas WHERE estado IN ('error', 'pendiente', 'procesando') ORDER BY recibida_en DESC LIMIT 50`,
  ).all<{ id: number; recibida_en: string; estado: string; contenido: string }>();

  const filas = items
    .map(
      (i) => `<tr class="${i.estado === "abierto" ? "" : "apagado"}">
        <td>${esc(fechaDeItem(i))}</td><td>${esc(i.texto)}</td><td>${esc(i.tipo)}</td>
        <td>${esc(i.ambito)}</td><td>${esc(i.estado)}</td><td><a href="/panel/item/${i.id}">editar</a></td></tr>`,
    )
    .join("");
  const seccionProblemas = problemas.length
    ? `<div class="aviso"><b>Mensajes sin procesar:</b><ul>${problemas
        .map((p) => `<li>${esc(formatear(new Date(p.recibida_en)))} · ${esc(p.estado)} · ${esc(p.contenido)}</li>`)
        .join("")}</ul></div>`
    : "";

  return pagina(
    "Asistente · panel",
    `<nav><a href="/panel">Abiertos</a><a href="/panel?ver=todos">Todos</a><a href="/panel/items.csv">Exportar CSV</a></nav>
    ${seccionProblemas}
    <div class="tabla"><table><thead><tr><th>Fecha</th><th>Texto</th><th>Tipo</th><th>Ámbito</th><th>Estado</th><th></th></tr></thead>
    <tbody>${filas || `<tr><td colspan="6">No hay ítems.</td></tr>`}</tbody></table></div>`,
  );
}

function opciones(valores: string[], elegido: string): string {
  return valores.map((v) => `<option${v === elegido ? " selected" : ""}>${esc(v)}</option>`).join("");
}

async function formulario(env: Env, id: number, error?: string): Promise<Response> {
  const item = await env.DB.prepare(
    `SELECT items.*, COALESCE(capturas.texto, capturas.transcripcion) AS original
     FROM items JOIN capturas ON capturas.id = items.captura_id WHERE items.id = ?`,
  )
    .bind(id)
    .first<Item & { original: string | null }>();
  if (!item) return pagina("No encontrado", "<p>Ese ítem no existe.</p>", 404);
  const fecha = item.fecha_hora ? fechaLocal(new Date(item.fecha_hora)) : "";
  const hora = item.fecha_hora && item.tiene_hora === 1 ? horaLocal(new Date(item.fecha_hora)) : "";

  return pagina(
    `Ítem ${item.id}`,
    `<nav><a href="/panel">← Volver</a></nav>
    ${error ? `<p class="aviso">${esc(error)}</p>` : ""}
    <p class="apagado">Mensaje original: ${esc(item.original ?? "(sin texto)")}</p>
    <form method="post">
      <label for="texto">Texto</label><textarea id="texto" name="texto" rows="3" required>${esc(item.texto)}</textarea>
      <label for="tipo">Tipo</label><select id="tipo" name="tipo">${opciones(TIPOS, item.tipo)}</select>
      <label for="ambito">Ámbito</label><select id="ambito" name="ambito">${opciones(AMBITOS, item.ambito)}</select>
      <label for="estado">Estado</label><select id="estado" name="estado">${opciones(ESTADOS, item.estado)}</select>
      <label for="fecha">Fecha</label><input id="fecha" name="fecha" type="date" value="${esc(fecha)}">
      <label for="hora">Hora</label><input id="hora" name="hora" type="time" value="${esc(hora)}">
      <button type="submit">Guardar</button>
    </form>`,
    error ? 400 : 200,
  );
}

async function guardar(env: Env, id: number, datos: FormData, ahora: Date): Promise<Response> {
  const actual = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Item>();
  if (!actual) return pagina("No encontrado", "<p>Ese ítem no existe.</p>", 404);

  const campo = (nombre: string) => String(datos.get(nombre) ?? "").trim();
  const texto = campo("texto");
  const tipo = campo("tipo") as TipoItem;
  const ambito = campo("ambito") as Ambito;
  const estado = campo("estado") as Item["estado"];
  const fecha = campo("fecha");
  const hora = campo("hora");

  if (!texto) return formulario(env, id, "El texto no puede quedar vacío.");
  if (!TIPOS.includes(tipo) || !AMBITOS.includes(ambito) || !ESTADOS.includes(estado)) return formulario(env, id, "Valor inválido.");
  if (hora && !fecha) return formulario(env, id, "Si tiene hora, tiene que tener fecha.");
  // Tato puede cargar fechas pasadas para corregir el historial: solo se rechaza lo inválido.
  if (fecha && validarFecha(new Date(0), fecha, hora || undefined) === "invalida") return formulario(env, id, "Fecha u hora inválida.");

  const fechaHora = fecha ? aUtc(fecha, hora || "00:00").toISOString() : null;
  const tieneHora = fecha && hora ? 1 : 0;
  const cambioFecha = fechaHora !== actual.fecha_hora || tieneHora !== actual.tiene_hora;
  const ahoraIso = ahora.toISOString();
  const cerradoEn = estado === "abierto" ? null : actual.estado === estado ? actual.cerrado_en : ahoraIso;

  await env.DB.prepare(
    `UPDATE items SET texto = ?, tipo = ?, ambito = ?, estado = ?, fecha_hora = ?, tiene_hora = ?,
     aviso_enviado_en = ?, cerrado_en = ?, actualizado_en = ? WHERE id = ?`,
  )
    .bind(texto, tipo, ambito, estado, fechaHora, tieneHora, cambioFecha ? null : actual.aviso_enviado_en, cerradoEn, ahoraIso, id)
    .run();
  return new Response(null, { status: 303, headers: { location: "/panel" } });
}
