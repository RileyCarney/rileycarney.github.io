"use strict";

const vmParams = new URLSearchParams(window.location.search);
const CLI_MODE = vmParams.get("mode") === "cli";
if (CLI_MODE) {
	document.documentElement.classList.add("cli-mode");
}

const V86_WASM_URL = "https://cdn.jsdelivr.net/npm/v86@0.5.494/build/v86.wasm";
const V86_SEABIOS_URL = "https://cdn.jsdelivr.net/gh/copy/v86@cc37f35c43bf14865d74ad76879ecf9410f69eb1/bios/seabios.bin";
const V86_VGABIOS_URL = "https://cdn.jsdelivr.net/gh/copy/v86@cc37f35c43bf14865d74ad76879ecf9410f69eb1/bios/vgabios.bin";
const MAX_FLOPPY_BYTES = Math.floor(2.88 * 1024 * 1024);

const PROFILES = {
	"v86-linux": {
		engine: "v86",
		label: "Linux (Buildroot · BusyBox 1.36.1 · v86)",
		memory_size: 256 * 1024 * 1024,
		vga_memory_size: 8 * 1024 * 1024,
		cdrom: { url: "./linux.iso" },
	},
};

const profileSelect = document.getElementById("profile-select");
const engineBadge = document.getElementById("engine-badge");
const v86Controls = document.getElementById("v86-controls");
const captureMouseBtn = document.getElementById("capture-mouse-btn");
const cadBtn = document.getElementById("cad-btn");
const stopBtn = document.getElementById("stop-btn");
const viewport = document.getElementById("viewport");
const v86Pane = document.getElementById("v86-pane");
const v86Screen = document.getElementById("v86-screen");
const bootBtn = document.getElementById("boot-btn");
const overlayBootBtn = document.getElementById("overlay-boot-btn");
const bootOverlay = document.getElementById("boot-overlay");
const overlayStatus = document.getElementById("overlay-status");
const customFilePicker = document.getElementById("custom-file-picker");
const customImageInput = document.getElementById("custom-image-input");
const vmDot = document.getElementById("vm-dot");
const vmStateText = document.getElementById("vm-state-text");
const cliBootStatus = document.getElementById("cli-boot-status");
const cliHelpPanel = document.getElementById("cli-help-panel");
const cliHelpTitle = document.getElementById("cli-help-title");
const cliHelpBody = document.getElementById("cli-help-body");
const cliHelpCloseBtn = document.getElementById("cli-help-close-btn");

const VM_HELP_COMMANDS = {
	"v86-linux": [
		{
			title: "Navigation & Files",
			items: [
				["ls [-la] [path]", "List directory contents"],
				["cd [path]", "Change directory (/, .., ~)"],
				["pwd", "Print current working directory"],
				["cp <src> <dst>", "Copy files or directories"],
				["mv <src> <dst>", "Move or rename files"],
				["rm [-rf] <path>", "Remove files or directories"],
				["mkdir [-p] <dir>", "Create directory"],
				["rmdir <dir>", "Remove empty directory"],
				["touch <file>", "Create empty file or update timestamp"],
				["find [path] -name X", "Search for files by name"],
			],
		},
		{
			title: "Viewing & Editing",
			items: [
				["cat <file>", "Print file contents"],
				["more / less <file>", "Page through a file"],
				["head / tail [-n N]", "Show first or last N lines"],
				["grep <pat> <file>", "Search lines matching a pattern"],
				["vi <file>", "Edit a file with vi"],
				["echo <text>", "Print text (use > to redirect)"],
				["wc <file>", "Count lines, words, and bytes"],
			],
		},
		{
			title: "System & Processes",
			items: [
				["ps", "List running processes"],
				["top", "Show live CPU and process usage"],
				["kill <pid>", "Terminate a process by PID"],
				["uname -a", "Print kernel and OS info"],
				["dmesg", "Show kernel boot messages"],
				["df -h", "Show filesystem disk usage"],
				["free", "Show memory usage"],
				["uptime", "Show system uptime and load"],
				["date", "Display current system date/time"],
				["whoami", "Print current user name"],
			],
		},
		{
			title: "Archives & Permissions",
			items: [
				["chmod <mode> <file>", "Change file permissions"],
				["chown <user> <file>", "Change file owner"],
				["tar -xf <archive>", "Extract tar archive"],
				["gzip / gunzip <f>", "Compress or decompress .gz files"],
			],
		},
		{
			title: "Networking",
			items: [
				["ifconfig / ip addr", "Show network interfaces"],
				["ping <host>", "Send ICMP echo requests"],
				["wget <url>", "Download a file over HTTP"],
				["netstat", "Show network connections"],
			],
		},
		{
			title: "VM Controls",
			items: [
				["help", "Show this list of commands"],
				["clear", "Clear the terminal screen"],
				["exit", "Save VM snapshot to DB and shut down"],
			],
		},
	],
};

