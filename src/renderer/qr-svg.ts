import { renderSVG } from 'uqr';

/**
 * Renders the text as a QR code. The card stays black-on-white on purpose:
 * a theme-coloured or transparent QR stops scanning in dark mode.
 */
export function buildQrSvg(text: string): string {
	const value = text.trim();
	if (value === '') {
		throw new Error('empty QR text');
	}
	return renderSVG(value, {
		ecc: 'M',
		// Four modules of quiet zone, the minimum the QR spec asks for.
		border: 4,
		pixelSize: 4,
		whiteColor: '#ffffff',
		blackColor: '#000000',
	});
}
