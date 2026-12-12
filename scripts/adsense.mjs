// AdSense の <head> 定型。ツール本体、トップ、直し方ナビの1ページ版で同じものを使う。
export function renderAdsenseHead(catalog) {
  const adsense = catalog.site.adsense;
  if (!adsense?.client || !adsense?.publisherId || !adsense?.certificationAuthorityId) {
    throw new Error('site.adsense の client / publisherId / certificationAuthorityId が必要');
  }
  return [
    `<meta name="google-adsense-account" content="${adsense.client}" />`,
    `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsense.client}"`,
    `     crossorigin="anonymous"></script>`,
  ].join('\n');
}
