/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const INVITE_BATCH_LIMIT = 100;
export const INVITE_LIFETIME = 7 * 24 * 60 * 60 * 1000;
export const INVITE_SEND_COOLDOWN = 60 * 1000;
export const INVITE_SEND_LEASE = 5 * 60 * 1000;

// Keep opaque tokens unchanged; never let null/undefined become an unfiltered ORM lookup.
export function isSignupConfirmationCode(value: unknown): value is string {
	return typeof value === 'string' && value.length <= 128 && value.trim().length > 0;
}

// IFSC mailboxes are case insensitive. Do not strip dots or plus suffixes:
// the address authorized by the administrator must match the signup address.
export function normalizeInstitutionalEmail(value: string): string {
	const email = value.trim().toLowerCase();
	if (email.length > 128 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(email)) throw new Error('INVALID_INSTITUTIONAL_EMAIL');
	const local = email.split('@')[0];
	if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) throw new Error('INVALID_INSTITUTIONAL_EMAIL');
	return email;
}

export function normalizeSignupDomains(values: string[]): string[] {
	if (values.length > 20) throw new Error('INVALID_SIGNUP_DOMAINS');
	return [...new Set(values.map(value => value.trim().toLowerCase()).filter(Boolean).map(domain => {
		if (domain.length > 253 || !domain.includes('.') || domain.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) throw new Error('INVALID_SIGNUP_DOMAINS');
		return domain;
	}))];
}

export function isAllowedSignupEmail(email: string, domains: string[]): boolean {
	try {
		return domains.includes(normalizeInstitutionalEmail(email).split('@')[1]);
	} catch {
		return false;
	}
}