const CLI_VM_ID = vmParams.get("vmId") || "";
const rawVmDb = vmParams.get("vmDb") || "";
const CLI_VM_DB = /^carnsi_vm_[a-z0-9_-]+$/i.test(rawVmDb) ? rawVmDb : "";
const CLI_VM_NAME = vmParams.get("vmName") || "";
const CLI_VM_PROFILE = vmParams.get("profile") || "v86-linux";
const IS_OPAQUE_ORIGIN = window.location.protocol === "file:" || !window.location.origin || window.location.origin === "null";
const TRUSTED_ORIGIN = IS_OPAQUE_ORIGIN ? "*" : window.location.origin;

function openPerVmDb(dbName) {
	return new Promise((resolve, reject) => {
		if (!dbName || typeof indexedDB === "undefined") {
			reject(new Error("IndexedDB unavailable"));
			return;
		}
		const req = indexedDB.open(dbName, 1);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains("kv")) {
				db.createObjectStore("kv");
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error || new Error("Failed to open VM DB"));
	});
}

async function vmDbGet(dbName, key) {
	try {
		const db = await openPerVmDb(dbName);
		return await new Promise((resolve) => {
			const tx = db.transaction("kv", "readonly");
			const req = tx.objectStore("kv").get(key);
			req.onsuccess = () => {
				db.close();
				resolve(req.result);
			};
			req.onerror = () => {
				db.close();
				resolve(null);
			};
		});
	} catch (_err) {
		return null;
	}
}

async function vmDbPut(dbName, key, value) {
	try {
		const db = await openPerVmDb(dbName);
		return await new Promise((resolve) => {
			const tx = db.transaction("kv", "readwrite");
			tx.objectStore("kv").put(value, key);
			tx.oncomplete = () => {
				db.close();
				resolve(true);
			};
			tx.onerror = () => {
				db.close();
				resolve(false);
			};
		});
	} catch (_err) {
		return false;
	}
}

function setCliStatus(text, isError) {
	if (!CLI_MODE || !cliBootStatus) {
		return;
	}
	if (!text) {
		cliBootStatus.textContent = "";
		cliBootStatus.classList.add("hidden");
		cliBootStatus.classList.remove("is-error");
		return;
	}
	cliBootStatus.textContent = "";
	cliBootStatus.classList.remove("hidden");
	cliBootStatus.classList.toggle("is-error", Boolean(isError));
	const span = document.createElement("span");
	span.textContent = text;
	cliBootStatus.appendChild(span);
	if (isError) {
		const retry = document.createElement("button");
		retry.type = "button";
		retry.className = "cli-retry-btn";
		retry.textContent = "Retry";
		retry.addEventListener("click", () => {
			bootVm();
		});
		cliBootStatus.appendChild(retry);
	}
}

let v86Emulator = null;
let booting = false;
let exitingVm = false;
let cliLineBuffer = "";
let cliLineDirty = false;

function setVmState(text, dotClass) {
	vmStateText.textContent = text;
	vmDot.className = "dot" + (dotClass ? " " + dotClass : "");
}

function currentProfile() {
	return PROFILES[profileSelect.value] || PROFILES["v86-linux"];
}

