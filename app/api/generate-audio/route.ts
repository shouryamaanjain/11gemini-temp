import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { apiKey, text, voiceId } = await req.json();

    if (!apiKey || !text || !voiceId) {
      return NextResponse.json(
        { error: "Missing ElevenLabs API key, text, or voiceId" },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      console.error("ElevenLabs error:", res.status, errText);

      // Surface rate-limit info
      if (res.status === 429) {
        return NextResponse.json(
          { error: "ElevenLabs rate limit hit. Try again shortly.", details: errText },
          { status: 429 }
        );
      }

      return NextResponse.json(
        { error: `ElevenLabs API returned ${res.status}`, details: errText },
        { status: res.status }
      );
    }

    const audioBuffer = await res.arrayBuffer();

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.byteLength),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("generate-audio error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
