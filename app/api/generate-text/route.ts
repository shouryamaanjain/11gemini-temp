import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { apiKey, scenario, count: rawCount, maxChars: rawMaxChars } = await req.json();
    const count = Math.max(1, Math.min(500, Number(rawCount) || 100));
    const maxChars = Math.max(10, Math.min(5000, Number(rawMaxChars) || 200));

    if (!apiKey || !scenario) {
      return NextResponse.json(
        { error: "Missing Gemini API key or scenario" },
        { status: 400 }
      );
    }

    const prompt = `You are a script writer creating dialogue lines for an expressive text-to-speech system. Based on the following scenario, generate exactly ${count} diverse, short text sentences or dialogue lines that different people might say in this situation.

CRITICAL: You MUST embed ElevenLabs emotion/voice tags directly inside the text using square brackets. These tags control how the TTS engine delivers the line. Use a variety of these tags throughout the ${count} lines to create diverse, emotionally rich audio:

Available tags:
- [laughs], [laughs harder], [starts laughing], [wheezing] — for laughter
- [whispers] — for whispering
- [sighs], [exhales] — for sighs/breathing
- [sarcastic] — for sarcastic tone
- [curious] — for curious tone
- [excited] — for excitement
- [crying] — for crying/tearful
- [snorts] — for snorting
- [mischievously] — for playful/mischievous tone
- [gasp] — for gasping
- [giggles] — for giggling
- [panicked] — for panic
- [tired] — for tired/exhausted tone
- [shouting] — for shouting
- [trembling] — for trembling/nervous voice
- [serious] — for serious tone
- [robotically] — for robotic/flat delivery
- [amazed] — for amazement

Rules:
1. Every sentence MUST contain at least one emotion tag. Place tags naturally — at the beginning, middle, or end of the sentence where the emotion fits.
2. Vary the emotions across lines. Don't repeat the same tag too many times in a row.
3. Make the dialogue diverse in tone, length, and perspective — questions, statements, complaints, exclamations, whispers, shouts, etc.
4. The tags should match the content of the line (e.g. a frustrated complaint might use [sighs] or [shouting], a joke might use [laughs]).
5. CRITICAL: Each sentence (including the tags) MUST be at most ${maxChars} characters long. This is a hard limit for the TTS engine. Keep sentences concise.

Scenario: "${scenario}"

IMPORTANT: Return ONLY a valid JSON array of exactly ${count} strings. No markdown, no code fences, no explanation. Just the raw JSON array.
Example: ["[sighs] I've been waiting for over an hour now.", "[excited] Oh wow, it's finally here!", "[whispers] I don't think they know what they're doing.", "[shouting] This is completely unacceptable!"]`;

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
        .slice(0, count);
    } catch {
      // Fallback: try to extract JSON array from the text
      const match = rawText.match(/\[[\s\S]*\]/);
      if (match) {
        sentences = JSON.parse(match[0])
          .filter(
            (s: unknown): s is string =>
              typeof s === "string" && (s as string).trim().length > 0
          )
          .slice(0, count);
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
