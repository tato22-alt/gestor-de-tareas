import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alCron } from "../src/cron";
import { items, limpiarBase, nuevoItem, PAPA, simular, TATO } from "./ayuda";

let sim: ReturnType<typeof simular>;

beforeEach(async () => {
  await limpiarBase();
  sim = simular();
});

afterEach(() => vi.restoreAllMocks());

const textos = () => sim.enviados.map((e) => e.text);

describe("H3. Avisos", () => {
  // Un sábado, para que no se cruce con el resumen de la mañana.
  it("un evento avisa una hora antes, una sola vez", async () => {
    await nuevoItem({ tipo: "evento", texto: "asado con la cooperativa", fecha_hora: "2026-10-31T13:00:00.000Z" });

    await alCron(env, new Date("2026-10-31T11:59:00Z"));
    expect(textos()).toEqual([]);

    await alCron(env, new Date("2026-10-31T12:00:00Z"));
    await alCron(env, new Date("2026-10-31T12:01:00Z"));
    expect(sim.enviados).toMatchObject([{ chat_id: PAPA, text: "Aviso: sáb 31/10 10:00, asado con la cooperativa" }]);
  });

  it("un recordatorio avisa a la hora exacta (H3.1)", async () => {
    await nuevoItem({ tipo: "recordatorio", texto: "llamar a la escuela", fecha_hora: "2026-10-28T20:00:00.000Z" });

    await alCron(env, new Date("2026-10-28T19:59:00Z"));
    await alCron(env, new Date("2026-10-28T20:00:00Z"));
    expect(textos()).toEqual(["Recordatorio: llamar a la escuela"]);
  });

  it("si el recordatorio sale tarde, dice para qué hora era", async () => {
    await nuevoItem({ tipo: "recordatorio", texto: "llamar a la escuela", fecha_hora: "2026-10-28T20:00:00.000Z" });
    await alCron(env, new Date("2026-10-28T20:30:00Z"));
    expect(textos()).toEqual(["Recordatorio (era para las 17:00): llamar a la escuela"]);
  });

  it("pendientes y notas no avisan", async () => {
    await nuevoItem({ tipo: "pendiente", texto: "comprar cartuchos" });
    await nuevoItem({ tipo: "nota", texto: "el Colo es Martín", fecha_hora: "2026-10-28T20:00:00.000Z" });
    await alCron(env, new Date("2026-10-28T20:00:00Z"));
    expect(textos()).toEqual([]);
  });

  it("lo que tiene solo día avisa a las 9:00 un fin de semana", async () => {
    await nuevoItem({ tipo: "recordatorio", texto: "vence la patente", fecha_hora: "2026-10-31T03:00:00.000Z", tiene_hora: 0 });
    await alCron(env, new Date("2026-10-31T11:59:00Z"));
    await alCron(env, new Date("2026-10-31T12:00:00Z"));
    expect(textos()).toEqual(["Hoy: vence la patente"]);
  });

  it("si falla el envío, el aviso sale en la corrida siguiente", async () => {
    await nuevoItem({ tipo: "recordatorio", texto: "llamar a la escuela", fecha_hora: "2026-10-28T20:00:00.000Z" });
    sim.telegramCaido = true;
    await alCron(env, new Date("2026-10-28T20:00:00Z"));
    sim.telegramCaido = false;
    await alCron(env, new Date("2026-10-28T20:01:00Z"));
    expect(textos()).toEqual(["Recordatorio: llamar a la escuela"]);
  });
});