function updateUiForProfile() {
	const profile = currentProfile();

	engineBadge.textContent = "v86 0.5.494";
	v86Controls.classList.remove("hidden");
	customFilePicker.classList.toggle("hidden", !profile.custom);

	bootBtn.disabled = booting;
	overlayBootBtn.disabled = booting;

	if (profile.custom) {
		const f = customImageInput.files && customImageInput.files[0];
		overlayStatus.textContent = f ? `Selected: ${f.name}` : "Choose an .iso or .img file, then click Boot VM.";
	} else if (!v86Emulator && !booting) {
		overlayStatus.textContent = "Ready to boot locally (works on file:// and HTTP).";
	}

	showV86Pane();
}

function showV86Pane() {
	viewport.dataset.view = "v86";
	v86Pane.classList.add("visible");
}

function resetV86ScreenDom() {
	const textLayer = v86Screen.querySelector("div");
	const canvasLayer = v86Screen.querySelector("canvas");
	if (textLayer) {
		textLayer.textContent = "";
		textLayer.style.display = "";
	}
	if (canvasLayer) {
		canvasLayer.style.display = "none";
		canvasLayer.width = 0;
		canvasLayer.height = 0;
	}
}

async function destroyV86() {
	if (!v86Emulator) {
		return;
	}
	const emu = v86Emulator;
	v86Emulator = null;
	captureMouseBtn.disabled = true;
	cadBtn.disabled = true;
	stopBtn.classList.add("hidden");
	try {
		await emu.destroy();
	} catch (err) {
		console.warn("v86 destroy warning:", err);
	}
	resetV86ScreenDom();
}

async function bootV86(profile) {
	if (typeof window.V86 !== "function") {
		throw new Error("v86 library failed to load from CDN.");
	}

	await destroyV86();

	const config = {
		wasm_path: V86_WASM_URL,
		memory_size: profile.memory_size,
		vga_memory_size: profile.vga_memory_size,
		screen_container: v86Screen,
		bios: { url: V86_SEABIOS_URL },
		vga_bios: { url: V86_VGABIOS_URL },
		disable_speaker: window.location.protocol === "file:",
		disable_mouse: CLI_MODE || !profile.custom,
		network_relay_url: "fetch",
		autostart: true,
	};

	if (profile.custom) {
		const file = customImageInput.files && customImageInput.files[0];
		if (!file) {
			bootOverlay.classList.remove("hidden");
			overlayStatus.textContent = "Please choose an .iso or .img file first.";
			throw new Error("No custom disk image selected.");
		}
		setVmState("Reading file...", "warn");
		overlayStatus.textContent = `Reading ${file.name}...`;
		const buffer = await file.arrayBuffer();
		if (file.name.toLowerCase().endsWith(".iso")) {
			config.cdrom = { buffer };
		} else if (buffer.byteLength <= MAX_FLOPPY_BYTES) {
			config.fda = { buffer };
		} else {
			config.hda = { buffer };
		}
	} else if (profile.cdrom) {
		config.cdrom = { url: profile.cdrom.url };
	} else if (profile.fda) {
		config.fda = { url: profile.fda.url };
	}

	showV86Pane();
	bootOverlay.classList.add("hidden");
	setVmState("Loading v86...", "warn");

	let restoredBuffer = null;
	if (CLI_VM_DB) {
		const savedState = await vmDbGet(CLI_VM_DB, "state");
		if (savedState && savedState.byteLength > 0) {
			restoredBuffer = savedState instanceof ArrayBuffer
				? savedState
				: savedState.buffer.slice(savedState.byteOffset, savedState.byteOffset + savedState.byteLength);
			config.initial_state = { buffer: restoredBuffer };
		}
		const existingMeta = (await vmDbGet(CLI_VM_DB, "meta")) || {};
		await vmDbPut(CLI_VM_DB, "meta", Object.assign({}, existingMeta, {
			id: CLI_VM_ID || existingMeta.id,
			name: CLI_VM_NAME || existingMeta.name,
			bootCount: (Number(existingMeta.bootCount) || 0) + 1,
			lastBootedAt: new Date().toISOString()
		}));
	}

	setCliStatus(
		restoredBuffer
			? `$ restoring ${CLI_VM_NAME || "vm"} from ${CLI_VM_DB}...`
			: "$ starting linux shell...",
		false
	);
	bootBtn.textContent = "Reboot";

	const emulator = new window.V86(config);
	v86Emulator = emulator;

	emulator.add_listener("download-progress", (e) => {
		if (v86Emulator !== emulator) {
			return;
		}
		const name = (e.file_name || "asset").split("/").pop();
		if (e.lengthComputable && e.total > 0) {
			const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
			setVmState(`Downloading ${name} (${pct}%)`, "warn");
			setCliStatus(`$ downloading ${name} (${pct}%)...`, false);
		} else {
			setVmState(`Downloading ${name}...`, "warn");
			setCliStatus(`$ downloading ${name}...`, false);
		}
	});

	emulator.add_listener("download-error", (e) => {
		if (v86Emulator !== emulator) {
			return;
		}
		const file = (e && e.file_name) || "disk image";
		setVmState(`Download failed: ${file}`, "warn");
		overlayStatus.textContent = `Failed to download ${file}.`;
		if (CLI_MODE) {
			setCliStatus(`! failed to download ${file}.`, true);
		} else {
			bootOverlay.classList.remove("hidden");
		}
	});

	emulator.add_listener("emulator-ready", () => {
		if (v86Emulator !== emulator) {
			return;
		}
		setVmState("Booting...", "active");
		setCliStatus("$ booting linux kernel...", false);
	});

	emulator.add_listener("emulator-started", () => {
		if (v86Emulator !== emulator) {
			return;
		}
		setVmState("Running (v86)", "ok");
		captureMouseBtn.disabled = Boolean(config.disable_mouse);
		cadBtn.disabled = false;
		stopBtn.classList.remove("hidden");
		v86Screen.focus();
		if (CLI_MODE) {
			const textLayer = v86Screen.querySelector("div");
			if (textLayer && textLayer.textContent.trim()) {
				setCliStatus("", false);
			} else if (textLayer && typeof MutationObserver === "function") {
				const obs = new MutationObserver(() => {
					if (v86Emulator !== emulator) {
						obs.disconnect();
						return;
					}
					if (textLayer.textContent.trim()) {
						obs.disconnect();
						setCliStatus("", false);
					}
				});
				obs.observe(textLayer, { childList: true, characterData: true, subtree: true });
				window.setTimeout(() => {
					obs.disconnect();
					if (v86Emulator === emulator) {
						setCliStatus("", false);
					}
				}, 2200);
			} else {
				setCliStatus("", false);
			}
		}
	});
}

