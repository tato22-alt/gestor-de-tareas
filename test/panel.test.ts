import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mandarLinkDelPanel, manejarPanel } from "../src/panel";
import { items, limpiarBase, MARTES, nuevoItem, simular, TATO } from "./ayuda";

const ORIGEN = "https://asistente.test";
let sim: ReturnType<typeof simular>;

beforeEach(async () => {
  await limpiarBase();
  sim = simular();
});

afterEach(() => vi.restoreAllMocks());

const minutos = (n: number) => new Date(MARTES.getTime() + n * 60_000);

/** Abre el link que mandó el bot y toca "Entrar". */
async function abrirLink(ahora = MARTES) {
  const link = new URL(/https:\S+/.exec(sim.enviados.at(-1)!.text)![0]);
  const pagina = await (await pedir(link.pathname + link.search, {}, ahora)).text();
  expect(pagina).toContain('<form method="post" action="/panel/entrar">');
  return pedir("/panel/entrar", { form: { t: link.searchParams.get("t")! } }, ahora);
}

function pedir(ruta: string, opciones: { cookie?: string; form?: Record<string, string> } = {}, ahora = MARTES) {
  const request = new Request(`${ORIGEN}${ruta}`, {
    method: opciones.form ? "POST" : "GET",
    headers: opciones.cookie ? { cookie: opciones.cookie } : {},
    body: opciones.form ? new URLSearchParams(opciones.form) : undefined,
  });
  return manejarPanel(request, env, ahora);
}

/** Pide el link por Telegram, lo abre y devuelve la cookie de sesión. */
async function entrar(): Promise<string> {
  await mandarLinkDelPanel(env, TATO, ORIGEN, MARTES);
  const respuesta = await abrirLink();
  expect(respuesta.status).toBe(303);
  return respuesta.headers.get("set-cookie")!.split(";")[0]!;
}

describe("Panel de Tato (RF-12)", () => {
  it("el bot manda un link que abre una sesión y redirige al panel", async () => {
    await mandarLinkDelPanel(env, TATO, ORIGEN, MARTES);
    expect(sim.enviados.at(-1)).toMatchObject({
      chat_id: TATO,
      text: expect.stringContaining(`${ORIGEN}/panel/entrar?t=`),
      link_preview_options: { is_disabled: true },
    });

    const respuesta = await abrirLink();
    expect(respuesta.headers.get("location")).toBe("/panel");
    expect(respuesta.headers.get("set-cookie")).toMatch(/^sesion_panel=\w+; Path=\/panel; HttpOnly; Secure; SameSite=Strict/);
  });

  it("un link usado no vuelve a abrir", async () => {
    await mandarLinkDelPanel(env, TATO, ORIGEN, MARTES);
    await abrirLink();
    expect((await abrirLink()).status).toBe(403);
  });

  it("abrir el link sin tocar \"Entrar\" no lo gasta (vistas previas)", async () => {
    await mandarLinkDelPanel(env, TATO, ORIGEN, MARTES);
    const link = new URL(/https:\S+/.exec(sim.enviados.at(-1)!.text)![0]);
    await pedir(link.pathname + link.search);
    await pedir(link.pathname + link.search);
    expect((await abrirLink()).status).toBe(303);
  });

  it("un link vencido no abre", async () => {
    await mandarLinkDelPanel(env, TATO, ORIGEN, MARTES);
    expect((await abrirLink(minutos(16))).status).toBe(403);
  });

  it("sin sesión no muestra nada", async () => {
    await nuevoItem({ tipo: "pendiente", texto: "dato privado de un vecino" });
    const respuesta = await pedir("/panel");
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).not.toContain("dato privado");
    expect((await pedir("/panel", { cookie: "sesion_panel=inventada" })).status).toBe(401);
    expect((await pedir("/panel/items.csv")).status).toBe(401);
  });

  it("la sesión vence a las 12 horas", async () => {
    const cookie = await entrar();
    expect((await pedir("/panel", { cookie }, minutos(12 * 60 + 1))).status).toBe(401);
  });

  it("lista los ítems abiertos, escapando el HTML", async () => {
    const cookie = await entrar();
    await nuevoItem({ tipo: "evento", texto: "reunión <b>Obras</b>", fecha_hora: "2026-10-29T13:00:00.000Z", ambito: "concejo" });
    const html = await (await pedir("/panel", { cookie })).text();
    expect(html).toContain("jue 29/10 10:00");
    expect(html).toContain("reunión &#60;b&#62;Obras&#60;/b&#62;");
    expect(html).not.toContain("<b>Obras</b>");
  });

  it("corrige un ítem desde el formulario", async () => {
    const cookie = await entrar();
    const id = await nuevoItem({ tipo: "pendiente", texto: "llamar a Gomez" });
    expect(await (await pedir(`/panel/item/${id}`, { cookie })).text()).toContain("llamar a Gomez");

    const respuesta = await pedir(`/panel/item/${id}`, {
      cookie,
      form: { texto: "llamar a Gómez", tipo: "recordatorio", ambito: "taller", estado: "abierto", fecha: "2026-10-30", hora: "17:00" },
    });
    expect(respuesta.status).toBe(303);
    expect(await items()).toMatchObject([
      { texto: "llamar a Gómez", tipo: "recordatorio", ambito: "taller", fecha_hora: "2026-10-30T20:00:00.000Z", tiene_hora: 1 },
    ]);
  });

  it("rechaza una hora sin fecha y una fecha inválida", async () => {
    const cookie = await entrar();
    const id = await nuevoItem({ tipo: "pendiente", texto: "comprar cartuchos" });
    const base = { texto: "comprar cartuchos", tipo: "pendiente", ambito: "personal", estado: "abierto" };
    expect((await pedir(`/panel/item/${id}`, { cookie, form: { ...base, fecha: "", hora: "10:00" } })).status).toBe(400);
    expect((await pedir(`/panel/item/${id}`, { cookie, form: { ...base, fecha: "2026-02-30", hora: "" } })).status).toBe(400);
    expect(await items()).toMatchObject([{ ambito: "sin_definir" }]);
  });

  it("marcar hecho guarda cuándo se cerró", async () => {
    const cookie = await entrar();
    const id = await nuevoItem({ tipo: "pendiente", texto: "comprar cartuchos" });
    await pedir(`/panel/item/${id}`, {
      cookie,
      form: { texto: "comprar cartuchos", tipo: "pendiente", ambito: "personal", estado: "hecho", fecha: "", hora: "" },
    });
    expect(await items()).toMatchObject([{ estado: "hecho", cerrado_en: MARTES.toISOString() }]);
  });

  it("exporta todo a CSV, con el mensaje original", async () => {
    const cookie = await entrar();
    await nuevoItem({ tipo: "evento", texto: 'reunión "Obras"', fecha_hora: "2026-10-29T13:00:00.000Z", ambito: "concejo" });
    const respuesta = await pedir("/panel/items.csv", { cookie });
    expect(respuesta.headers.get("content-disposition")).toBe('attachment; filename="asistente-2026-10-27.csv"');
    const csv = await respuesta.text();
    expect(csv.split("\r\n")[0]).toBe('"id";"cargado";"tipo";"ámbito";"estado";"fecha";"hora";"texto";"mensaje original"');
    expect(csv).toContain('"evento";"concejo";"abierto";"2026-10-29";"10:00";"reunión ""Obras""";"reunión ""Obras"""');
  });
});
