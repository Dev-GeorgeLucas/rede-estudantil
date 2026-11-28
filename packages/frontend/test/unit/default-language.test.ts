/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { runInNewContext } from 'node:vm';
import { describe, expect, test, vi } from 'vitest';
import { defaultLanguage, languages } from 'i18n/const';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const loaders = [
	['frontend', readFileSync(resolve(import.meta.dirname, '../../public/loader/boot.js'), 'utf8')],
	['embed', readFileSync(resolve(import.meta.dirname, '../../../frontend-embed/public/loader/boot.js'), 'utf8')],
] as const;

async function boot(source: string, browserLanguage: string, savedLanguage: string | null) {
	const storage = new Map([['themeId', 'personal-theme']]);
	if (savedLanguage !== null) storage.set('lang', savedLanguage);
	const root = { lang: defaultLanguage, style: { setProperty: vi.fn() }, classList: { add: vi.fn() } };
	const currentLocation = new URL('http://ifeed.test/signup/invitation/fictional-code');
	await runInNewContext(source, {
		LANGS: [...languages], CLIENT_ENTRY: 'scripts/entry.js',
		navigator: { language: browserLanguage },
		location: currentLocation,
		window: { location: currentLocation, addEventListener: vi.fn() },
		document: { readyState: 'loading', documentElement: root, head: { children: [] } },
		localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
		URL, URLSearchParams, console,
	});
	return { storage, root };
}

describe.each(loaders)('%s initial language', (_name, source) => {
	test.each(['en-US', 'en', 'ja-JP', 'es-ES', 'pt-PT'])('opens in pt-BR without a saved choice, even with browser %s', async browserLanguage => {
		const { storage, root } = await boot(source, browserLanguage, null);
		expect(storage.get('lang')).toBe('pt-BR');
		expect(root.lang).toBe('pt-BR');
		expect(storage.get('themeId')).toBe('personal-theme');
	});
	test.each(['en-US', 'ja-JP', 'es-ES', 'pt-PT', 'pt-BR'])('preserves the saved supported language %s and exposes it to assistive technology', async savedLanguage => {
		const { storage, root } = await boot(source, 'en-US', savedLanguage);
		expect(storage.get('lang')).toBe(savedLanguage);
		expect(root.lang).toBe(savedLanguage);
	});
	test.each(['', 'null', 'unsupported-language'])('recovers from invalid saved language %j without clearing other preferences', async savedLanguage => {
		const { storage, root } = await boot(source, 'en-US', savedLanguage);
		expect(storage.get('lang')).toBe('pt-BR');
		expect(root.lang).toBe('pt-BR');
		expect(storage.get('themeId')).toBe('personal-theme');
	});
});
