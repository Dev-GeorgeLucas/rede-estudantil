/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import type { FastifyReply } from 'fastify';
import type { Config } from '@/config.js';
import type { MiLocalUser } from '@/models/User.js';
import type { MiMeta, UsersRepository, UserProfilesRepository, UserSecurityKeysRepository, SigninsRepository } from '@/models/_.js';
import type { IdService } from '@/core/IdService.js';
import type { WebAuthnService } from '@/core/WebAuthnService.js';
import type { UserAuthService } from '@/core/UserAuthService.js';
import type { CaptchaService } from '@/core/CaptchaService.js';
import type { LoggerService } from '@/core/LoggerService.js';
import { SigninApiService } from '@/server/api/SigninApiService.js';
import type { RateLimiterService } from '@/server/api/RateLimiterService.js';
import type { SigninService } from '@/server/api/SigninService.js';
import { getIpHash } from '@/misc/get-ip-hash.js';

describe('SigninApiService shared-network limits', () => {
	const config = { enableIpRateLimit: true } as Config;
	const users = mockDeep<UsersRepository>();
	const profiles = mockDeep<UserProfilesRepository>();
	const keys = mockDeep<UserSecurityKeysRepository>();
	const history = mockDeep<SigninsRepository>();
	const limiter = mockDeep<RateLimiterService>();
	const signin = mockDeep<SigninService>();
	const userAuth = mockDeep<UserAuthService>();
	const passwordHash = bcrypt.hashSync('fictitious-password', 4);
	let service: SigninApiService;
	let user: MiLocalUser;

	function request(body: { username: string; password?: unknown; token?: string }, ip = '192.0.2.1') {
		return { body, ip, headers: {} } as Parameters<SigninApiService['signin']>[0];
	}

	function reply() {
		const reply = mockDeep<FastifyReply>();
		reply.code.mockReturnValue(reply);
		return reply;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		config.enableIpRateLimit = true;
		user = { id: 'fictitious-user-id', usernameLower: 'student', host: null, isSuspended: false } as MiLocalUser;
		users.findOneBy.mockImplementation(async () => user);
		profiles.findOneByOrFail.mockResolvedValue({ password: passwordHash, twoFactorEnabled: false } as Awaited<ReturnType<typeof profiles.findOneByOrFail>>);
		keys.countBy.mockResolvedValue(0);
		limiter.limit.mockReset();
		limiter.limit.mockResolvedValue(null);
		userAuth.twoFactorAuthenticate.mockReset();
		signin.signin.mockReturnValue({ finished: true, id: user.id, i: 'fictitious-token' });
		service = new SigninApiService(
			config, {} as MiMeta, users, profiles, keys, history,
			mockDeep<LoggerService>(), mockDeep<IdService>(), limiter, signin,
			userAuth, mockDeep<WebAuthnService>(), mockDeep<CaptchaService>(),
		);
	});

	it('allows the username step followed immediately by a valid password', async () => {
		const first = reply();
		expect(await service.signin(request({ username: 'student' }), first)).toMatchObject({ finished: false });
		expect(first.code).toHaveBeenCalledWith(200);
		expect(limiter.limit).toHaveBeenCalledTimes(1);
		const second = reply();
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password' }), second)).toMatchObject({ finished: true });
		expect(signin.signin).toHaveBeenCalledTimes(1);
		expect(limiter.limit).toHaveBeenLastCalledWith(
			{ key: 'signin-account', duration: 3600000, max: 10, minInterval: 1000 },
			`${getIpHash('192.0.2.1')}:${user.id}`,
		);
	});

	it('allows different students behind the same IP without a shared one-second lock', async () => {
		for (let index = 0; index < 20; index++) {
			user = { ...user, id: `fictitious-student-${index}` };
			await service.signin(request({ username: `student${index}` }), reply());
			await service.signin(request({ username: `student${index}`, password: 'fictitious-password' }), reply());
		}
		expect(signin.signin).toHaveBeenCalledTimes(20);
		const networkCalls = limiter.limit.mock.calls.filter(([rule]) => rule.key === 'signin-ip');
		expect(networkCalls).toHaveLength(40);
		for (const [rule, actor] of networkCalls) {
			expect(rule).toEqual({ key: 'signin-ip', duration: 3600000, max: 600 });
			expect(actor).toBe(getIpHash('192.0.2.1'));
		}
		const accountActors = limiter.limit.mock.calls.filter(([rule]) => rule.key === 'signin-account').map(([, actor]) => actor);
		expect(new Set(accountActors).size).toBe(20);
	});

	it('stops excessive network requests before looking up an account', async () => {
		limiter.limit.mockResolvedValue({ code: 'RATE_LIMIT_EXCEEDED' } as NonNullable<Awaited<ReturnType<RateLimiterService['limit']>>>);
		const response = reply();
		expect(await service.signin(request({ username: 'student' }), response)).toMatchObject({ error: { code: 'TOO_MANY_AUTHENTICATION_FAILURES' } });
		expect(response.code).toHaveBeenCalledWith(429);
		expect(users.findOneBy).not.toHaveBeenCalled();
		expect(signin.signin).not.toHaveBeenCalled();
	});

	it('blocks the limited account without preventing another student from signing in', async () => {
		limiter.limit.mockImplementation(async (rule, actor) => rule.key === 'signin-account' && actor.endsWith(':fictitious-user-id')
			? { code: 'BRIEF_REQUEST_INTERVAL' } as NonNullable<Awaited<ReturnType<RateLimiterService['limit']>>>
			: null);
		const response = reply();
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password' }), response)).toMatchObject({ error: { code: 'TOO_MANY_AUTHENTICATION_FAILURES' } });
		expect(response.code).toHaveBeenCalledWith(429);
		expect(signin.signin).not.toHaveBeenCalled();
		user = { ...user, id: 'another-fictitious-student' };
		expect(await service.signin(request({ username: 'another', password: 'fictitious-password' }), reply())).toMatchObject({ finished: true });
	});

	it('uses the canonical account ID for case variations and separates source networks', async () => {
		await service.signin(request({ username: 'STUDENT', password: 'fictitious-password' }), reply());
		await service.signin(request({ username: 'student', password: 'fictitious-password' }), reply());
		await service.signin(request({ username: 'student', password: 'fictitious-password' }, '192.0.2.2'), reply());
		const actors = limiter.limit.mock.calls.filter(([rule]) => rule.key === 'signin-account').map(([, actor]) => actor);
		expect(actors[0]).toBe(actors[1]);
		expect(actors[2]).not.toBe(actors[0]);
	});

	it('keeps password validation and failed-signin history', async () => {
		const response = reply();
		expect(await service.signin(request({ username: 'student', password: 'wrong-fictitious-password' }), response)).toMatchObject({ error: { id: '932c904e-9460-45b7-9ce6-7ed33be7eb2c' } });
		expect(response.code).toHaveBeenCalledWith(403);
		expect(history.insert).toHaveBeenCalledWith(expect.objectContaining({ userId: user.id, success: false }));
		expect(signin.signin).not.toHaveBeenCalled();
	});

	it('does not consume account attempts for unknown, suspended or malformed requests', async () => {
		await service.signin(request({ username: 'student', password: 123 }), reply());
		user = { ...user, isSuspended: true };
		await service.signin(request({ username: 'student', password: 'fictitious-password' }), reply());
		users.findOneBy.mockResolvedValue(null);
		await service.signin(request({ username: 'missing', password: 'fictitious-password' }), reply());
		expect(limiter.limit.mock.calls.every(([rule]) => rule.key === 'signin-ip')).toBe(true);
		expect(signin.signin).not.toHaveBeenCalled();
	});

	it('preserves the password and TOTP steps and their authentication limit', async () => {
		profiles.findOneByOrFail.mockResolvedValue({ password: passwordHash, twoFactorEnabled: true } as Awaited<ReturnType<typeof profiles.findOneByOrFail>>);
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password' }), reply())).toMatchObject({ finished: false, next: 'totp' });
		expect(signin.signin).not.toHaveBeenCalled();
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password', token: '123456' }), reply())).toMatchObject({ finished: true });
		expect(userAuth.twoFactorAuthenticate).toHaveBeenCalledWith(expect.objectContaining({ twoFactorEnabled: true }), '123456');
		expect(limiter.limit.mock.calls.filter(([rule]) => rule.key === 'signin-account')).toHaveLength(2);
	});

	it('does not authenticate an invalid TOTP or bypass a limited credential step', async () => {
		profiles.findOneByOrFail.mockResolvedValue({ password: passwordHash, twoFactorEnabled: true } as Awaited<ReturnType<typeof profiles.findOneByOrFail>>);
		userAuth.twoFactorAuthenticate.mockRejectedValue(new Error('Fictitious invalid TOTP'));
		const response = reply();
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password', token: '000000' }), response)).toMatchObject({ error: { id: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f' } });
		expect(response.code).toHaveBeenCalledWith(403);
		expect(signin.signin).not.toHaveBeenCalled();
		userAuth.twoFactorAuthenticate.mockClear();
		limiter.limit.mockImplementation(async rule => rule.key === 'signin-account'
			? { code: 'RATE_LIMIT_EXCEEDED' } as NonNullable<Awaited<ReturnType<RateLimiterService['limit']>>>
			: null);
		expect(await service.signin(request({ username: 'student', password: 'fictitious-password', token: '123456' }), reply())).toMatchObject({ error: { code: 'TOO_MANY_AUTHENTICATION_FAILURES' } });
		expect(userAuth.twoFactorAuthenticate).not.toHaveBeenCalled();
	});

	it('preserves the existing disabled-IP-limit configuration', async () => {
		config.enableIpRateLimit = false;
		await service.signin(request({ username: 'student', password: 'fictitious-password' }), reply());
		expect(limiter.limit).not.toHaveBeenCalled();
		expect(signin.signin).toHaveBeenCalledTimes(1);
	});
});
