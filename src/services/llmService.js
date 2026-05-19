export function buildLmStudioRestUrl(openAiBaseUrl, restPath) {
  const parsed = new URL(openAiBaseUrl);
  parsed.pathname = restPath;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

export async function unloadLmStudioModel({ baseUrl, apiKey, model }, fetchImpl = fetch) {
  if (!model) {
    return {
      attempted: false,
      success: false,
      error: 'No previous model was configured.'
    };
  }

  const endpoint = buildLmStudioRestUrl(baseUrl, '/api/v1/models/unload');
  const headers = {
    'Content-Type': 'application/json'
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      instance_id: model
    })
  });

  const body = await response.text().catch(() => '');

  if (!response.ok) {
    return {
      attempted: true,
      success: false,
      endpoint,
      model,
      error: body || `LM Studio returned HTTP ${response.status}.`
    };
  }

  return {
    attempted: true,
    success: true,
    endpoint,
    model
  };
}

export async function loadLmStudioModel({ baseUrl, apiKey, model }, fetchImpl = fetch) {
  if (!model) {
    return {
      attempted: false,
      success: false,
      error: 'No new model was configured.'
    };
  }

  const endpoint = buildLmStudioRestUrl(baseUrl, '/api/v1/models/load');
  const headers = {
    'Content-Type': 'application/json'
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model
    })
  });

  const body = await response.text().catch(() => '');

  if (!response.ok) {
    return {
      attempted: true,
      success: false,
      endpoint,
      model,
      error: body || `LM Studio returned HTTP ${response.status}.`
    };
  }

  return {
    attempted: true,
    success: true,
    endpoint,
    model,
    response: parseJsonBody(body)
  };
}

function parseJsonBody(body) {
  if (!body) {
    return null;
  }

  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
