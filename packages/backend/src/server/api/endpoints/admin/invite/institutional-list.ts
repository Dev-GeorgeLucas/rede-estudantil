/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { InstitutionalInviteService, InstitutionalInviteError } from '@/core/InstitutionalInviteService.js';
import { institutionalInviteSchema, institutionalInviteErrors } from '@/models/json-schema/institutional-invite.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:admin:invite-codes',

	errors: institutionalInviteErrors,
	res: { type: 'array', optional: false, nullable: false, items: institutionalInviteSchema },
} as const;

export const paramDef = {
	type: 'object',
	properties: { untilId: { type: 'string', format: 'misskey:id' }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private institutionalInviteService: InstitutionalInviteService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.institutionalInviteService.list(ps.untilId, ps.limit);
			} catch (error) {
				if (error instanceof InstitutionalInviteError) throw new ApiError(meta.errors[error.code]);
				throw error;
			}
		});
	}
}