describe("H4. Resumen de la mañana", () => {
  // Jueves 29/10/2026 a las 7:30 en Argentina.
  const SIETE_Y_MEDIA = new Date("2026-10-29T10:30:00Z");

  async function cargarDia() {
    await nuevoItem({ tipo: "evento", texto: "reunión con Obras", fecha_hora: "2026-10-29T13:00:00.000Z", ambito: "concejo" });
    await nuevoItem({ tipo: "recordatorio", texto: "vence el seguro del auto", fecha_hora: "2026-10-29T03:00:00.000Z", tiene_hora: 0, ambito: "personal" });
    await nuevoItem({ tipo: "recordatorio", texto: "pagar la luz", fecha_hora: "2026-10-26T15:00:00.000Z", ambito: "personal" });
    await nuevoItem({ tipo: "pendiente", texto: "presupuesto de la Hilux", ambito: "taller", actualizado_en: "2026-10-20T12:00:00.000Z" });
    // Reciente: no aparece.
    await nuevoItem({ tipo: "pendiente", texto: "comprar cartuchos", actualizado_en: "2026-10-28T12:00:00.000Z" });
  }

  it("a las 7:30 manda agenda, vencidos y lo que lleva más de 7 días quieto, con el ámbito", async () => {
    await cargarDia();
    await alCron(env, SIETE_Y_MEDIA);

    expect(textos()).toEqual([
      [
        "Hoy jue 29/10:",
        "• vence el seguro del auto · personal",
        "• 10:00 reunión con Obras · Concejo",
        "",
        "Vencidos:",
        "• lun 26/10 12:00, pagar la luz · personal",
        "",
        "Sin moverse hace más de 7 días:",
        "• presupuesto de la Hilux · taller",
      ].join("\n"),
    ]);
  });

  it("sale una sola vez por día, y lo que tiene solo día no se repite a las 9:00", async () => {
    await cargarDia();
    await alCron(env, SIETE_Y_MEDIA);
    await alCron(env, new Date("2026-10-29T10:31:00Z"));
    await alCron(env, new Date("2026-10-29T12:00:00Z"));
    // El resumen y, a las 9:00 (12:00 UTC), el aviso de la reunión de las 10:00.
    expect(textos()).toHaveLength(2);
    expect(textos()[1]).toBe("Aviso: jue 29/10 10:00, reunión con Obras");
  });

  it("sin ámbitos distintos no los muestra", async () => {
    await nuevoItem({ tipo: "evento", texto: "reunión con Obras", fecha_hora: "2026-10-29T13:00:00.000Z", ambito: "concejo" });
    await alCron(env, SIETE_Y_MEDIA);
    expect(textos()).toEqual(["Hoy jue 29/10:\n• 10:00 reunión con Obras"]);
  });

  it("un día sin nada no manda mensaje", async () => {
    await alCron(env, SIETE_Y_MEDIA);
    expect(textos()).toEqual([]);
  });

  it("sábados y domingos no hay resumen", async () => {
    await nuevoItem({ tipo: "pendiente", texto: "presupuesto de la Hilux", actualizado_en: "2026-10-20T12:00:00.000Z" });
    await alCron(env, new Date("2026-10-31T10:30:00Z"));
    expect(textos()).toEqual([]);
  });

  it("antes de las 7:30 no sale", async () => {
    await cargarDia();
    await alCron(env, new Date("2026-10-29T10:29:00Z"));
    expect(textos()).toEqual([]);
    expect(await items()).toHaveLength(5);
  });
});

describe("A8. Limpieza de audios", () => {
  async function capturaDeAudio(recibida: string, item?: { estado: string; cerrado_en: string | null }) {
    const { id } = (await env.DB.prepare(
      `INSERT INTO capturas (telegram_user_id, telegram_message_id, tipo, audio_file_id, transcripcion, estado, recibida_en)
       VALUES (?, ?, 'audio', 'AUDIO', 'texto', 'procesada', ?) RETURNING id`,
    )
      .bind(PAPA, Math.floor(Math.random() * 1e9), recibida)
      .first<{ id: number }>())!;
    if (item) {
      await env.DB.prepare(
        `INSERT INTO items (captura_id, telegram_user_id, tipo, texto, estado, cerrado_en, creado_en, actualizado_en)
         VALUES (?, ?, 'pendiente', 'x', ?, ?, ?, ?)`,
      )
        .bind(id, PAPA, item.estado, item.cerrado_en, recibida, recibida)
        .run();
    }
    return id;
  }

  const audio = async (id: number) =>
    (await env.DB.prepare("SELECT audio_file_id FROM capturas WHERE id = ?").bind(id).first<{ audio_file_id: string | null }>())!
      .audio_file_id;

  it("borra la referencia a los 90 días de cerrado el ítem, y deja lo abierto o reciente", async () => {
    const cerradoViejo = await capturaDeAudio("2026-06-01T12:00:00.000Z", { estado: "hecho", cerrado_en: "2026-07-01T12:00:00.000Z" });
    const cerradoReciente = await capturaDeAudio("2026-06-01T12:00:00.000Z", { estado: "hecho", cerrado_en: "2026-10-01T12:00:00.000Z" });
    const abierto = await capturaDeAudio("2026-06-01T12:00:00.000Z", { estado: "abierto", cerrado_en: null });
    const sinItemsVieja = await capturaDeAudio("2026-06-01T12:00:00.000Z");

    // Sábado 31/10/2026 a las 10:00 en Argentina.
    await alCron(env, new Date("2026-10-31T13:00:00Z"));

    expect(await audio(cerradoViejo)).toBeNull();
    expect(await audio(sinItemsVieja)).toBeNull();
    expect(await audio(cerradoReciente)).toBe("AUDIO");
    expect(await audio(abierto)).toBe("AUDIO");
    // La transcripción queda.
    expect(await env.DB.prepare("SELECT transcripcion FROM capturas WHERE id = ?").bind(cerradoViejo).first("transcripcion")).toBe("texto");
  });
});

describe("Backup semanal", () => {
  it("los lunes desde las 8:00 le manda a Tato el CSV, una sola vez", async () => {
    await nuevoItem({ tipo: "pendiente", texto: "comprar cartuchos" });
    // Lunes 02/11/2026.
    await alCron(env, new Date("2026-11-02T10:59:00Z"));
    expect(sim.documentos).toHaveLength(0);

    await alCron(env, new Date("2026-11-02T11:00:00Z"));
    await alCron(env, new Date("2026-11-02T11:01:00Z"));
    expect(sim.documentos).toMatchObject([
      { chat_id: String(TATO), nombre: "asistente-2026-11-02.csv", caption: "Backup semanal del asistente", contenido: expect.stringContaining("comprar cartuchos") },
    ]);
  });

  it("otros días no manda nada", async () => {
    await alCron(env, new Date("2026-11-03T11:00:00Z"));
    expect(sim.documentos).toHaveLength(0);
  });
});
