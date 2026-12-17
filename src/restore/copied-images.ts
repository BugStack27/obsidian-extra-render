/**
 * Remembers images copied from a block so the copy can be recognized again
 * when it is pasted. Other plugins may re-encode the pasted image (for
 * example to WebP) and strip its metadata, so the block payload is matched
 * by the clipboard bytes instead of inside the image file.
 */

export interface CopiedImageRecord {
	payload: string;
	fingerprint: string;
	at: number;
}

const RECENT_LIMIT = 5;
const TTL_MS = 10 * 60 * 1000;

let recent: CopiedImageRecord[] = [];

/** Stable content fingerprint: byte length plus an FNV-1a 32-bit hash. */
export function fingerprintBytes(bytes: Uint8Array): string {
	let hash = 0x811c9dc5;
	for (let index = 0; index < bytes.length; index++) {
		hash ^= bytes[index] ?? 0;
		hash = Math.imul(hash, 0x01000193);
	}
	return `${bytes.length}:${(hash >>> 0).toString(16)}`;
}

function prune(now: number): void {
	recent = recent.filter(
		(record) => now - record.at <= TTL_MS,
	);
	while (recent.length > RECENT_LIMIT) {
		recent.shift();
	}
}

/** Records a block payload together with the PNG bytes copied to the clipboard. */
export async function rememberCopiedImage(
	payload: string,
	png: Blob,
): Promise<void> {
	try {
		const bytes = new Uint8Array(await png.arrayBuffer());
		const now = Date.now();
		prune(now);
		recent.push({ payload, fingerprint: fingerprintBytes(bytes), at: now });
	} catch {
		// Matching is best-effort; a failed read leaves restore to PNG metadata.
	}
}

/**
 * Returns the block payload when `file` carries the same bytes as a recently
 * copied block image; null otherwise.
 */
export async function matchCopiedImage(file: Blob): Promise<string | null> {
	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await file.arrayBuffer());
	} catch {
		return null;
	}
	const fingerprint = fingerprintBytes(bytes);
	const now = Date.now();
	prune(now);
	for (let index = recent.length - 1; index >= 0; index--) {
		const record = recent[index];
		if (record && record.fingerprint === fingerprint) {
			return record.payload;
		}
	}
	return null;
}

export function clearCopiedImages(): void {
	recent = [];
}