async function bootVm() {
	if (booting) {
		return;
	}

	const profile = currentProfile();
	booting = true;
	bootBtn.disabled = true;
	overlayBootBtn.disabled = true;

	try {
		await bootV86(profile);
	} catch (err) {
		const msg = err && err.message ? err.message : String(err);
		setVmState("Error", "warn");
		overlayStatus.textContent = `Boot failed: ${msg}`;
		setCliStatus(`! shell boot failed: ${msg}`, true);
	} finally {
		booting = false;
		updateUiForProfile();
	}
}

async function stopVm() {
	await destroyV86();
	setVmState("Stopped", "");
	bootBtn.textContent = "Boot VM";
	bootOverlay.classList.remove("hidden");
	updateUiForProfile();
}

profileSelect.addEventListener("change", () => {
	if (v86Emulator) {
		destroyV86().then(() => {
			setVmState("Idle", "");
			bootBtn.textContent = "Boot VM";
			bootOverlay.classList.remove("hidden");
			updateUiForProfile();
		});
		return;
	}
	bootOverlay.classList.remove("hidden");
	updateUiForProfile();
});

customImageInput.addEventListener("change", () => {
	updateUiForProfile();
});

v86Pane.addEventListener("click", () => {
	const sel = window.getSelection && window.getSelection();
	if (sel && sel.toString().length > 0) {
		return;
	}
	v86Screen.focus();
});

captureMouseBtn.addEventListener("click", () => {
	if (v86Emulator) {
		v86Emulator.lock_mouse();
		v86Screen.focus();
	}
});

cadBtn.addEventListener("click", () => {
	if (v86Emulator) {
		v86Emulator.keyboard_send_scancodes([0x1d, 0x38, 0x53, 0x9d, 0xb8, 0xd3]);
		v86Screen.focus();
	}
});

stopBtn.addEventListener("click", stopVm);
bootBtn.addEventListener("click", bootVm);
overlayBootBtn.addEventListener("click", bootVm);
window.addEventListener("focus", () => {
	if (CLI_MODE && v86Screen) {
		v86Screen.focus();
	}
});

