// Netlify Serverless Function proxy for translating / converting caption segments
// into any desired language using the server-side GROQ_API_KEY.

export default async (req: Request): Promise<Response> => {
  const headers = { 'Content-Type': 'application/json' };

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers,
    });
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    return new Response(
      JSON.stringify({
        error:
          'GROQ_API_KEY is not configured in Netlify environment variables. Enter your free Groq API key in Settings.',
      }),
      { status: 401, headers }
    );
  }

  try {
    const bodyText = await req.text();
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: bodyText,
    });

    const respText = await upstream.text();
    return new Response(respText, {
      status: upstream.status,
      headers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Translation proxy failed';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers,
    });
  }
};

