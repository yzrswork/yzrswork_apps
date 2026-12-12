// yzrswork.com(サイト本体)と同じ共通ヘッダーの生成。道具箱の公開ページすべてで同じ形にする。
// build.mjs と fixit-trees.mjs の両方が使う(直し方ナビの静的ページは、この出力をそのまま含む)。
// 見た目は shared/sitebar.css が決める(yzrswork-site の public/styles/yzrs-header.css のコピー)。

export const SITEBAR_START = '<!-- BUILD:SITEBAR:START -->';
export const SITEBAR_END = '<!-- BUILD:SITEBAR:END -->';

// 道具箱は全体で1つの区分なので、どの公開ページでも「道具箱」に現在地(aria-current)を付ける。
export function renderSitebar() {
  return '<header class="yzrs-sitebar"><div class="yzrs-sitebar-inner"><a class="yzrs-sitebar-brand" href="https://yzrswork.com/"><b>や印工務店</b><span>yzrswork</span></a><nav class="yzrs-sitebar-nav" aria-label="主要な案内"><a href="https://yzrswork.com/guides/hajimete-no-denshi-kousaku-starter-guide/">Guide</a><a href="https://apps.yzrswork.com/" aria-current="page">道具箱</a><a href="https://yzrswork.com/times/">Times</a><a href="https://yzrswork.com/about/">工房案内</a></nav></div></header>';
}

// 区間を囲んだ生成物(マーカーを含む)。静的HTMLの body 先頭に置く。
export function sitebarBlock() {
  return `${SITEBAR_START}\n${renderSitebar()}\n${SITEBAR_END}`;
}