async function saveAndStopV86() {
	let stateBytes = 0;
	if (CLI_VM_DB && v86Emulator && typeof v86Emulator.save_state === "function") {
		try {
			const stateBuf = await v86Emulator.save_state();
			if (stateBuf && typeof stateBuf.byteLength === "number") {
				await vmDbPut(CLI_VM_DB, "state", stateBuf);
				stateBytes = stateBuf.byteLength;
			}
		} catch (err) {
			console.warn("VM save_state failed:", err);
		}
	}
	await destroyV86();
	return stateBytes;
}

function notifyParentVmExit(stateBytes) {
	if (window.parent && window.parent !== window) {
		window.parent.postMessage(
			{ type: "carnsi-vm-exit", vmId: CLI_VM_ID, stateBytes: stateBytes || 0 },
			TRUSTED_ORIGIN
		);
	} else {
		window.close();
		window.setTimeout(() => {
			if (!window.closed) {
				setCliStatus("$ VM shut down. Close this tab when ready.", false);
			}
		}, 100);
	}
}

function screenLineIsCommand(cmdName) {
	const textLayer = v86Screen && v86Screen.querySelector("div");
	if (!textLayer) {
		return false;
	}
	const lines = (textLayer.textContent || "").split(/\r?\n/);
	const pattern = new RegExp("(?:^|[$#%>]\\s+)" + cmdName + "$");
	for (let i = lines.length - 1; i >= 0; i--) {
		const line = lines[i].trimEnd();
		if (!line.trim()) {
			continue;
		}
		return pattern.test(line);
	}
	return false;
}

function screenLineIsExitCommand() {
	return screenLineIsCommand("exit");
}

function isCliHelpOpen() {
	return Boolean(cliHelpPanel && !cliHelpPanel.classList.contains("hidden"));
}

function renderCliHelpPanel() {
	if (!cliHelpBody || !cliHelpTitle) {
		return;
	}
	const profileKey = PROFILES[profileSelect.value] ? profileSelect.value : "v86-linux";
	const profile = PROFILES[profileKey];
	const sections = VM_HELP_COMMANDS[profileKey] || VM_HELP_COMMANDS["v86-linux"];
	const vmLabel = CLI_VM_NAME ? `${CLI_VM_NAME} — ` : "";
	cliHelpTitle.textContent = `${vmLabel}${profile.label} Commands`;
	cliHelpBody.textContent = "";

	for (const section of sections) {
		const secEl = document.createElement("div");
		secEl.className = "cli-help-section";

		const titleEl = document.createElement("div");
		titleEl.className = "cli-help-section-title";
		titleEl.textContent = section.title;
		secEl.appendChild(titleEl);

		for (const [cmd, desc] of section.items) {
			const rowEl = document.createElement("div");
			rowEl.className = "cli-help-row";

			const cmdEl = document.createElement("span");
			cmdEl.className = "cli-help-cmd";
			cmdEl.textContent = cmd;

			const descEl = document.createElement("span");
			descEl.className = "cli-help-desc";
			descEl.textContent = desc;

			rowEl.appendChild(cmdEl);
			rowEl.appendChild(descEl);
			secEl.appendChild(rowEl);
		}

		cliHelpBody.appendChild(secEl);
	}
}

function setCliHelpOpen(open) {
	if (!cliHelpPanel) {
		return;
	}
	if (open) {
		renderCliHelpPanel();
		cliHelpPanel.classList.remove("hidden");
	} else {
		cliHelpPanel.classList.add("hidden");
		if (v86Screen) {
			v86Screen.focus();
		}
	}
}

if (cliHelpCloseBtn) {
	cliHelpCloseBtn.addEventListener("click", () => {
		setCliHelpOpen(false);
	});
}

async function clearGuestInputLine() {
	if (v86Emulator && typeof v86Emulator.keyboard_send_scancodes === "function") {
		try {
			// Send Ctrl+U to clear the typed command from the guest shell prompt.
			v86Emulator.keyboard_send_scancodes([0x1d, 0x16, 0x96, 0x9d]);
			await new Promise((resolve) => window.setTimeout(resolve, 60));
		} catch (_err) {
			// Ignore keyboard reset errors
		}
	}
}

