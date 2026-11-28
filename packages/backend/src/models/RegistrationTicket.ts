/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PrimaryColumn, Entity, Index, Column, ManyToOne, JoinColumn, OneToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

@Entity('registration_ticket')
@Index('IDX_registration_ticket_active_recipient', ['recipientEmail'], { unique: true, where: '"recipientEmail" IS NOT NULL AND "usedById" IS NULL AND "revokedAt" IS NULL' })
export class MiRegistrationTicket {
	@PrimaryColumn(id())
	public id: string;

	@Index({ unique: true })
	@Column('varchar', {
		length: 64,
	})
	public code: string;

	@Column('timestamp with time zone', {
		nullable: true,
	})
	public expiresAt: Date | null;

	@ManyToOne(() => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public createdBy: MiUser | null;

	@Index()
	@Column({
		...id(),
		nullable: true,
	})
	public createdById: MiUser['id'] | null;

	@OneToOne(() => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public usedBy: MiUser | null;

	@Index()
	@Column({
		...id(),
		nullable: true,
	})
	public usedById: MiUser['id'] | null;

	@Column('timestamp with time zone', {
		nullable: true,
	})
	public usedAt: Date | null;

	@Column('varchar', {
		length: 32,
		nullable: true,
	})
	public pendingUserId: string | null;

	@Column('varchar', { length: 128, nullable: true })
	public recipientEmail: string | null;

	@Column('varchar', { length: 16, nullable: true })
	public deliveryStatus: 'pending' | 'sending' | 'sent' | 'failed' | null;

	@Column('timestamp with time zone', { nullable: true })
	public deliveryAttemptAt: Date | null;

	@Column('timestamp with time zone', { nullable: true })
	public sentAt: Date | null;

	@Column('timestamp with time zone', { nullable: true })
	public revokedAt: Date | null;
}
