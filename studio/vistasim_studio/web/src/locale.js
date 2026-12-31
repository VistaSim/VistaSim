const url = new URL(location.href)
const choice =
  url.searchParams.get('lang') || localStorage.getItem('vistasim.locale') || localStorage.getItem('simengine.locale') || navigator.language
export const zh = choice.toLowerCase().startsWith('zh')
export const t = (en, cn) => (zh ? cn : en)
document.documentElement.lang = t('en', 'zh-Hans')
if (url.searchParams.has('lang')) localStorage.setItem('vistasim.locale', t('en', 'zh'))
export function changeLanguage() {
  const locale = t('zh', 'en')
  localStorage.setItem('vistasim.locale', locale)
  const url = new URL(location.href)
  url.searchParams.set('lang', locale)
  location.replace(url.toString())
}
export const cameraNames = [t('Head Camera', '头部相机'), t('Left Wrist', '左腕'), t('Right Wrist', '右腕')]
