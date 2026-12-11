
import OpenAI from "openai";

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "POST") {
    return reply({ error: "Método no permitido." }, 405);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return reply({
      error: "Falta configurar OPENAI_API_KEY en Netlify."
    }, 500);
  }

  try {
    const body = await request.json();
    const {
      mode, category, style, language, intensity,
      context, received, notes, regenerateIndex, previous
    } = body || {};

    if (!context?.trim() && !received?.trim()) {
      return reply({ error: "Añade contexto o un mensaje recibido." }, 400);
    }

    if (mode === "responder" && !received?.trim()) {
      return reply({ error: "Pega el mensaje que quieres responder." }, 400);
    }

    const client = new OpenAI({ apiKey });

    const prompt = `Eres RIZZ CONTROL PRO, un asistente de escritura conversacional en español. Ayudas a redactar mensajes naturales, atractivos y respetuosos. No uses manipulación, presión, acoso, engaño ni insistencia ante un rechazo. No asumas reciprocidad. No sexualices a menores.

Configuración:
- Modo: ${mode === "responder" ? "Responder al mensaje recibido" : "Iniciar conversación"}
- Situación: ${category || "Natural"}
- Estilo: ${style || "Natural y espontáneo"}
- Idioma: ${language || "Español latino natural"}
- Intensidad: ${Math.max(1, Math.min(10, Number(intensity) || 5))}/10
- Contexto: ${context || "No especificado"}
- Mensaje recibido: ${received || "No aplica"}
- Notas: ${notes || "Ninguna"}

Crea exactamente tres propuestas diferentes, breves y listas para enviar. Que suenen humanas y naturales. Devuelve exclusivamente JSON válido con esta estructura:
{"responses":["opción 1","opción 2","opción 3"]}`;

    const isSingle =
      Number.isInteger(regenerateIndex) &&
      regenerateIndex >= 0 &&
      regenerateIndex <= 2;

    const finalPrompt = isSingle
      ? `${prompt}

Genera solamente una alternativa nueva para sustituir la opción ${regenerateIndex + 1}. No repitas esta respuesta anterior: ${String(previous || "").slice(0, 700)}.
Devuelve JSON válido con esta estructura: {"response":"..."}.`
      : prompt;

    const result = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      instructions: "Devuelve exclusivamente el JSON solicitado, sin markdown.",
      input: finalPrompt,
      store: false
    });

    const raw = (result.output_text || "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return reply({ error: "La IA devolvió un formato inesperado. Inténtalo otra vez." }, 502);
    }

    if (isSingle) {
      if (typeof parsed.response !== "string" || !parsed.response.trim()) {
        return reply({ error: "La IA no devolvió una respuesta válida." }, 502);
      }
      return reply({ response: parsed.response.trim() });
    }

    if (
      !Array.isArray(parsed.responses) ||
      parsed.responses.length !== 3 ||
      parsed.responses.some(x => typeof x !== "string" || !x.trim())
    ) {
      return reply({ error: "La IA no devolvió las tres respuestas esperadas." }, 502);
    }

    return reply({ responses: parsed.responses.map(x => x.trim()) });

  } catch (error) {
    console.error("RIZZ generation error:", error?.message || error);

    if (error?.status === 401) {
      return reply({ error: "La clave API no es válida. Revísala en Netlify." }, 401);
    }

    if (error?.status === 429) {
      return reply({ error: "Revisa los límites y la facturación de OpenAI API." }, 429);
    }

    return reply({
      error: "No se pudo generar. Comprueba la configuración e inténtalo de nuevo."
    }, 500);
  }
};
