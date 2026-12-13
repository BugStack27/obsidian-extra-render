/**
 * Minimal PNG text-chunk writer. Exported PNGs carry the fence source and
 * params so the image stays self-describing: viewers ignore the chunk, and the
 * block can be reconstructed from the file later.
 */

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
	if (!crcTable) {
		crcTable = new Uint32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) {
				c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			}
			crcTable[n] = c >>> 0;
		}
	}
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function isPng(bytes: Uint8Array): boolean {
	return (
		bytes.length > 8 &&
		PNG_SIGNATURE.every((value, index) => bytes[index] === value)
	);
}

/** Byte offset of the chunk header for `type`, or -1. */
function findChunk(bytes: Uint8Array, type: string): number {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let offset = 8;
	while (offset + 12 <= bytes.length) {
		const length = view.getUint32(offset);
		const name = String.fromCharCode(
			bytes[offset + 4] ?? 0,
			bytes[offset + 5] ?? 0,
			bytes[offset + 6] ?? 0,
			bytes[offset + 7] ?? 0,
		);
		if (name === type) {
			return offset;
		}
		offset += 12 + length;
	}
	return -1;
}

/** Builds an uncompressed UTF-8 `iTXt` chunk (keyword\0 + flags + text). */
function buildItxtChunk(keyword: string, text: string): Uint8Array {
	const encoder = new TextEncoder();
	const key = encoder.encode(keyword);
	const body = encoder.encode(text);

	const data = new Uint8Array(key.length + 5 + body.length);
	let cursor = 0;
	data.set(key, cursor);
	cursor += key.length;
	data[cursor++] = 0; // keyword terminator
	data[cursor++] = 0; // compression flag: uncompressed
	data[cursor++] = 0; // compression method
	data[cursor++] = 0; // empty language tag + terminator
	data[cursor++] = 0; // empty translated keyword + terminator
	data.set(body, cursor);

	const chunk = new Uint8Array(4 + 4 + data.length + 4);
	const view = new DataView(chunk.buffer);
	view.setUint32(0, data.length);
	chunk.set(encoder.encode('iTXt'), 4);
	chunk.set(data, 8);
	view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
	return chunk;
}

/**
 * Returns a copy of the PNG with `text` stored under `keyword`. Non-PNG input
 * and chunks longer than `limit` are returned untouched.
 */
export function writePngText(
	png: ArrayBuffer,
	keyword: string,
	text: string,
	limit = 100_000,
): ArrayBuffer {
	const bytes = new Uint8Array(png);
	if (!isPng(bytes) || text.length > limit) {
		return png;
	}
	const iend = findChunk(bytes, 'IEND');
	if (iend < 0) {
		return png;
	}
	const chunk = buildItxtChunk(keyword, text);
	const out = new Uint8Array(bytes.length + chunk.length);
	out.set(bytes.subarray(0, iend), 0);
	out.set(chunk, iend);
	out.set(bytes.subarray(iend), iend + chunk.length);
	return out.buffer;
}
