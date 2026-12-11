
import OpenAI from "openai";

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}

export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      }
    });
  }

  if (request.method !== "POST") {
    return reply({ error: "Método no permitido." }, 405);
  }

  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    return reply({
      error: "Falta configurar GROQ_API_KEY en Netlify."
    }, 500);
  }

  try {
    const body = await request.json();

    const {
      mode,
      category,
      style,
      language,
      intensity,
      context,
      received,
      notes,
      regenerateIndex,
      previous
    } = body || {};

    if (!context?.trim() && !received?.trim()) {
      return reply({
        error: "Añade contexto o un mensaje recibido."
      }, 400);
    }

    if (mode === "responder" && !received?.trim()) {
      return reply({
        error: "Añade el mensaje que recibiste."
      }, 400);
    }

    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1"
    });

    const prompt = `
Eres RIZZ CONTROL PRO, un asistente experto en conversación,
carisma, coqueteo y comunicación social.

Genera exactamente 3 respuestas diferentes.
Deben sonar naturales, humanas y originales.
Evita frases robóticas, exageradas o repetitivas.
Respeta los límites personales y el consentimiento.

Modo: ${mode || "generar"}
Categoría: ${category || "general"}
Estilo: ${style || "natural"}
Idioma: ${language || "español"}
Intensidad: ${intensity || "media"}
Contexto: ${context || "No especificado"}
Mensaje recibido: ${received || "Ninguno"}
Notas: ${notes || "Ninguna"}

Devuelve exclusivamente JSON válido con esta estructura:
{
  "responses": [
    "Respuesta 1",
    "Respuesta 2",
    "Respuesta 3"
  ]
}
`;

    const isSingle =
      Number.isInteger(regenerateIndex) &&
      regenerateIndex >= 0 &&
      regenerateIndex <= 2;

    const finalPrompt = isSingle
      ? `${prompt}

Genera solamente una respuesta nueva para la posición ${regenerateIndex + 1}.
No repitas estas respuestas anteriores:
${JSON.stringify(previous || [])}

Devuelve exclusivamente JSON válido:
{"response":"Tu nueva respuesta"}`
      : prompt;

    const result = await client.chat.completions.create({
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: "Devuelve exclusivamente JSON válido, sin markdown."
        },
        {
          role: "user",
          content: finalPrompt
        }
      ],
      temperature: 0.85,
      max_tokens: 1000
    });

    const raw = (
      result.choices?.[0]?.message?.content || ""
    )
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");

    const parsed = JSON.parse(raw);

    if (isSingle) {
      if (
        typeof parsed.response !== "string" ||
        !parsed.response.trim()
      ) {
        return reply({
          error: "La IA no devolvió una respuesta válida."
        }, 502);
      }

      return reply({
        response: parsed.response.trim()
      });
    }

    if (
      !Array.isArray(parsed.responses) ||
      parsed.responses.length !== 3 ||
      !parsed.responses.every(
        item => typeof item === "string" && item.trim()
      )
    ) {
      return reply({
        error: "La IA no devolvió las tres respuestas correctamente."
      }, 502);
    }

    return reply({
      responses: parsed.responses.map(item => item.trim())
    });

  } catch (error) {
    console.error(
      "RIZZ generation error:",
      error?.status,
      error?.message || error
    );

    if (error?.status === 401) {
      return reply({
        error: "La clave de Groq no es válida."
      }, 401);
    }

    if (error?.status === 429) {
      return reply({
        error: "Groq alcanzó su límite gratuito. Inténtalo más tarde."
      }, 429);
    }

    return reply({
      error: "No se pudo generar. Revisa la configuración de Groq e inténtalo de nuevo."
    }, 500);
  }
};
