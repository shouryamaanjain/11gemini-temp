import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { apiKey, scenario } = await req.json();

    if (!apiKey || !scenario) {
      return NextResponse.json(
        { error: "Missing Gemini API key or scenario" },
        { status: 400 }
      );
    }

    const prompt = `You are a script writer. Based on the following scenario, generate exactly 100 diverse, short text sentences or dialogue lines that different people might say in this situation. Make them varied in tone, length, and perspective. Some should be questions, some statements, some complaints, some polite, some frustrated, etc.

Scenario: "${scenario}"

IMPORTANT: Return ONLY a valid JSON array of exactly 100 strings. No markdown, no code fences, no explanation. Just the raw JSON array.
Example format: ["sentence one", "sentence two", ...]`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 1.0,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text();
      console.error("Gemini API error:", res.status, errBody);
      return NextResponse.json(
        {
          error: `Gemini API returned ${res.status}`,
          details: errBody,
        },
        { status: res.status }
      );
    }

    const data = await res.json();

    const rawText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    // Parse the JSON array from the response
    let sentences: string[];
    try {
      sentences = JSON.parse(rawText);
      if (!Array.isArray(sentences)) {
        throw new Error("Response is not an array");
      }
      // Ensure we have strings and cap at 100
      sentences = sentences
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 100);
    } catch {
      // Fallback: try to extract JSON array from the text
      const match = rawText.match(/\[[\s\S]*\]/);
      if (match) {
        sentences = JSON.parse(match[0])
          .filter(
            (s: unknown): s is string =>
              typeof s === "string" && (s as string).trim().length > 0
          )
          .slice(0, 100);
      } else {
        return NextResponse.json(
          {
            error: "Failed to parse Gemini response as JSON array",
            raw: rawText.slice(0, 500),
          },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ sentences });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("generate-text error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
