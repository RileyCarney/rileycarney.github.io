const RELOAD_FLAG = "coi-sw-reloaded";

async function handleFetch(request) {
	let r;
	try {
		r = await fetch(request);
	} catch (e) {
		console.error("COI Service Worker fetch failed:", e);
		return Response.error();
	}

	if (r.status === 0) {
		return r;
	}

	const newHeaders = new Headers(r.headers);
	newHeaders.set("Cross-Origin-Embedder-Policy", "require-corp");
	newHeaders.set("Cross-Origin-Opener-Policy", "same-origin");
	newHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");

	// Preserve resolved URL for CheerpOS on redirected responses
	if (r.redirected === true) {
		newHeaders.set("location", r.url);
	}

	return new Response(r.redirected === true ? null : r.body, {
		headers: newHeaders,
		status: r.redirected === true ? 301 : r.status,
		statusText: r.statusText,
	});
}

function serviceWorkerInit() {
	self.addEventListener("install", () => self.skipWaiting());
	self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
	self.addEventListener("fetch", (e) => {
		try {
			e.respondWith(handleFetch(e.request));
		} catch (err) {
			console.error("COI Service Worker NetworkError:", err);
		}
	});
}

function reloadOnce() {
	try {
		if (sessionStorage.getItem(RELOAD_FLAG) === "1") {
			return;
		}
		sessionStorage.setItem(RELOAD_FLAG, "1");
		window.location.reload();
	} catch (err) {
		console.error("COI Service Worker reload failed:", err);
	}
}

async function serviceWorkerRegister() {
	if (
		window.self !== window.top ||
		/(?:^|[?&])mode=cli(?:&|$)/.test(window.location.search || "")
	) {
		return;
	}

	if (window.crossOriginIsolated) {
		try {
			sessionStorage.removeItem(RELOAD_FLAG);
		} catch {
			// Ignore storage errors in restricted contexts
		}
		return;
	}

	if (
		!window.isSecureContext ||
		!("serviceWorker" in navigator) ||
		(window.location.protocol !== "https:" && window.location.protocol !== "http:")
	) {
		return;
	}

	const scriptSrc = window.document.currentScript && window.document.currentScript.src;
	if (!scriptSrc) {
		return;
	}

	try {
		const registration = await navigator.serviceWorker.register(scriptSrc);
		registration.addEventListener("updatefound", () => {
			const newWorker = registration.installing;
			if (!newWorker) return;
			newWorker.addEventListener("statechange", () => {
				if (newWorker.state === "activated" || (newWorker.state === "installed" && navigator.serviceWorker.controller)) {
					reloadOnce();
				}
			});
		});
		if (registration.active && !navigator.serviceWorker.controller) {
			reloadOnce();
		}
	} catch (err) {
		console.error("COI Service Worker registration failed:", err);
	}
}

if (typeof window === "undefined") {
	serviceWorkerInit();
} else {
	serviceWorkerRegister();
}
