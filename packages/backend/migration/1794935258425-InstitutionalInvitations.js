/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class InstitutionalInvitations1794935258425 {
	name = 'InstitutionalInvitations1794935258425';

	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "institutionalSignupEnabled" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "signupEmailDomains" character varying(253) array NOT NULL DEFAULT '{aluno.ifsc.edu.br}'`);
		await queryRunner.query(`ALTER TABLE "user_pending" ADD "institutional" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "registration_ticket" ADD "recipientEmail" character varying(128)`);
		await queryRunner.query(`ALTER TABLE "registration_ticket" ADD "deliveryStatus" character varying(16)`);
		await queryRunner.query(`ALTER TABLE "registration_ticket" ADD "deliveryAttemptAt" TIMESTAMP WITH TIME ZONE`);
		await queryRunner.query(`ALTER TABLE "registration_ticket" ADD "sentAt" TIMESTAMP WITH TIME ZONE`);
		await queryRunner.query(`ALTER TABLE "registration_ticket" ADD "revokedAt" TIMESTAMP WITH TIME ZONE`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_registration_ticket_active_recipient" ON "registration_ticket" ("recipientEmail") WHERE "recipientEmail" IS NOT NULL AND "usedById" IS NULL AND "revokedAt" IS NULL`);
	}

	async down(queryRunner) {
		await queryRunner.query(`DROP INDEX "IDX_registration_ticket_active_recipient"`);
		for (const column of ['revokedAt', 'sentAt', 'deliveryAttemptAt', 'deliveryStatus', 'recipientEmail']) {
			await queryRunner.query(`ALTER TABLE "registration_ticket" DROP COLUMN "${column}"`);
		}
		await queryRunner.query(`ALTER TABLE "user_pending" DROP COLUMN "institutional"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "signupEmailDomains"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "institutionalSignupEnabled"`);
	}
}
