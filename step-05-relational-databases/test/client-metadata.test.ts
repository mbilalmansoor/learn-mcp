import { expect, it } from "vite-plus/test";
import { fetchClientMetadata } from "../src/client-metadata";

const DOC = "https://client.example.com/metadata.json";

it("returns the JSON document for a successful response", async () => {
	const fake = async () =>
		new Response(JSON.stringify({ client_id: DOC }), {
			status: 200,
			headers: { "content-type": "application/json" },
		});
	const res = await fetchClientMetadata(DOC, fake);
	expect(await res.json()).toEqual({ client_id: DOC });
});

it("refuses redirects instead of following them", async () => {
	for (const status of [301, 302, 303, 307, 308]) {
		const fake = async () =>
			new Response(null, { status, headers: { location: "https://evil.example.com/" } });
		await expect(fetchClientMetadata(DOC, fake)).rejects.toThrow(/redirects are refused/);
	}
});

it("asks fetch not to follow redirects", async () => {
	let seenRedirect: RequestInit["redirect"];
	const fake: typeof fetch = async (_input, init) => {
		seenRedirect = init?.redirect;
		return new Response(JSON.stringify({}), { status: 200 });
	};
	await fetchClientMetadata(DOC, fake);
	expect(seenRedirect).toBe("manual");
});

it("refuses a non-HTTPS URL that is not localhost", async () => {
	let called = false;
	const fake = async () => {
		called = true;
		return new Response("{}", { status: 200 });
	};
	await expect(fetchClientMetadata("http://client.example.com/m.json", fake)).rejects.toThrow(/HTTPS/);
	expect(called).toBe(false);
});

it("allows plain HTTP for localhost during development", async () => {
	const fake = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
	const res = await fetchClientMetadata("http://localhost:3000/m.json", fake);
	expect(await res.json()).toEqual({ ok: true });
});

it("throws on an error status", async () => {
	const fake = async () => new Response("nope", { status: 500 });
	await expect(fetchClientMetadata(DOC, fake)).rejects.toThrow(/500/);
});
