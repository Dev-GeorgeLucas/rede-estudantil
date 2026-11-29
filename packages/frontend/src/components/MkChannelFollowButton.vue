<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<button
	class="_button"
	:class="[$style.root, { [$style.wait]: wait, [$style.active]: isFollowing, [$style.full]: full }]"
	:disabled="wait"
	:aria-label="isFollowing ? i18n.ts._community.leave : i18n.ts._community.join"
	:aria-pressed="!!isFollowing"
	@click="onClick"
>
	<template v-if="!wait">
		<template v-if="isFollowing">
			<span v-if="full" :class="$style.text">{{ i18n.ts._community.leave }}</span><i class="ti ti-minus"></i>
		</template>
		<template v-else>
			<span v-if="full" :class="$style.text">{{ i18n.ts._community.join }}</span><i class="ti ti-plus"></i>
		</template>
	</template>
	<template v-else>
		<span v-if="full" :class="$style.text">{{ i18n.ts.processing }}</span><MkLoading :em="true"/>
	</template>
</button>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { pleaseLogin } from '@/utility/please-login.js';
import * as os from '@/os.js';
import { globalEvents } from '@/events.js';

const props = withDefaults(defineProps<{
	channel: Misskey.entities.Channel;
	full?: boolean;
}>(), {
	full: false,
});

const emit = defineEmits<{ (event: 'change', following: boolean): void }>();
const isFollowing = ref(props.channel.isFollowing);
watch(() => [props.channel.id, props.channel.isFollowing] as const, () => {
	isFollowing.value = props.channel.isFollowing;
});
const wait = ref(false);

async function onClick() {
	if (wait.value) return;
	wait.value = true;
	const channelId = props.channel.id;

	try {
		if (!await pleaseLogin() || props.channel.id !== channelId) return;
		const following = !isFollowing.value;
		await misskeyApi(following ? 'channels/follow' : 'channels/unfollow', { channelId });
		globalEvents.emit('channelParticipationChanged');
		if (props.channel.id !== channelId) return;
		isFollowing.value = following;
		emit('change', following);
	} catch {
		await os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	} finally {
		wait.value = false;
	}
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: inline-block;
	font-weight: bold;
	color: var(--MI_THEME-accent);
	border: solid 1px var(--MI_THEME-accent);
	padding: 0;
	height: 44px;
	font-size: 16px;
	border-radius: 32px;
	background: var(--MI_THEME-panel);

	&.full {
		padding: 0 8px 0 12px;
		font-size: 14px;
	}

	&:not(.full) {
		width: 44px;
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 2px;
	}

	&:hover {
		//background: mix($primary, #fff, 20);
	}

	&:active {
		//background: mix($primary, #fff, 40);
	}

	&.active {
		color: var(--MI_THEME-fgOnAccent);
		background: var(--MI_THEME-accent);

		&:hover {
			background: hsl(from var(--MI_THEME-accent) h s calc(l + 10));
			border-color: hsl(from var(--MI_THEME-accent) h s calc(l + 10));
		}

		&:active {
			background: hsl(from var(--MI_THEME-accent) h s calc(l - 10));
			border-color: hsl(from var(--MI_THEME-accent) h s calc(l - 10));
		}
	}

	&.wait {
		cursor: wait !important;
		opacity: 0.7;
	}
}

.text {
	margin-right: 6px;
}
</style>
