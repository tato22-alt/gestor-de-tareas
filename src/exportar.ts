// Export de todo lo cargado a CSV, para el panel y el backup semanal (RF-12, principio 8).

import { fechaLocal, formatear, horaLocal } from "./fechas";

const COLUMNAS = ["id", "cargado", "tipo", "ámbito", "estado", "fecha", "hora", "texto", "mensaje original"];

/** Excel en castellano espera ";" como separador; el BOM le avisa que el archivo es UTF-8. */
function fila(valores: (string | number | null)[]): string {
  return valores.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(";");
}

export async function csvDeItems(db: D1Database): Promise<string> {
  const { results } = await db
    .prepare(
      `SELECT items.*, COALESCE(capturas.texto, capturas.transcripcion) AS original
       FROM items JOIN capturas ON capturas.id = items.captura_id ORDER BY items.id`,
    )
    .all<{
      id: number;
      creado_en: string;
      tipo: string;
      ambito: string;
      estado: string;
      fecha_hora: string | null;
      tiene_hora: number;
      texto: string;
      original: string | null;
    }>();
  const lineas = results.map((i) => {
    const fechaHora = i.fecha_hora ? new Date(i.fecha_hora) : null;
    return fila([
      i.id,
      formatear(new Date(i.creado_en)),
      i.tipo,
      i.ambito,
      i.estado,
      fechaHora ? fechaLocal(fechaHora) : null,
      fechaHora && i.tiene_hora === 1 ? horaLocal(fechaHora) : null,
      i.texto,
      i.original,
    ]);
  });
  return "﻿" + [fila(COLUMNAS), ...lineas].join("\r\n") + "\r\n";
}
