// Optional Netlify Serverless Function proxy.
// If you set GROQ_API_KEY in your Netlify Site Environment Variables,
// your deployed site can transcribe audio chunks without needing to enter an API key in the browser!

export default async (req: Request): Promise<Response> => {
  if (req.method === 'GET') {
    const hasServerKey = Boolean(process.env.GROQ_API_KEY);
    return new Response(JSON.stringify({ configured: hasServerKey }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    return new Response(
      JSON.stringify({
        error: 'GROQ_API_KEY is not configured in Netlify environment variables. Enter your free Groq API key in the app Settings instead.',
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const incomingFormData = await req.formData();
    const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      body: incomingFormData,
    });

    const bodyText = await upstream.text();
    return new Response(bodyText, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription proxy failed';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