async function exitAndShutdownVm() {
	if (exitingVm) {
		return;
	}
	exitingVm = true;
	setCliHelpOpen(false);
	setVmState("Shutting down...", "warn");
	setCliStatus(
		CLI_VM_NAME
			? `$ exiting and shutting down ${CLI_VM_NAME}...`
			: "$ exiting and shutting down VM...",
		false
	);
	if (CLI_VM_DB) {
		// Clear the typed "exit" command so a restored snapshot starts at a clean prompt.
		await clearGuestInputLine();
	}
	const stateBytes = await saveAndStopV86();
	setVmState("Stopped", "");
	notifyParentVmExit(stateBytes);
}

window.addEventListener(
	"keydown",
	(e) => {
		if (!v86Emulator || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "c") {
			return;
		}
		const sel = window.getSelection && window.getSelection();
		if (sel && sel.toString().length > 0) {
			e.stopPropagation();
			e.stopImmediatePropagation();
		}
	},
	true
);

if (CLI_MODE) {
	window.addEventListener(
		"keydown",
		(e) => {
			if (isCliHelpOpen()) {
				const k = e.key.toLowerCase();
				if (e.key === "Escape" || e.key === "Enter" || k === "q") {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					setCliHelpOpen(false);
				} else if (e.key !== "ArrowUp" && e.key !== "ArrowDown" && e.key !== "PageUp" && e.key !== "PageDown") {
					e.stopPropagation();
					e.stopImmediatePropagation();
				}
				return;
			}
			if (!v86Emulator || exitingVm) {
				return;
			}
			if (e.key === "Enter") {
				const shouldExit = cliLineDirty
					? screenLineIsExitCommand()
					: cliLineBuffer.trim() === "exit";
				const shouldHelp = !shouldExit && (cliLineDirty
					? screenLineIsCommand("help")
					: cliLineBuffer.trim() === "help");
				cliLineBuffer = "";
				cliLineDirty = false;
				if (shouldExit) {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					exitAndShutdownVm();
				} else if (shouldHelp) {
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					clearGuestInputLine();
					setCliHelpOpen(true);
				}
				return;
			}
			if (e.ctrlKey || e.metaKey || e.altKey) {
				const k = e.key.toLowerCase();
				if (e.ctrlKey && (k === "c" || k === "u" || k === "d")) {
					cliLineBuffer = "";
					cliLineDirty = false;
				} else if (k === "w" || k === "k" || k === "a" || k === "e") {
					cliLineDirty = true;
				}
				return;
			}
			if (e.key === "Backspace") {
				if (!cliLineDirty) {
					cliLineBuffer = cliLineBuffer.slice(0, -1);
				}
				return;
			}
			if (
				e.key === "ArrowUp" ||
				e.key === "ArrowDown" ||
				e.key === "ArrowLeft" ||
				e.key === "ArrowRight" ||
				e.key === "Tab" ||
				e.key === "Home" ||
				e.key === "End"
			) {
				cliLineDirty = true;
				return;
			}
			if (e.key.length === 1 && !cliLineDirty) {
				cliLineBuffer += e.key;
			}
		},
		true
	);
}

window.addEventListener("message", async (e) => {
	if (e.source !== window.parent) {
		return;
	}
	if (!IS_OPAQUE_ORIGIN && e.origin !== window.location.origin) {
		return;
	}
	const data = e && e.data;
	if (!data || data.type !== "carnsi-vm-control" || data.cmd !== "save-and-stop") {
		return;
	}
	const stateBytes = await saveAndStopV86();
	if (window.parent && window.parent !== window) {
		window.parent.postMessage(
			{ type: "carnsi-vm-saved", vmId: CLI_VM_ID, stateBytes },
			TRUSTED_ORIGIN
		);
	}
});

if (CLI_MODE) {
	profileSelect.value = PROFILES[CLI_VM_PROFILE] ? CLI_VM_PROFILE : "v86-linux";
	updateUiForProfile();
	setCliStatus("$ starting linux shell...", false);
	bootVm();
} else {
	updateUiForProfile();
}
