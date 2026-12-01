<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div lang="pt-BR" :class="$style.page">
	<header :class="$style.nav">
		<a href="/ifeed" aria-label="IFEED, apresentação" :class="$style.brand"><img src="/static-assets/ifeed-v1/symbol.svg" alt="" width="25" height="25"/>ifeed</a>
		<nav aria-label="Nesta página"><a href="#rede">A rede</a><a href="#participar">Como entrar</a><a href="#celular">No celular</a></nav>
		<a v-if="$i" href="/feed" :class="$style.button">Abrir Feed</a>
		<button v-else type="button" data-testid="signin" :class="$style.button" @click="signin">Entrar</button>
	</header>
	<main>
		<section :class="$style.hero">
			<p :class="$style.eyebrow">IFEED · CHAPECÓ</p>
			<h1>A conversa continua<br/>depois da aula.</h1>
			<p :class="$style.lead">Encontre sua turma, compartilhe o que acontece<br class="desktop"/> no câmpus e converse com quem está por perto.</p>
			<div :class="$style.actions">
				<a href="#participar" :class="[$style.button, $style.primary]">Como participar <i class="ti ti-arrow-up-right" aria-hidden="true"></i></a>
				<button v-if="!$i" type="button" :class="$style.button" @click="signin">Já tenho conta</button>
			</div>
		</section>
		<figure :class="$style.preview">
			<div :class="$style.app" aria-hidden="true">
				<aside :class="$style.appNav">
					<div :class="$style.brand"><img src="/static-assets/ifeed-v1/symbol.svg" alt=""/>ifeed</div>
					<div :class="$style.selected"><i class="ti ti-home"></i> Feed</div>
					<div><i class="ti ti-bell"></i> Notificações</div>
					<div><i class="ti ti-messages"></i> Chat</div>
					<div><i class="ti ti-users"></i> Comunidades</div>
					<div :class="$style.write">Publicar</div>
				</aside>
				<div :class="$style.appFeed">
					<div :class="$style.tabs"><b>Seguindo</b><span>Explorar</span><span>Usuários</span></div>
					<div :class="$style.compose"><span :class="$style.avatar">L</span><span>O que está acontecendo?</span><i class="ti ti-photo"></i></div>
					<article :class="$style.post">
						<span :class="[$style.avatar, $style.sage]">M</span>
						<div><div :class="$style.author"><b>Marina</b><span>@marina · 12 min</span></div><p>Alguém vai ficar no câmpus depois da aula? Vamos terminar o projeto na biblioteca.</p><div :class="$style.postActions"><span><i class="ti ti-message-circle"></i> 3</span><i class="ti ti-repeat"></i><span><i class="ti ti-heart"></i> 8</span><i class="ti ti-dots"></i></div></div>
					</article>
					<article :class="$style.post">
						<span :class="[$style.avatar, $style.clay]">R</span>
						<div><div :class="$style.author"><b>Rafael</b><span>@rafael · 28 min</span></div><p>Uma pausa entre uma aula e outra.</p><img :class="$style.postPhoto" src="/client-assets/ifeed/campus.webp" alt="" width="900" height="300"/><div :class="$style.postActions"><span><i class="ti ti-message-circle"></i> 2</span><i class="ti ti-repeat"></i><span><i class="ti ti-heart"></i> 12</span><i class="ti ti-dots"></i></div></div>
					</article>
				</div>
				<aside :class="$style.appRight">
					<h4>Suas comunidades</h4>
					<div><span :class="$style.communityIcon"><i class="ti ti-code"></i></span><span>Projetos de tecnologia<small>Ideias que saem do papel</small></span></div>
					<div><span :class="$style.communityIcon"><i class="ti ti-ball-volleyball"></i></span><span>Esporte no câmpus<small>Combine o próximo jogo</small></span></div>
					<div :class="$style.rightNote"><i class="ti ti-messages"></i><p>Uma boa conversa pode começar com uma publicação.</p></div>
				</aside>
			</div>
			<figcaption>Uma prévia da IFEED. Perfis e publicações ilustrativos.</figcaption>
		</figure>
		<section id="rede" :class="$style.intro">
			<h2>Mais perto de quem<br/>faz parte do seu dia.</h2>
			<div><p>Um lugar para as conversas do IFSC em Chapecó. Da dúvida sobre a próxima aula ao projeto que precisa de mais gente.</p><p>Estudantes, professores e servidores, reunidos em uma rede da comunidade.</p></div>
		</section>
		<section :class="$style.features" aria-label="O que você encontra na IFEED">
			<article><i class="ti ti-layout-list" aria-hidden="true"></i><h3>Seu câmpus no Feed</h3><p>Acompanhe quem você segue e explore o que a comunidade está publicando.</p><div :class="$style.miniFeed" aria-hidden="true"><span>Seguindo</span><span>Explorar</span><span>Usuários</span><div><b>Novas ideias, trabalhos e encontros.</b><small>As conversas que interessam à sua turma.</small></div></div></article>
			<article><i class="ti ti-users" aria-hidden="true"></i><h3>Interesses em comum</h3><p>Encontre um espaço para seu curso, projeto ou para aquilo de que você gosta.</p><div :class="$style.communityList" aria-hidden="true"><span>Projetos de tecnologia</span><span>Esporte no câmpus</span><span>Fotografia</span></div></article>
			<article><i class="ti ti-messages" aria-hidden="true"></i><h3>Continue pelo Chat</h3><p>Uma conversa direta para combinar os detalhes e manter contato.</p><div :class="$style.messages" aria-hidden="true"><span>Vamos terminar o projeto hoje?</span><span>Combinado. Depois da aula.</span></div></article>
		</section>
		<section id="participar" :class="$style.join">
			<div><p :class="$style.eyebrow">PRIMEIRO ACESSO</p><h2>Seu convite<br/>para a IFEED.</h2><p>O piloto começa em Chapecó. A equipe confere o vínculo com o câmpus e envia um convite individual ao seu e-mail institucional.</p></div>
			<div :class="$style.instructions">
				<h3 v-if="!instance.institutionalSignupEnabled">Como será o cadastro do piloto</h3>
				<ol><li><h3>Receba seu convite</h3><p>Abra o link enviado ao seu e-mail institucional.</p></li><li><h3>Crie sua conta</h3><p>Use o endereço convidado e escolha uma senha exclusiva para a IFEED.</p></li><li><h3>Confirme o e-mail</h3><p>Abra a mensagem de confirmação para concluir o cadastro.</p></li></ol>
				<p v-if="!instance.institutionalSignupEnabled">O cadastro institucional ainda está desativado.</p>
				<button v-if="!$i && !instance.institutionalSignupEnabled" type="button" data-testid="signup" :class="$style.button" @click="signup">{{ i18n.ts.signup }}</button>
			</div>
		</section>
		<section id="celular" :class="$style.mobile">
			<div :class="$style.phone" aria-hidden="true"><div :class="$style.phoneCamera"></div><div :class="$style.phoneClock">09:41</div><div :class="$style.phoneApp"><img src="/static-assets/ifeed-v1/apple-touch-icon.png" alt="" width="64" height="64"/><span>IFEED</span></div><div :class="$style.phoneDock"></div></div>
			<div><p :class="$style.eyebrow">SEMPRE À MÃO</p><h2>Um lugar na<br/>sua tela inicial.</h2><p>Acesse a rede pelo navegador ou adicione o ícone da IFEED ao celular.</p><details open><summary>Android</summary><p>No Chrome, abra o menu de três pontos. Toque em “Adicionar à tela inicial” ou “Instalar aplicativo” e confirme.</p></details><details><summary>iPhone</summary><p>No Safari, toque em Compartilhar, depois em “Adicionar à Tela de Início” e em “Adicionar”.</p></details><small>As opções variam conforme o navegador. Você também pode salvar o endereço nos favoritos.</small></div>
		</section>
		<section :class="$style.faq"><h2>Antes de entrar</h2><div><details><summary>Quem pode participar?</summary><p>O piloto é voltado a estudantes, professores e servidores do IFSC em Chapecó. A distribuição dos convites é feita pela equipe do projeto.</p></details><details><summary>Uso a senha do IFSC?</summary><p>Crie uma senha exclusiva para a IFEED. O e-mail institucional é usado para receber e confirmar o convite.</p></details><details><summary>Como funciona a moderação?</summary><p>Você pode denunciar publicações e perfis. A equipe avalia os casos e as sinalizações por regra considerando o contexto.</p></details><details><summary>Onde leio sobre meus dados?</summary><p>Consulte a <a :href="instance.privacyPolicyUrl || '/privacidade'">Política de Privacidade</a> e os <a :href="instance.tosUrl || '/termos-de-uso'">Termos de uso</a>.</p></details></div></section>
		<section :class="$style.closing"><img src="/static-assets/ifeed-v1/symbol.svg" alt="" width="44" height="44"/><h2>Encontre a sua turma.</h2><a v-if="$i" href="/feed" :class="[$style.button,$style.primary]">Abrir Feed</a><button v-else type="button" :class="[$style.button,$style.primary]" @click="signin">Entrar na IFEED</button></section>
	</main>
	<footer :class="$style.footer"><div><a href="/ifeed" :class="$style.brand">ifeed</a><p>Um projeto estudantil de Chapecó.<br/>Desenvolvido sobre o <a href="https://github.com/misskey-dev/misskey">Misskey</a>.</p></div><nav aria-label="Documentos da rede"><a :href="instance.tosUrl || '/termos-de-uso'">Termos de uso</a><a :href="instance.privacyPolicyUrl || '/privacidade'">Privacidade</a></nav></footer>
