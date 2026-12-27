// Fetches a Client ID Metadata Document for the CIMD plugin. The client picks
// its own ID URL, so the URL is untrusted input: we require HTTPS (plain HTTP
// only for localhost during development), refuse redirects so a document can't
// bounce us to another host, and accept only a successful JSON response.

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function fetchClientMetadata(
	input: RequestInfo | URL,
	fetchImpl: typeof fetch = fetch,
): Promise<Response> {
	const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
	const url = new URL(raw);
	const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
		throw new Error("Client metadata must be fetched over HTTPS.");
	}

	const res = await fetchImpl(url, {
		redirect: "manual",
		headers: { accept: "application/json" },
	});
	if (REDIRECT_STATUSES.has(res.status)) {
		throw new Error(`Client metadata redirected (${res.status}); redirects are refused.`);
	}
	if (!res.ok) {
		throw new Error(`Failed to fetch client metadata: ${res.status}`);
	}
	return res;
}
