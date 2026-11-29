<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div lang="pt-BR" :class="$style.page">
	<header :class="$style.header">
		<a href="/ifeed" :class="$style.brand" aria-label="IFEED, apresentação"><img src="/static-assets/ifeed-v1/symbol.svg" alt="" width="25" height="25"/>ifeed</a>
		<a href="/ifeed" :class="$style.back">Conheça a IFEED <i class="ti ti-arrow-up-right" aria-hidden="true"></i></a>
	</header>
	<main>
	<article :class="$style.paper">
		<p :class="$style.version">Minuta do piloto · 25 de novembro de 2026</p>
		<h1>{{ title }}</h1>
		<slot></slot>
		<h2>Fale com a equipe</h2>
		<p>Envie sua dúvida, contestação ou solicitação sobre dados a <a href="mailto:george.llp31@aluno.ifsc.edu.br">george.llp31@aluno.ifsc.edu.br</a>. Descreva o pedido e, se for relevante, indique seu nome de usuário ou o link da publicação. Preserve sua senha e seus códigos de acesso.</p>

	</article>
</main>
	<footer :class="$style.footer"><p>IFEED · Projeto estudantil de Chapecó</p><nav aria-label="Documentos da rede"><a href="/termos-de-uso">Termos de uso</a><a href="/privacidade">Privacidade</a></nav></footer>
</div>
</template>

<script setup lang="ts">
import { definePage } from '@/page.js';

const props = defineProps<{ title: string }>();
definePage(() => ({ title: props.title, icon: null }));
</script>

<style module lang="scss">
@use './typography.scss';

.page {
	--MI-fontHeading: 'Stack Sans Text', sans-serif;
	height: 100dvh;
	overflow-y: auto;
	background: #0b0c0b;
	color: #f4f5f1;
	font-family: 'Stack Sans Text', sans-serif;
	line-height: 1.75;
	overflow-wrap: anywhere;
	* { box-sizing: border-box; }
	a:focus-visible { outline: 2px solid #a3d8ac; outline-offset: 5px; }
}
.header, .footer {
	width: min(1060px, calc(100% - 48px));
	margin-inline: auto;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 24px;
}
.header { min-height: 88px; }
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 27px; font-weight: 600; letter-spacing: -.06em; }
.back { display: inline-flex; align-items: center; gap: 12px; min-height: 44px; font-size: 13px; color: #c3c8c3; }
.paper {
	max-width: 740px;
	padding: 60px 24px 100px;
	margin: auto;
	font-size: 16px;
	h1, h2 { font-family: inherit; font-weight: 450; line-height: 1.18; }
	h1 { font-size: clamp(40px, 5vw, 64px); letter-spacing: -.055em; margin: 14px 0 55px; }
	h2 { margin: 48px 0 14px; font-size: 24px; letter-spacing: -.025em; }
	p { color: #aeb5ae; margin-block: 14px; }
	a { color: #dae9da; text-decoration: underline; text-underline-offset: .22em; }
	.version { margin: 0; font-size: 12px; color: #a2a7a2; }
}
.footer {
	border-top: 1px solid #2b2e2b;
	padding-block: 30px 45px;
	font-size: 12px;
	color: #a2a7a2;
	flex-wrap: wrap;
	p { margin: 0; }
	nav { display: flex; gap: 24px; }
	a { padding-block: 12px; }
}
@media (max-width: 640px) {
	.paper { padding-top: 36px; padding-bottom: 65px; font-size: 15px; }
	.paper h1 { margin-bottom: 40px; }
	.header, .footer { width: calc(100% - 40px); gap: 16px; }
}
</style>