</div>
</template>

<script setup lang="ts">
import XSigninDialog from '@/components/MkSigninDialog.vue';
import XSignupDialog from '@/components/MkSignupDialog.vue';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';

function signin() {
	const { dispose } = os.popup(XSigninDialog, { autoSet: true }, { closed: () => dispose() });
}

function signup() {
	const { dispose } = os.popup(XSignupDialog, { autoSet: true }, { closed: () => dispose() });
}

definePage(() => ({ title: 'IFEED', icon: null }));
</script>

<style module lang="scss">
@use './typography.scss';
.page {
	--MI-fontHeading: 'Stack Sans Text', sans-serif;
	--landing-bg: #0b0c0b;
	--landing-panel: #171917;
	--landing-line: #2b2e2b;
	--landing-muted: #a2a7a2;
	--landing-ink: #f4f5f1;
	height: 100dvh;
	overflow-y: auto;
	background: var(--landing-bg);
	color: var(--landing-ink);
	font-family: 'Stack Sans Text', sans-serif;
	font-size: 15px;
	line-height: 1.6;
	scroll-behavior: smooth;
	* { box-sizing: border-box; }
	h1, h2, h3, h4, button { font-family: inherit; }
	h1, h2, h3, h4, p { margin: 0; }
	h2 { font-size: clamp(30px, 3.6vw, 46px); font-weight: 450; line-height: 1.14; letter-spacing: -.045em; }
	h3 { font-size: 18px; font-weight: 500; line-height: 1.3; }
	p { color: var(--landing-muted); }
	a:focus-visible, button:focus-visible, summary:focus-visible { outline: 2px solid #a3d8ac; outline-offset: 5px; }
	section { scroll-margin-top: 30px; }
}
.nav, .intro, .features, .join, .mobile, .faq, .footer, .preview { width: min(1060px, calc(100% - 48px)); margin-inline: auto; }
.nav {
	display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 88px;
	nav { display: flex; gap: 32px; font-size: 13px; color: #c3c8c3; }
	nav a { padding-block: 12px; }
}
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 27px; font-weight: 600; letter-spacing: -.06em; img { width: 27px; height: 27px; } }
.button {
	display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 44px; padding: 10px 21px; border: 1px solid #303430; background: #232623; color: #f4f5f1; font: inherit; font-size: 14px; font-weight: 450; border-radius: 28px; cursor: pointer; transition: background .15s;
	&:hover { background: #343a34; }
}
.primary { background: #f0f2ec; color: #161a16; border-color: #f0f2ec; &:hover { background: #d7e5d8; } }
.hero {
	text-align: center; padding: 94px 24px 62px;
	h1 { font-size: clamp(40px, 5.3vw, 68px); font-weight: 450; line-height: 1.04; letter-spacing: -.055em; margin: 18px 0 24px; }
}
.eyebrow { font-size: 11px; font-weight: 500; letter-spacing: .12em; }
.lead { font-size: 17px; line-height: 1.6; }
.actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin-top: 30px; }
.preview {
	max-width: 960px;
	figcaption { text-align: center; color: #8b918b; font-size: 11px; padding-top: 15px; }
}
.app { display: grid; grid-template-columns: 175px minmax(0,1fr) 225px; border: 1px solid #343834; border-radius: 16px; background: #131613; overflow: hidden; box-shadow: 0 32px 100px #0006; min-height: 470px; }
.appNav {
	background: #101310; padding: 26px 18px;
	> div { display: flex; align-items: center; gap: 9px; padding: 11px 12px; font-size: 12px; color: #aab3aa; }
	> .brand { margin-bottom: 27px; color: #f4f5f1; font-size: 24px; padding: 0 10px; }
	.selected { background: #263b2b; border-radius: 8px; color: #b9dfbf; }
	.write { margin-top: 58px; justify-content: center; border-radius: 22px; background: #b2d9b8; color: #18281b; }
}
.appFeed { min-width: 0; border-inline: 1px solid #292e29; }
.tabs { display: flex; justify-content: space-around; gap: 16px; padding: 20px; border-bottom: 1px solid #292e29; color: #879187; font-size: 11px; b { color: #dcf1de; font-weight: 500; } }
.compose { display: flex; align-items: center; gap: 12px; padding: 20px; border-bottom: 1px solid #292e29; font-size: 12px; color: #98a198; i { margin-left: auto; } }
.avatar { flex-shrink: 0; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #3f494e; color: #ebede7; font-size: 12px; }
.sage { background: #58694d; }
.clay { background: #7a5d4b; }
.post { padding: 21px 20px; display: flex; gap: 11px; border-bottom: 1px solid #292e29; > div { min-width: 0; flex: 1; } p { font-size: 12px; line-height: 1.6; color: #cbd2cb; margin-top: 6px; } }
.author { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; font-size: 11px; span { color: #899389; font-size: 10px; } }
.postActions { display: flex; justify-content: space-between; margin-top: 16px; color: #889588; font-size: 12px; span { display: flex; gap: 7px; align-items: center; } }
.postPhoto { width: 100%; height: 118px; object-fit: cover; border-radius: 7px; margin-top: 12px; }
.appRight {
	padding: 25px 20px; h4 { font-size: 12px; font-weight: 500; margin-bottom: 20px; }
	> div { display: flex; align-items: center; gap: 10px; font-size: 10px; margin-bottom: 20px; }
	small { display: block; font-size: 9px; color: #849084; }
	.rightNote { display: block; border-top: 1px solid #303630; margin-top: 30px; padding-top: 25px; font-size: 12px; i { font-size: 22px; color: #93ae93; } p { margin-top: 10px; } }
}
.communityIcon { width: 29px; height: 29px; flex-shrink: 0; display: grid; place-items: center; border: 1px solid #364036; border-radius: 8px; color: #a3bca3; }
.intro, .join, .faq { display: grid; grid-template-columns: 1fr 1fr; gap: 90px; padding-top: 140px; p + p { margin-top: 16px; } }
.features { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 18px; padding-top: 48px;
	article { padding: 28px 25px 0; border: 1px solid #242824; border-radius: 15px; background: var(--landing-panel); overflow: hidden; }
	article > i { display: block; font-size: 23px; color: #b5cbb5; margin-bottom: 24px; }
	h3 { margin-bottom: 10px; } p { font-size: 14px; min-height: 88px; }
}
.miniFeed { margin-top: 20px; border: 1px solid #343c34; border-bottom: 0; border-radius: 10px 10px 0 0; padding: 13px 14px; font-size: 10px; > span { margin-right: 12px; color: #93a693; } > div { padding-block: 20px 25px; } b { font-weight: 450; } small { display: block; color: #8e9a8e; margin-top: 8px; } }
.communityList { margin-top: 20px; span { display: block; background: #202720; border: 1px solid #354035; border-radius: 8px; font-size: 11px; margin-top: 8px; padding: 10px 14px; } span:last-child { margin-bottom: -15px; } }
.messages { display: grid; padding-top: 20px; gap: 14px; padding-bottom: 18px; span { padding: 10px 13px; border-radius: 12px; font-size: 11px; background: #303530; } span:last-child { margin-left: 20px; background: #364d3b; color: #e6f0e7; } }
.join {
	padding-top: 160px; padding-bottom: 100px;
	h2 { margin: 20px 0 24px; }
	ol { margin: 0; padding: 0; list-style: none; counter-reset: steps; }
	li { padding: 24px 0 24px 44px; border-bottom: 1px solid var(--landing-line); position: relative; counter-increment: steps; &::before { content: '0' counter(steps); position: absolute; top: 28px; left: 0; color: #798579; font-size: 12px; } p { margin-top: 8px; font-size: 14px; } }
}
.instructions { > h3 { font-size: 14px; color: #a2b7a2; } > p { margin-top: 20px; font-size: 13px; } > button { margin-top: 16px; } }
.mobile { background: #141814; border: 1px solid #252e25; border-radius: 18px; display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 80px; padding: 70px 70px 0; overflow: hidden; > div:last-child { padding-bottom: 60px; } h2 { margin: 20px 0; } small { color: #8d988d; display: block; margin-top: 20px; font-size: 11px; } details { border-color: #2e382e; } }
.phone { width: 232px; height: 380px; padding: 12px; margin: 20px auto -30px; border: 2px solid #576357; border-radius: 36px 36px 0 0; background: #212c24; box-shadow: inset 0 0 0 7px #0b100c; position: relative; }
.phoneCamera { width: 70px; height: 19px; background: #0a0d0a; border-radius: 20px; margin: 0 auto; }
.phoneClock { text-align: center; padding: 24px 0; font-size: 42px; font-weight: 300; }
.phoneApp { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 16px; font-size: 11px; img { border-radius: 15px; } }
.phoneDock { position: absolute; bottom: 50px; height: 5px; width: 75px; background: #768676; border-radius: 5px; left: calc(50% - 37px); }
.page details { border-bottom: 1px solid var(--landing-line); padding: 17px 0; summary { cursor: pointer; font-size: 14px; min-height: 30px; } p { font-size: 14px; margin-top: 10px; padding-bottom: 5px; } a { text-decoration: underline; } }
.faq { padding-top: 140px; padding-bottom: 40px; details:first-child { padding-top: 0; } }
.closing { text-align: center; padding: 140px 24px 130px; h2 { margin: 24px 0; } }
.footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 24px; padding: 36px 0 50px; border-top: 1px solid var(--landing-line); p { font-size: 12px; margin-top: 12px; } nav { display: flex; gap: 24px; font-size: 12px; } }
@media (max-width: 900px) {
	.app { grid-template-columns: 150px minmax(0,1fr); } .appRight { display: none; }
	.intro, .join, .faq { gap: 40px; }
	.mobile { padding: 48px 35px 0; gap: 35px; }
	.features { gap: 12px; article { padding: 24px 18px 0; } }
}
@media (max-width: 640px) {
	.nav, .intro, .features, .join, .mobile, .faq, .footer { width: calc(100% - 40px); }
	.nav {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		min-height: 0;
		padding-top: 12px;
		gap: 8px 16px;
		> .brand { grid-column: 1; grid-row: 1; min-height: 44px; font-size: 26px; img { width: 24px; height: 24px; } }
		> .button { grid-column: 2; grid-row: 1; padding-inline: 16px; font-size: 13px; }
		nav {
			grid-column: 1 / -1;
			grid-row: 2;
			justify-content: space-between;
			gap: 12px;
			border-top: 1px solid var(--landing-line);
			font-size: 13px;
			a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding-block: 8px; }
		}
	}
	.hero {
		padding: 32px 20px;
		text-align: left;
		h1 { font-size: clamp(32px, 9vw, 42px); line-height: 1.08; margin: 14px 0 18px; text-wrap: balance; }
	}
	.lead { font-size: 15px; br { display: none; } }
	.actions {
		justify-content: flex-start;
		margin-top: 24px;
		.button { flex: 1 1 auto; padding-inline: 14px; font-size: 13px; }
		> :only-child { flex: 0 1 auto; min-width: 176px; }
	}
	.preview { width: calc(100% - 24px); figcaption { padding-inline: 12px; } }
	.app { grid-template-columns: minmax(0, 1fr); min-height: 0; border-radius: 12px; }
	.appNav { display: none; }
	.appFeed { border-inline: 0; }
	.tabs { padding: 16px 12px; font-size: 12px; }
	.compose { padding: 14px; gap: 10px; }
	.post { padding: 16px 14px; gap: 10px; p { font-size: 13px; line-height: 1.55; } }
	.author { font-size: 12px; gap: 2px 6px; span { font-size: 11px; } }
	.postActions { margin-top: 14px; }
	.postPhoto { height: clamp(116px, 40vw, 180px); }
	.intro, .join, .faq { grid-template-columns: 1fr; gap: 24px; padding-top: 64px; }
	.features { grid-template-columns: 1fr; padding-top: 32px; article { padding: 24px 20px 0; } p { min-height: 0; } }
	.mobile { grid-template-columns: 1fr; gap: 0; padding: 32px 20px 0; > div:last-child { order: -1; padding-bottom: 30px; } }
	.phone { max-width: 100%; margin-bottom: -40px; }
	.join { padding-bottom: 48px; }
	.closing { padding-block: 64px; }
	.footer { nav { flex-wrap: wrap; gap: 8px 24px; a { display: inline-flex; align-items: center; min-height: 44px; } } }
}
@media (max-width: 360px) {
	.actions { display: grid; grid-template-columns: minmax(0, 1fr); > :only-child { justify-self: start; } }
}
@media (prefers-reduced-motion: reduce) { .page { scroll-behavior: auto; } }
</style>
